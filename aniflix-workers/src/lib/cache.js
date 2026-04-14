import { Redis } from '@upstash/redis/cloudflare';

// Singleton Redis instance
let redis;

function getRedis(env) {
  if (!redis) {
    if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
      console.warn('⚠️ Upstash Redis not configured. Caching disabled.');
      return null;
    }
    redis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return redis;
}

/**
 * Get value from Upstash Redis
 * @param {Object} env - Worker env object
 * @param {string} key - Cache key
 * @returns {Promise<any>} Cached value or null
 */
export async function cacheGet(env, key) {
  try {
    const redis = getRedis(env);
    if (!redis) return null;
    const value = await redis.get(key);
    if (value && typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
    return value;
  } catch (err) {
    console.error(`Cache GET error for key ${key}:`, err.message);
    return null;
  }
}

/**
 * Set value in Upstash Redis with TTL
 * @param {Object} env - Worker env object
 * @param {string} key - Cache key
 * @param {any} value - Value to cache
 * @param {number} ttlSeconds - Time to live in seconds (default: 300)
 */
export async function cacheSet(env, key, value, ttlSeconds = 300) {
  try {
    const redis = getRedis(env);
    if (!redis) return;
    
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    await redis.set(key, serialized, { ex: ttlSeconds });
  } catch (err) {
    console.error(`Cache SET error for key ${key}:`, err.message);
    // Non-fatal — service continues
  }
}

/**
 * Cache-first fetch with automatic JSON parsing
 * @param {Object} env - Worker env object
 * @param {string} cacheKey - Key to store in cache
 * @param {Function} fetchFn - Async function that fetches fresh data
 * @param {number} ttl - Time to live in seconds
 * @returns {Promise<any>} Cached or fresh data
 */
export async function cachedFetch(env, cacheKey, fetchFn, ttl = 300) {
  try {
    // Try cache first
    const cached = await cacheGet(env, cacheKey);
    if (cached) {
      console.log(`✅ Cache HIT: ${cacheKey}`);
      return cached;
    }

    // Fetch fresh data
    console.log(`⚠️ Cache MISS: ${cacheKey} — fetching fresh`);
    const fresh = await fetchFn();
    
    // Cache it for next time
    await cacheSet(env, cacheKey, fresh, ttl);
    
    return fresh;
  } catch (err) {
    console.error(`cachedFetch error for ${cacheKey}:`, err.message);
    throw err;
  }
}

/**
 * Delete cache entry
 */
export async function cacheDel(env, key) {
  try {
    const redis = getRedis(env);
    if (!redis) return;
    await redis.del(key);
  } catch (err) {
    console.error(`Cache DEL error for key ${key}:`, err.message);
  }
}

/**
 * Hash a GraphQL query for use as cache key
 */
export async function hashQuery(query, variables = {}) {
  const str = JSON.stringify({ query, variables });
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}
