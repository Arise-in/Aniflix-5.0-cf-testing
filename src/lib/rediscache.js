/**
 * rediscache.js — Edge-compatible Upstash Redis client (REST-based, no Node.js streams)
 *
 * Uses raw fetch against the Upstash REST API so it works in:
 *   - Cloudflare Workers / Pages edge runtime
 *   - Next.js App Router edge routes (runtime = 'edge')
 *   - Node.js server (dev, Docker)
 *
 * API surface mirrors the ioredis subset used in this codebase:
 *   redis.get(key)                  → string | null
 *   redis.set(key, value, 'EX', n)  → 'OK'
 *   redis.del(key)                  → number
 */

const UPSTASH_URL   = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

/**
 * Execute a Redis command via Upstash REST API.
 * Uses POST to avoid URI Too Long errors when caching large payloads.
 */
async function cmd(...args) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  try {
    const res = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.error) return null;
    return json.result ?? null;
  } catch {
    return null;
  }
}

/**
 * Minimal redis facade compatible with the ioredis call-style used in this
 * codebase. All methods return Promises and never throw.
 *
 * Usage:
 *   await redis.get('key')                         → string | null
 *   await redis.set('key', 'val', 'EX', 300)       → 'OK' | null
 *   await redis.del('key')                          → number | null
 */
export const redis = {
  /**
   * GET key → string | null
   */
  get: (key) => cmd('GET', key),

  /**
   * SET key value [EX seconds]
   * Mirrors ioredis: redis.set(key, value, 'EX', ttl)
   */
  set: (key, value, ...opts) => {
    // opts can be empty, ['EX', n], ['NX'], etc.
    return cmd('SET', key, value, ...opts);
  },

  /**
   * DEL key → number of keys deleted
   */
  incr: (key) => cmd('INCR', key),
  expire: (key, ttl) => cmd('EXPIRE', key, ttl),
  del: (...keys) => cmd('DEL', ...keys),
};
