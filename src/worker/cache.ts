/**
 * cache.ts — Multi-layer cache helper for Cloudflare Workers (edge-only, no Node.js)
 *
 * Cache hierarchy (fastest → authoritative):
 *   L1: Cloudflare Workers KV    — per-PoP cache, ultra-fast reads, eventual consistency
 *   L2: Upstash Redis (REST)     — global authoritative cache, full Redis commands
 *   L3: Origin / DB              — source of truth, only hit on full miss
 *
 * When to use KV vs Redis:
 *   • KV   → hot read-only data: search results, episode lists, schedule, anime metadata.
 *             KV is replicated per PoP so reads are sub-millisecond; writes take ~60s to propagate.
 *   • Redis → write-heavy, complex ops, rate limiting, session data, invalidation signals.
 *             Redis is single-region but accessed via HTTP, always consistent.
 *
 * Cache stampede protection:
 *   We use a "lock" key in Redis (SET NX EX) when fetching from origin.
 *   While the lock exists, concurrent requests read stale data from KV/Redis.
 *   On completion the lock is released and fresh data is written.
 */

export interface CacheEnv {
  SEARCH_CACHE: KVNamespace;
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
}

// ---------------------------------------------------------------------------
// Upstash Redis REST helpers (no SDK dependency — pure fetch)
// ---------------------------------------------------------------------------

async function redisCmd(env: CacheEnv, ...args: (string | number)[]): Promise<unknown> {
  const url = `${env.UPSTASH_REDIS_REST_URL}/${args.map(encodeURIComponent).join('/')}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}` },
  });
  if (!res.ok) throw new Error(`[Redis] HTTP ${res.status}`);
  const json = await res.json() as { result: unknown; error?: string };
  if (json.error) throw new Error(`[Redis] ${json.error}`);
  return json.result;
}

/** GET a value from Redis. Returns null on miss. */
export async function redisGet(env: CacheEnv, key: string): Promise<string | null> {
  const result = await redisCmd(env, 'GET', key);
  return result as string | null;
}

/** SET a value in Redis with optional TTL in seconds. */
export async function redisSet(
  env: CacheEnv,
  key: string,
  value: string,
  ttlSeconds?: number,
): Promise<void> {
  if (ttlSeconds) {
    await redisCmd(env, 'SET', key, value, 'EX', ttlSeconds);
  } else {
    await redisCmd(env, 'SET', key, value);
  }
}

/** DEL one or more keys from Redis (cache invalidation). */
export async function redisDel(env: CacheEnv, ...keys: string[]): Promise<void> {
  if (!keys.length) return;
  await redisCmd(env, 'DEL', ...keys);
}

/**
 * Atomic "set if not exists" with TTL — used for cache-stampede lock.
 * Returns true if the lock was acquired (this worker should fetch origin).
 */
export async function redisSetNX(
  env: CacheEnv,
  key: string,
  value: string,
  ttlSeconds: number,
): Promise<boolean> {
  const result = await redisCmd(env, 'SET', key, value, 'NX', 'EX', ttlSeconds);
  return result === 'OK';
}

/** INCR key (rate limiting, counters). */
export async function redisIncr(env: CacheEnv, key: string): Promise<number> {
  const result = await redisCmd(env, 'INCR', key);
  return result as number;
}

/** TTL remaining for a key in seconds (-1 = no TTL, -2 = missing). */
export async function redisTTL(env: CacheEnv, key: string): Promise<number> {
  const result = await redisCmd(env, 'TTL', key);
  return result as number;
}

// ---------------------------------------------------------------------------
// KV helpers
// ---------------------------------------------------------------------------

/** Read JSON from KV. Returns null on miss. */
export async function kvGet<T>(env: CacheEnv, key: string): Promise<T | null> {
  return env.SEARCH_CACHE.get<T>(key, { type: 'json' });
}

/**
 * Write a value to KV.
 * @param ttlSeconds How long KV should store this value (min 60s).
 */
export async function kvPut(
  env: CacheEnv,
  key: string,
  value: unknown,
  ttlSeconds = 300,
): Promise<void> {
  const safeTtl = Math.max(60, ttlSeconds);
  const body = typeof value === 'string' ? value : JSON.stringify(value);
  await env.SEARCH_CACHE.put(key, body, { expirationTtl: safeTtl });
}

/** Delete a key from KV (manual invalidation). */
export async function kvDel(env: CacheEnv, key: string): Promise<void> {
  await env.SEARCH_CACHE.delete(key);
}

// ---------------------------------------------------------------------------
// Cache key generation
// ---------------------------------------------------------------------------

/**
 * Generates a stable cache key from a URL + optional auth context.
 *
 * Strategy:
 *   - Strip protocol + host, keep path + sorted query params.
 *   - Optionally append a hashed user segment for per-user caches.
 *
 * Examples:
 *   cacheKey(url)                 → "search?q=naruto"
 *   cacheKey(url, "user:abc123") → "search?q=naruto|u:abc123"
 */
export function cacheKey(url: URL, userSegment?: string): string {
  // Sort query params for deterministic keys (avoid ?q=a&page=1 vs ?page=1&q=a)
  const sorted = new URLSearchParams(
    [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)),
  );
  const base = `${url.pathname.replace(/^\//, '')}?${sorted.toString()}`;
  return userSegment ? `${base}|u:${userSegment}` : base;
}

// ---------------------------------------------------------------------------
// Two-level read-through cache
// ---------------------------------------------------------------------------

export interface CacheGetOptions {
  /** L1 KV TTL in seconds (default 120s). Keep short — KV writes take ~60s to propagate. */
  kvTtl?: number;
  /** L2 Redis TTL in seconds (default 300s). Source of truth TTL. */
  redisTtl?: number;
}

/**
 * Two-level read-through get.
 *
 * Flow:
 *   KV hit  → return immediately (< 1ms)
 *   KV miss → Redis GET
 *     Redis hit  → backfill KV, return
 *     Redis miss → return null (caller fetches origin, then calls cacheSet)
 */
export async function cacheGet<T>(
  env: CacheEnv,
  key: string,
): Promise<T | null> {
  // --- L1: KV ---
  try {
    const kvVal = await kvGet<T>(env, key);
    if (kvVal !== null) return kvVal;
  } catch {
    // KV failures should never block a request
  }

  // --- L2: Redis ---
  try {
    const redisVal = await redisGet(env, key);
    if (redisVal !== null) {
      // Backfill KV with the raw string from Redis to avoid re-stringifying
      kvPut(env, key, redisVal, 120).catch(() => {});
      
      try {
        return JSON.parse(redisVal) as T;
      } catch {
        return redisVal as unknown as T;
      }
    }
  } catch {
    // Redis failures degrade gracefully to origin fetch
  }

  return null;
}

/**
 * Two-level write.
 * Always writes Redis first (authoritative), then KV.
 */
export async function cacheSet(
  env: CacheEnv,
  key: string,
  value: unknown,
  options: CacheGetOptions = {},
): Promise<void> {
  const { kvTtl = 120, redisTtl = 300 } = options;
  const body = typeof value === 'string' ? value : JSON.stringify(value);

  // --- L2: Redis (authoritative) ---
  try {
    await redisSet(env, key, body, redisTtl);
  } catch {
    // Proceed even if Redis write fails
  }

  // --- L1: KV ---
  try {
    await kvPut(env, key, body, kvTtl);
  } catch {}
}

/**
 * Invalidate a key from both layers.
 * Call this from a webhook or cron when source data changes.
 */
export async function cacheInvalidate(env: CacheEnv, key: string): Promise<void> {
  await Promise.allSettled([redisDel(env, key), kvDel(env, key)]);
}

// ---------------------------------------------------------------------------
// Rate limiting (Redis-based sliding window counter)
// ---------------------------------------------------------------------------

/**
 * Simple fixed-window rate limiter.
 * Returns { allowed: true } or { allowed: false, retryAfter: seconds }.
 *
 * windowSeconds: 60, maxRequests: 100 → max 100 req/min per IP
 */
export async function rateLimit(
  env: CacheEnv,
  identifier: string,
  maxRequests = 100,
  windowSeconds = 60,
): Promise<{ allowed: boolean; retryAfter?: number }> {
  const key = `rl:${identifier}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;
  try {
    const count = await redisIncr(env, key);
    if (count === 1) {
      // Set TTL on first request in window
      await redisCmd(env, 'EXPIRE', key, windowSeconds);
    }
    if (count > maxRequests) {
      return { allowed: false, retryAfter: windowSeconds };
    }
  } catch {
    // If Redis is down, allow through (fail-open)
  }
  return { allowed: true };
}
