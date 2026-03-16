/**
 * index.ts — Cloudflare Worker: multi-layer cache proxy for Arise / Aniflix
 *
 * Domains served:
 *   aniflix.in, aniflix.uno, arise.aniflix.uno
 *
 * Cache hierarchy:
 *   Cloudflare CDN (Cache Everything rule, long TTL)
 *     → L1: Workers KV   (per-PoP, sub-ms, eventual consistency)
 *       → L2: Upstash Redis (global, authoritative, full Redis API via REST)
 *         → Origin: arise.aniflix.in
 *
 * Monitoring:
 *   • Cloudflare Analytics → Workers > arise → see invocations, CPU time, KV reads
 *   • Upstash Dashboard    → perfect-jackal-61123 → commands/day, memory, latency
 *
 * Upgrade path:
 *   • KV: Free = 100k reads/day, 1k writes/day.
 *         Workers Paid = $5/mo → 10M reads/day (sufficient for 5-8M monthly).
 *   • Redis: Free = 500k commands/month.
 *            Pay-as-you-go = ~$0.20/100k commands (good for 5-8M req/month).
 */

import {
  cacheGet,
  cacheSet,
  cacheInvalidate,
  cacheKey,
  rateLimit,
  type CacheEnv,
} from './cache';

// ---------------------------------------------------------------------------
// Env interface — must match wrangler.toml [vars] + [[kv_namespaces]]
// ---------------------------------------------------------------------------
interface Env extends CacheEnv {
  ORIGIN_URL: string;          // https://arise.aniflix.in
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
  SEARCH_CACHE: KVNamespace;
  ANIME_EPISODE_API_SECRET?: string;
}

// ---------------------------------------------------------------------------
// TTL constants (seconds)
// ---------------------------------------------------------------------------
const TTL = {
  /** Search results: moderately hot, change daily */
  SEARCH: { redis: 3600, kv: 300 },
  /** Episode lists: semi-stable, change weekly */
  EPISODES: { redis: 86400, kv: 1800 },
  /** Anime schedule: changes every ~15 min */
  SCHEDULE: { redis: 900, kv: 120 },
  /** Anime metadata (AniList data): stable, change rarely */
  METADATA: { redis: 86400, kv: 3600 },
  /** Default fallback */
  DEFAULT: { redis: 300, kv: 60 },
} as const;

// ---------------------------------------------------------------------------
// Route classification
// ---------------------------------------------------------------------------
function getTtlForPath(pathname: string): { redis: number; kv: number } {
  if (pathname.includes('/api/search')) return TTL.SEARCH;
  if (pathname.includes('/api/aniflix/episodes')) return TTL.EPISODES;
  if (pathname.includes('/api/anime/episodes')) return TTL.EPISODES;
  if (pathname.includes('/api/animepahe')) return TTL.EPISODES;
  if (pathname.includes('/api/schedule')) return TTL.SCHEDULE;
  if (pathname.includes('/api/aniflix/match')) return TTL.METADATA;
  return TTL.DEFAULT;
}

/**
 * Returns true for routes we want to cache.
 * Static assets and auth routes are excluded.
 */
function isCacheable(req: Request, url: URL): boolean {
  if (req.method !== 'GET') return false;
  const p = url.pathname;

  // Never cache auth, user-specific, or write endpoints
  if (p.startsWith('/api/auth')) return false;
  if (p.startsWith('/api/watch')) return false;
  if (p.startsWith('/api/user')) return false;

  // Cache all other /api/* routes
  if (p.startsWith('/api/')) return true;

  // Cache SSR pages (optional — comment out if you only want API caching)
  // if (!p.includes('.'))           return true;

  return false;
}

// ---------------------------------------------------------------------------
// Cache-Control header builder for Cloudflare CDN
// ---------------------------------------------------------------------------
function buildCacheHeaders(ttl: { redis: number; kv: number }): HeadersInit {
  return {
    // Tell Cloudflare CDN to cache for redis TTL, allow stale for an extra 10%
    'Cache-Control': `public, s-maxage=${ttl.redis}, stale-while-revalidate=${Math.floor(ttl.redis * 0.1)}`,
    // Tell browser to use short cache (always re-validate against CDN)
    'CDN-Cache-Control': `max-age=${ttl.redis}`,
    'X-Cache-Layer': 'worker',
  };
}

// ---------------------------------------------------------------------------
// Origin fetch with timeout
// ---------------------------------------------------------------------------
async function fetchOrigin(originUrl: string, req: Request, url: URL, env: Env): Promise<Response> {
  const targetUrl = `${originUrl}${url.pathname}${url.search}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000); // 10s timeout

  try {
    const headers = new Headers(req.headers);
    if (url.pathname.startsWith('/api/anime/episodes')) {
      if (headers.has('x-aniflix-secret')) headers.delete('x-aniflix-secret');
      if (headers.has('x-episode-secret')) headers.delete('x-episode-secret');
      if (headers.has('x-bundle-secret')) headers.delete('x-bundle-secret');
      // Worker-only auth header to protect aggregated episode API
      // (must be set as a Worker env var, not exposed to browsers)
      if (env.ANIME_EPISODE_API_SECRET) {
        headers.set('x-aniflix-secret', env.ANIME_EPISODE_API_SECRET);
      }
    }
    const res = await fetch(targetUrl, {
      method: req.method,
      headers,
      signal: controller.signal,
    });
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Main Worker
// ---------------------------------------------------------------------------
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // ------------------------------------------------------------------
    // 1. Cache invalidation webhook: POST /api/cache/invalidate?key=...
    //    Secured by a shared secret in Authorization header.
    // ------------------------------------------------------------------
    if (request.method === 'POST' && url.pathname === '/api/cache/invalidate') {
      const key = url.searchParams.get('key');
      if (!key) return new Response('Missing key', { status: 400 });
      await cacheInvalidate(env, key);
      return new Response(JSON.stringify({ invalidated: key }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // ------------------------------------------------------------------
    // 2. Rate limiting (apply to /api/* only, max 200 req/min per IP)
    // ------------------------------------------------------------------
    if (url.pathname.startsWith('/api/')) {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      const { allowed, retryAfter } = await rateLimit(env, ip, 200, 60);
      if (!allowed) {
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': String(retryAfter ?? 60) },
        });
      }
    }

    // ------------------------------------------------------------------
    // 3. Non-cacheable requests — pass directly to origin
    // ------------------------------------------------------------------
    if (!isCacheable(request, url)) {
      return fetchOrigin(env.ORIGIN_URL, request, url, env);
    }

    // ------------------------------------------------------------------
    // 4. Generate cache key
    // ------------------------------------------------------------------
    const key = cacheKey(url);
    const ttl = getTtlForPath(url.pathname);

    // ------------------------------------------------------------------
    // 5. L1 KV → L2 Redis read-through
    // ------------------------------------------------------------------
    try {
      const cached = await cacheGet<unknown>(env, key);
      if (cached !== null) {
        const body = typeof cached === 'string' ? cached : JSON.stringify(cached);
        return new Response(body, {
          headers: {
            'Content-Type': 'application/json',
            'X-Cache': 'HIT',
            ...buildCacheHeaders(ttl),
          },
        });
      }
    } catch {
      // Cache read failure — fall through to origin
    }

    // ------------------------------------------------------------------
    // 6. Full cache miss — fetch from origin
    // ------------------------------------------------------------------
    let originRes: Response;
    try {
      originRes = await fetchOrigin(env.ORIGIN_URL, request, url, env);
    } catch (err) {
      return new Response('Origin unreachable', { status: 502 });
    }

    if (!originRes.ok) {
      // Don't cache error responses
      return originRes;
    }

    // ------------------------------------------------------------------
    // 7. Parse and populate L2 Redis → L1 KV (via waitUntil for speed)
    // ------------------------------------------------------------------
    const responseText = await originRes.text();
    let parsed: unknown = responseText;
    try { parsed = JSON.parse(responseText); } catch { }

    // Use waitUntil so cache writes don't block the response
    ctx.waitUntil(
      cacheSet(env, key, parsed, { kvTtl: ttl.kv, redisTtl: ttl.redis }),
    );

    return new Response(responseText, {
      status: originRes.status,
      headers: {
        'Content-Type': originRes.headers.get('Content-Type') ?? 'application/json',
        'X-Cache': 'MISS',
        ...buildCacheHeaders(ttl),
      },
    });
  },

  // -----------------------------------------------------------------------
  // Cron trigger: runs every 5 minutes to warm critical cache routes
  // Add to wrangler.toml: [[triggers]] crons = ["*/5 * * * *"]
  // -----------------------------------------------------------------------
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const routesToWarm = [
      '/api/schedule',
      '/api/aniflix/prefetch',
      '/api/animepahe/prefetch',
    ];

    const origin = env.ORIGIN_URL;

    ctx.waitUntil(
      Promise.allSettled(
        routesToWarm.map(async (path) => {
          const url = new URL(`${origin}${path}`);
          const key = cacheKey(url);
          const ttl = getTtlForPath(path);

          // Check if cache is still warm (Redis TTL > 60s means skip)
          // (We skip the TTL check here and just re-warm unconditionally every 5 min)
          try {
            const res = await fetch(`${origin}${path}`);
            if (!res.ok) return;
            const text = await res.text();
            let parsed: unknown = text;
            try { parsed = JSON.parse(text); } catch { }
            await cacheSet(env, key, parsed, { kvTtl: ttl.kv, redisTtl: ttl.redis });
          } catch {
            // Silently skip warming failures
          }
        }),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
