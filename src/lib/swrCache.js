"use client"

/**
 * SWR (Stale-While-Revalidate) Cache Invalidation Strategy
 * 
 * Implements intelligent cache revalidation:
 * - Serve stale data immediately while fetching fresh data in background
 * - Streamline updates to UI only when data changes
 * - Automatic cache invalidation by TTL
 * - Manual invalidation for specific keys
 */

import {
  getCacheItem,
  setCacheItem,
  deleteCacheItem,
  CACHE_TTL,
} from './cacheManager';

/**
 * SWR Cache Manager - handles stale-while-revalidate pattern
 */
export class SWRCacheManager {
  constructor() {
    this.revalidationInProgress = new Map(); // Track ongoing revalidations
    this.revalidationSubscribers = new Map(); // Notify subscribers of updates
    this.cacheRevalidateQueue = new Map(); // Queue for rate-limited revalidations
  }

  /**
   * Get data with SWR pattern:
   * 1. Return cached data immediately (even if stale)
   * 2. Revalidate in background
   * 3. Notify subscribers if data changes
   */
  async getSWR(key, fetchFn, options = {}) {
    const {
      ttl = CACHE_TTL.EPISODE_DATA,
      category = 'general',
      revalidateInterval = ttl / 2, // Revalidate at half TTL
      dedupingInterval = 1000, // Dedup fetch requests within 1s
    } = options;

    // Return cached data immediately
    const cached = await getCacheItem(key);
    if (cached) {
      console.log(`[SWR] Returning cached data for ${key}`);

      // Revalidate in background (don't await)
      this.revalidateInBackground(key, fetchFn, ttl, category, revalidateInterval);

      return { data: cached, isStale: false, isValidating: false };
    }

    // No cache: fetch and set
    return this.fetchAndCache(key, fetchFn, ttl, category);
  }

  /**
   * Fetch fresh data and cache it
   */
  async fetchAndCache(key, fetchFn, ttl, category) {
    // Check if fetch is already in progress (deduping)
    if (this.revalidationInProgress.has(key)) {
      console.log(`[SWR] Deduping fetch for ${key}`);
      return this.revalidationInProgress.get(key);
    }

    const promise = (async () => {
      try {
        const data = await fetchFn();
        await setCacheItem(key, data, ttl, category);

        // Notify subscribers
        this.notifySubscribers(key, data);

        return { data, isStale: false, isValidating: false };
      } catch (err) {
        console.error(`[SWR] Fetch error for ${key}:`, err);
        return { data: null, error: err, isStale: true, isValidating: false };
      } finally {
        this.revalidationInProgress.delete(key);
      }
    })();

    this.revalidationInProgress.set(key, promise);
    return promise;
  }

  /**
   * Revalidate in background without blocking
   */
  async revalidateInBackground(key, fetchFn, ttl, category, interval) {
    // Debounce revalidation requests
    if (this.cacheRevalidateQueue.has(key)) {
      return; // Already queued for revalidation
    }

    const timeoutId = setTimeout(async () => {
      this.cacheRevalidateQueue.delete(key);

      if (this.revalidationInProgress.has(key)) {
        console.log(`[SWR] Skipping revalidation for ${key} (already in progress)`);
        return;
      }

      try {
        console.log(`[SWR] Background revalidation for ${key}`);
        const freshData = await fetchFn();

        // Only update cache if data changed
        const cached = await getCacheItem(key);
        if (JSON.stringify(cached) !== JSON.stringify(freshData)) {
          console.log(`[SWR] Cache updated for ${key}`);
          await setCacheItem(key, freshData, ttl, category);
          this.notifySubscribers(key, freshData);
        }
      } catch (err) {
        console.warn(`[SWR] Background revalidation failed for ${key}:`, err);
      }
    }, interval);

    this.cacheRevalidateQueue.set(key, timeoutId);
  }

  /**
   * Subscribe to cache updates
   */
  subscribe(key, callback) {
    if (!this.revalidationSubscribers.has(key)) {
      this.revalidationSubscribers.set(key, []);
    }

    this.revalidationSubscribers.get(key).push(callback);

    // Return unsubscribe function
    return () => {
      const callbacks = this.revalidationSubscribers.get(key);
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    };
  }

  /**
   * Notify all subscribers of cache update
   */
  notifySubscribers(key, data) {
    if (!this.revalidationSubscribers.has(key)) return;

    this.revalidationSubscribers.get(key).forEach(callback => {
      try {
        callback(data);
      } catch (err) {
        console.error(`[SWR] Subscriber error for ${key}:`, err);
      }
    });
  }

  /**
   * Manually invalidate cache entry
   */
  async invalidate(key) {
    console.log(`[SWR] Invalidating ${key}`);

    // Clear any pending revalidation
    if (this.cacheRevalidateQueue.has(key)) {
      clearTimeout(this.cacheRevalidateQueue.get(key));
      this.cacheRevalidateQueue.delete(key);
    }

    // Delete from cache
    await deleteCacheItem(key);

    // Notify subscribers with null
    this.notifySubscribers(key, null);
  }

  /**
   * Invalidate by category
   */
  async invalidateCategory(category) {
    console.log(`[SWR] Invalidating category: ${category}`);

    // Get all cached items and delete those matching category
    const keys = Array.from(this.revalidationSubscribers.keys());

    for (const key of keys) {
      await this.invalidate(key);
    }
  }

  /**
   * Get revalidation status
   */
  getRevalidationStatus(key) {
    return {
      isRevalidating: this.revalidationInProgress.has(key),
      isQueued: this.cacheRevalidateQueue.has(key),
    };
  }
}

/**
 * Create singleton SWR manager
 */
let swrManagerInstance = null;

export function getSWRManager() {
  if (!swrManagerInstance) {
    swrManagerInstance = new SWRCacheManager();
  }
  return swrManagerInstance;
}

/**
 * React Hook for SWR pattern
 */
import { useState, useEffect, useRef, useCallback } from 'react';

export function useSWR(key, fetchFn, options = {}) {
  const swrManager = getSWRManager();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isStale, setIsStale] = useState(false);
  const unsubscribeRef = useRef(null);

  // Initial fetch with SWR
  useEffect(() => {
    (async () => {
      try {
        setIsValidating(true);
        const result = await swrManager.getSWR(key, fetchFn, options);
        setData(result.data);
        setError(result.error || null);
        setIsStale(result.isStale);
        setIsValidating(false);
      } catch (err) {
        console.error('[useSWR] Error:', err);
        setError(err);
        setIsValidating(false);
      }
    })();

    // Subscribe to cache updates
    unsubscribeRef.current = swrManager.subscribe(key, (newData) => {
      setData(newData);
      setIsStale(false);
    });

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
    };
  }, [key, fetchFn, swrManager, options]);

  // Manual revalidation
  const revalidate = useCallback(async () => {
    setIsValidating(true);
    try {
      const freshData = await fetchFn();
      setData(freshData);
      setError(null);
      setIsStale(false);

      // Update cache
      await setCacheItem(
        key,
        freshData,
        options.ttl || CACHE_TTL.EPISODE_DATA,
        options.category || 'general'
      );

      swrManager.notifySubscribers(key, freshData);
    } catch (err) {
      setError(err);
      setIsStale(true);
    } finally {
      setIsValidating(false);
    }
  }, [key, fetchFn, swrManager, options.ttl, options.category]);

  return { data, error, isValidating, isStale, revalidate };
}

/**
 * Hook for manual cache invalidation
 */
export function useInvalidateCache() {
  const swrManager = getSWRManager();

  return useCallback((key) => {
    return swrManager.invalidate(key);
  }, [swrManager]);
}

export default getSWRManager;
