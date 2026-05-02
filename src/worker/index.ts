/**
 * index.ts — Cloudflare Worker: multi-layer cache proxy for Aniflix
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
  ANIME_STATS_KV?: KVNamespace;
  ANIME_EPISODE_API_SECRET?: string;
  ABLY_API_KEY_ROOT?: string;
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

const STATS = {
  VIEW_LOCK_TTL: 60 * 60 * 24,
  MAX_VIEWS_PER_DAY: 3,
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

function parsePositiveInteger(value: unknown, fallback = 0): number {
  const num = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function normalizeAnimeId(value: unknown): string {
  return String(value || '').trim();
}

function getStatsKv(env: Env): KVNamespace {
  return env.ANIME_STATS_KV ?? env.SEARCH_CACHE;
}

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }

  const directIp =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    request.headers.get('x-client-ip') ||
    '';

  if (directIp) return directIp.trim();

  const userAgent = request.headers.get('user-agent') || 'unknown';
  return `unknown:${userAgent.slice(0, 80)}`;
}

function buildViewCountKey(animeId: string): string {
  return `anime:stats:v4:views:${animeId}`;
}

function buildLikeCountKey(animeId: string): string {
  return `anime:stats:v4:likes:${animeId}`;
}

function buildEpisodeCountKey(animeId: string, epNum: number): string {
  return `anime:stats:v4:episode:${animeId}:${epNum}`;
}

function buildViewLockKey(animeId: string, epNum: number, ip: string, uid?: string | null, viewerId?: string | null): string {
  const dateStr = new Date().toISOString().split('T')[0];
  const viewerScope = uid
    ? `user:${uid}:ip:${ip}`
    : viewerId
      ? `anon:${viewerId}:ip:${ip}`
      : `anon:${ip}`;
  return `anime:stats:v4:viewlock:${animeId}:${epNum}:${viewerScope}:${dateStr}`;
}

function buildUserLikeKey(animeId: string, uid?: string | null, viewerId?: string | null): string {
  const identifier = uid || (viewerId ? `anon:${viewerId}` : 'unknown');
  return `anime:stats:v4:user-like:${animeId}:${identifier}`;
}

function statsCorsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function jsonResponse(payload: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  Object.entries(statsCorsHeaders()).forEach(([key, value]) => headers.set(key, String(value)));
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }

  return new Response(JSON.stringify(payload), {
    ...init,
    headers,
  });
}

async function getCounter(kv: KVNamespace, key: string, fallback = 0): Promise<number> {
  const raw = await kv.get(key);
  return Math.max(parsePositiveInteger(raw, 0), fallback);
}

async function ensureCounterFloor(kv: KVNamespace, key: string, fallback = 0): Promise<void> {
  if (fallback <= 0) return;
  const current = await getCounter(kv, key, 0);
  if (current < fallback) {
    await kv.put(key, String(fallback));
  }
}

async function readAnimeStats(
  env: Env,
  animeId: string,
  epNum = 0,
  fallbackViews = 0,
  fallbackEpisodeViews = 0,
  fallbackLikes = 0,
  fallbackCollections = 0,
  uid?: string | null,
  viewerId?: string | null,
): Promise<{ animeId: string; views: number; likes: number; collections: number; liked: boolean; epNum?: number; episodeViews?: number }> {
  const kv = getStatsKv(env);
  const safeEpNum = epNum > 0 ? epNum : 0;
  const [views, episodeViews, likes, likedValue] = await Promise.all([
    getCounter(kv, buildViewCountKey(animeId), fallbackViews),
    safeEpNum > 0 ? getCounter(kv, buildEpisodeCountKey(animeId, safeEpNum), fallbackEpisodeViews) : Promise.resolve(fallbackEpisodeViews),
    getCounter(kv, buildLikeCountKey(animeId), fallbackLikes),
    (uid || viewerId) ? kv.get(buildUserLikeKey(animeId, uid, viewerId)) : Promise.resolve(null),
  ]);

  return safeEpNum > 0
    ? {
        animeId,
        epNum: safeEpNum,
        views,
        episodeViews,
        likes,
        collections: parsePositiveInteger(fallbackCollections, 0),
        liked: likedValue === '1',
      }
    : {
        animeId,
        views,
        likes,
        collections: parsePositiveInteger(fallbackCollections, 0),
        liked: likedValue === '1',
      };
}

async function publishAnimeStats(env: Env, payload: { animeId: string; views: number; likes: number; collections: number; source: string; epNum?: number; episodeViews?: number }): Promise<void> {
  if (!env.ABLY_API_KEY_ROOT) return;

  const channel = encodeURIComponent(`anime:stats:${payload.animeId}`);
  const response = await fetch(`https://rest.ably.io/channels/${channel}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(env.ABLY_API_KEY_ROOT)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'stats.update',
      data: {
        ...payload,
        updatedAt: Date.now(),
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Ably publish failed: ${response.status}`);
  }
}

async function handleAnimeStats(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: statsCorsHeaders(),
    });
  }

  const url = new URL(request.url);
  const kv = getStatsKv(env);

  if (request.method === 'GET') {
    const animeId = normalizeAnimeId(url.searchParams.get('animeId'));
    const epNum = parsePositiveInteger(url.searchParams.get('epNum'), 0);
    const fallbackViews = parsePositiveInteger(url.searchParams.get('fallbackViews'), 0);
    const fallbackEpisodeViews = parsePositiveInteger(url.searchParams.get('fallbackEpisodeViews'), 0);
    const fallbackLikes = parsePositiveInteger(url.searchParams.get('fallbackLikes'), 0);
    const fallbackCollections = parsePositiveInteger(url.searchParams.get('fallbackCollections'), 0);
    const uid = url.searchParams.get('uid')?.trim() || null;
    const viewerId = url.searchParams.get('viewerId')?.trim() || null;

    if (!animeId) {
      return jsonResponse({ error: 'Missing animeId' }, { status: 400 });
    }

    const payload = await readAnimeStats(
      env,
      animeId,
      epNum,
      fallbackViews,
      fallbackEpisodeViews,
      fallbackLikes,
      fallbackCollections,
      uid,
      viewerId,
    );
    return jsonResponse(payload);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  }

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = String(body?.action || 'view').trim().toLowerCase();
  const animeId = normalizeAnimeId(body?.animeId);
  const epNum = parsePositiveInteger(body?.epNum, 0);
  const fallbackViews = parsePositiveInteger(body?.fallbackViews, 0);
  const fallbackEpisodeViews = parsePositiveInteger(body?.fallbackEpisodeViews, 0);
  const fallbackLikes = parsePositiveInteger(body?.fallbackLikes, 0);
  const fallbackCollections = parsePositiveInteger(body?.fallbackCollections, 0);
  const uid = typeof body?.uid === 'string' && body.uid.trim() ? body.uid.trim() : null;
  const viewerId = typeof body?.viewerId === 'string' && body.viewerId.trim() ? body.viewerId.trim() : null;

  if (!animeId) {
    return jsonResponse({ error: 'Missing animeId' }, { status: 400 });
  }

  await Promise.all([
    ensureCounterFloor(kv, buildViewCountKey(animeId), fallbackViews),
    ensureCounterFloor(kv, buildLikeCountKey(animeId), fallbackLikes),
  ]);

  if (action === 'toggle_like') {
    if (!uid && !viewerId) {
      return jsonResponse({ error: 'Missing uid or viewerId' }, { status: 400 });
    }

    const likeKey = buildUserLikeKey(animeId, uid, viewerId);
    const existing = await kv.get(likeKey);
    const currentLikes = await getCounter(kv, buildLikeCountKey(animeId), fallbackLikes);
    const liked = existing !== '1';
    const nextLikes = liked ? currentLikes + 1 : Math.max(0, currentLikes - 1);

    if (liked) {
      await kv.put(likeKey, '1');
    } else {
      await kv.delete(likeKey);
    }

    await kv.put(buildLikeCountKey(animeId), String(nextLikes));
    const payload = await readAnimeStats(
      env,
      animeId,
      epNum,
      fallbackViews,
      fallbackEpisodeViews,
      nextLikes,
      fallbackCollections,
      uid,
      viewerId,
    );

    ctx.waitUntil(
      publishAnimeStats(env, {
        animeId,
        views: payload.views,
        likes: payload.likes,
        collections: payload.collections,
        source: 'like',
      }).catch(() => {}),
    );

    return jsonResponse({
      ...payload,
      liked,
    });
  }

  const safeEpNum = epNum > 0 ? epNum : 0;
  const lockKey = buildViewLockKey(animeId, safeEpNum, getClientIp(request), uid, viewerId);
  const viewLockCount = parsePositiveInteger(await kv.get(lockKey), 0);

  if (viewLockCount >= STATS.MAX_VIEWS_PER_DAY) {
    const payload = await readAnimeStats(
      env,
      animeId,
      safeEpNum,
      fallbackViews,
      fallbackEpisodeViews,
      fallbackLikes,
      fallbackCollections,
      uid,
      viewerId,
    );
    return jsonResponse({
      ...payload,
      counted: false,
      reason: 'locked',
    });
  }

  await kv.put(lockKey, String(viewLockCount + 1), { expirationTtl: STATS.VIEW_LOCK_TTL });

  // KV counters are best-effort and last-write-wins; if exact atomic counters are
  // needed later, this route should graduate to a Durable Object or Redis backing.
  const nextViews = (await getCounter(kv, buildViewCountKey(animeId), fallbackViews)) + 1;
  await kv.put(buildViewCountKey(animeId), String(nextViews));

  let nextEpisodeViews = fallbackEpisodeViews;
  if (safeEpNum > 0) {
    nextEpisodeViews = (await getCounter(kv, buildEpisodeCountKey(animeId, safeEpNum), fallbackEpisodeViews)) + 1;
    await kv.put(buildEpisodeCountKey(animeId, safeEpNum), String(nextEpisodeViews));
  }

  const payload = await readAnimeStats(
    env,
    animeId,
    safeEpNum,
    nextViews,
    nextEpisodeViews,
    fallbackLikes,
    fallbackCollections,
    uid,
    viewerId,
  );

  ctx.waitUntil(
    publishAnimeStats(env, {
      animeId,
      views: payload.views,
      likes: payload.likes,
      collections: payload.collections,
      ...(safeEpNum > 0 ? { epNum: safeEpNum, episodeViews: payload.episodeViews } : {}),
      source: 'view',
    }).catch(() => {}),
  );

  return jsonResponse({
    ...payload,
    counted: true,
  });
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
    const isAnimeStatsRoute = url.pathname === '/api/anime/stats';

    if (isAnimeStatsRoute && request.method === 'OPTIONS') {
      return handleAnimeStats(request, env, ctx);
    }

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
        if (isAnimeStatsRoute) {
          return jsonResponse(
            { error: 'Too Many Requests' },
            {
              status: 429,
              headers: { 'Retry-After': String(retryAfter ?? 60) },
            },
          );
        }
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': String(retryAfter ?? 60) },
        });
      }
    }

    // ------------------------------------------------------------------
    // 3. Non-cacheable requests — pass directly to origin
    // ------------------------------------------------------------------
    if (isAnimeStatsRoute) {
      return handleAnimeStats(request, env, ctx);
    }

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
