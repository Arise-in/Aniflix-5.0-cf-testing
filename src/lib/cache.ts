/**
 * lib/cache.ts
 *
 * In-memory LRU cache + request deduplication for anime episode API.
 *
 * WHY THIS MATTERS:
 *  - A popular anime can receive 100s of concurrent requests.  Without a shared
 *    cache every single one hits 6+ external APIs and waits ~7–20 s.
 *  - LRU (Least-Recently-Used) eviction keeps memory bounded even if thousands
 *    of different anime are requested during a server's lifetime.
 *  - The deduplication map (inFlight) collapses all concurrent requests for the
 *    SAME key into one outbound fetch — a "thundering-herd" shield.
 *  - Per-provider caches allow *partial* cache hits: if AniZip is warm but
 *    Miruro is cold we only re-fetch Miruro, not everything.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

interface LRUEntry<T> {
    value: T;
    expiresAt: number;    // absolute ms timestamp
    touchedAt: number;    // for LRU ordering
}

// ─── Minimal LRU implementation (no external dep needed) ─────────────────────
// Using a plain Map (insertion-ordered) as the backing store.
// On every get() we delete+re-insert the key so it moves to "most recent".

class LRUCache<K, V> {
    private readonly max: number;
    private readonly ttl: number;           // ms
    private readonly allowStale: boolean;
    private map: Map<K, LRUEntry<V>>;

    constructor(options: { max: number; ttl: number; allowStale?: boolean }) {
        this.max = options.max;
        this.ttl = options.ttl;
        this.allowStale = options.allowStale ?? false;
        this.map = new Map();
    }

    get size() { return this.map.size; }

    set(key: K, value: V): void {
        // Delete first so re-insertion moves it to "most recent" position
        this.map.delete(key);
        this.map.set(key, {
            value,
            expiresAt: Date.now() + this.ttl,
            touchedAt: Date.now(),
        });
        // Evict LRU (first entry) when over capacity
        if (this.map.size > this.max) {
            const oldest = this.map.keys().next().value;
            if (oldest !== undefined) this.map.delete(oldest);
        }
    }

    get(key: K): V | undefined {
        const entry = this.map.get(key);
        if (!entry) return undefined;

        const expired = Date.now() > entry.expiresAt;
        if (expired && !this.allowStale) {
            this.map.delete(key);
            return undefined;
        }

        // Move to most-recent position (LRU update)
        this.map.delete(key);
        this.map.set(key, { ...entry, touchedAt: Date.now() });
        return entry.value;
    }

    /** Returns true even for stale entries (useful for stale-while-revalidate) */
    has(key: K): boolean {
        return this.map.has(key);
    }

    isStale(key: K): boolean {
        const entry = this.map.get(key);
        if (!entry) return true;
        return Date.now() > entry.expiresAt;
    }

    delete(key: K): void {
        this.map.delete(key);
    }
}

// ─── Cache instances ──────────────────────────────────────────────────────────

/** Full merged bundle cache — the hot path. */
export const bundleCache = new LRUCache<string, unknown>({
    max: 500,
    ttl: 1000 * 60 * 30,   // 30 min
    allowStale: true,       // stale-while-revalidate: return old data instantly, refresh in background
});

/** Per-provider caches: lets us avoid re-fetching warm providers on a bundle miss */
export const providerCaches = {
    anizip: new LRUCache<string, unknown>({ max: 1000, ttl: 1000 * 60 * 60 * 6, allowStale: true }),  // 6 h
    miruro: new LRUCache<string, unknown>({ max: 500, ttl: 1000 * 60 * 30, allowStale: true }),  // 30 min
    aniflix: new LRUCache<string, unknown>({ max: 500, ttl: 1000 * 60 * 30, allowStale: true }),  // 30 min
    desidub: new LRUCache<string, unknown>({ max: 500, ttl: 1000 * 60 * 60, allowStale: true }),  // 1 h
    jikan: new LRUCache<string, unknown>({ max: 500, ttl: 1000 * 60 * 60 * 12, allowStale: true }),  // 12 h (filler rarely changes)
    graphify: new LRUCache<string, unknown>({ max: 1000, ttl: 1000 * 60 * 60 * 24, allowStale: true }),  // 24 h
    malTitle: new LRUCache<string, string>({ max: 2000, ttl: 1000 * 60 * 60 * 24 * 7, allowStale: true }),// 7 days — titles never change
    malSlug: new LRUCache<string, string>({ max: 2000, ttl: Infinity, allowStale: false }), // permanent — slugs are deterministic
} as const;

// ─── Request deduplication (thundering-herd shield) ───────────────────────────
//
// WHY: If 50 users request the same anime simultaneously (e.g. after a new episode
// drops), without this every request would independently hit all 6 external APIs.
// With this map, only ONE fetch fires; the other 49 await the same Promise and
// receive the same result the moment it resolves.

const inFlight = new Map<string, Promise<unknown>>();

/**
 * Wrap any async fetcher so that concurrent calls with the same key
 * share a single in-flight Promise instead of issuing duplicate requests.
 */
export async function dedupedFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
): Promise<T> {
    const existing = inFlight.get(key);
    if (existing) return existing as Promise<T>;

    const promise = fetcher().finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
}

/** How many requests are currently in-flight (for monitoring) */
export function getInFlightCount(): number {
    return inFlight.size;
}

// ─── Stale-while-revalidate helper ────────────────────────────────────────────

/**
 * Return the cached value immediately (even if stale), then trigger a
 * background refresh without blocking the caller.
 *
 * @param cache    The LRUCache to read/write
 * @param key      Cache key
 * @param fetcher  Async function that fetches fresh data
 * @returns        { value, stale } — value is always populated if cached
 */
export async function staleWhileRevalidate<T>(
    cache: LRUCache<string, T>,
    key: string,
    fetcher: () => Promise<T>,
): Promise<{ value: T | undefined; stale: boolean; miss: boolean }> {
    const cached = cache.get(key);
    const stale = cached !== undefined && cache.isStale(key);
    const miss = cached === undefined;

    if (cached !== undefined) {
        if (stale) {
            // Kick off background refresh — don't await it
            dedupedFetch(`swr:${key}`, async () => {
                try {
                    const fresh = await fetcher();
                    cache.set(key, fresh);
                    return fresh;
                } catch {
                    // Background refresh failed; stale data stays in cache
                }
            }).catch(() => {/* swallow */ });
        }
        return { value: cached, stale, miss: false };
    }

    // Full miss — must fetch synchronously
    return { value: undefined, stale: false, miss: true };
}