/**
 * Unified Caching Manager for Aniflix
 * Combines IndexedDB + localStorage + Cloudflare KV
 * 
 * Cache Hierarchy:
 * 1. Memory (fastest) - temporary store during session
 * 2. IndexedDB (medium) - persistent client storage (50MB+)
 * 3. localStorage (small) - fallback for metadata (5-10MB)
 * 4. Cloudflare KV (server) - optional CDN cache layer
 * 
 * TTL Strategy:
 * - Episode data: 24 hours
 * - Anime info: 48 hours
 * - Embed URLs: 6 hours (volatile)
 * - Search results: 12 hours
 */

const MEMORY_CACHE = new Map();
const CACHE_KEYS = {
  EPISODE_DATA: 'ep_',
  EPISODE_BUNDLE: 'anime_bundle_',
  ANIME_INFO: 'anime_',
  EMBED_URL: 'embed_',
  SEARCH: 'search_',
  PLAYER_STATE: 'player_',
  HOME_PAGE: 'home_page',
};

const CACHE_TTL = {
  EPISODE_DATA: 24 * 60 * 60 * 1000,      // 24h
  EPISODE_BUNDLE: 24 * 60 * 60 * 1000,    // 24h
  ANIME_INFO: 48 * 60 * 60 * 1000,        // 48h
  EMBED_URL: 6 * 60 * 60 * 1000,          // 6h (volatile)
  SEARCH: 12 * 60 * 60 * 1000,            // 12h
  PLAYER_STATE: 30 * 24 * 60 * 60 * 1000, // 30 days
  HOME_PAGE: 12 * 60 * 60 * 1000,         // 12h
};

let dbInstance = null;

/**
 * Initialize IndexedDB with proper schema
 */
async function initDB() {
  if (dbInstance) return dbInstance;

  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      console.warn('[Cache] IndexedDB not available, falling back to localStorage');
      dbInstance = null;
      resolve(null);
      return;
    }

    const request = indexedDB.open('AniflixCache', 1);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      dbInstance = request.result;
      resolve(dbInstance);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('cache')) {
        const store = db.createObjectStore('cache', { keyPath: 'cacheKey' });
        store.createIndex('expiresAt', 'expiresAt', { unique: false });
        store.createIndex('category', 'category', { unique: false });
      }
    };
  });
}

/**
 * Set cache item with expiration
 */
async function setCacheItem(key, value, ttl = CACHE_TTL.EPISODE_DATA, category = 'general') {
  const cacheEntry = {
    cacheKey: key,
    value: value,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttl,
    category,
    size: JSON.stringify(value).length,
  };

  // Always set in memory cache
  MEMORY_CACHE.set(key, cacheEntry);

  // Try IndexedDB first
  const db = await initDB();
  if (db) {
    try {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readwrite');
        const store = tx.objectStore('cache');
        const req = store.put(cacheEntry);

        req.onerror = () => {
          // Fall back to localStorage if IndexedDB fails
          setLocalStorageCache(key, cacheEntry);
          reject(req.error);
        };

        req.onsuccess = () => resolve(cacheEntry);
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB write failed:', err);
      setLocalStorageCache(key, cacheEntry);
      return cacheEntry;
    }
  } else {
    setLocalStorageCache(key, cacheEntry);
    return cacheEntry;
  }
}

/**
 * Get cache item
 */
async function getCacheItem(key) {
  // Check memory cache first
  const memEntry = MEMORY_CACHE.get(key);
  if (memEntry && memEntry.expiresAt > Date.now()) {
    return memEntry.value;
  }
  if (memEntry && memEntry.expiresAt <= Date.now()) {
    MEMORY_CACHE.delete(key);
  }

  // Try IndexedDB
  const db = await initDB();
  if (db) {
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readonly');
        const store = tx.objectStore('cache');
        const req = store.get(key);

        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const entry = req.result;
          if (entry && entry.expiresAt > Date.now()) {
            MEMORY_CACHE.set(key, entry);
            resolve(entry.value);
          } else if (entry) {
            // Expired, delete it
            deleteIndexedDBCache(key);
            resolve(null);
          } else {
            resolve(null);
          }
        };
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB read failed:', err);
      return getLocalStorageCache(key);
    }
  } else {
    return getLocalStorageCache(key);
  }
}

/**
 * Delete cache item
 */
async function deleteCacheItem(key) {
  MEMORY_CACHE.delete(key);

  const db = await initDB();
  if (db) {
    try {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readwrite');
        const store = tx.objectStore('cache');
        const req = store.delete(key);

        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve();
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB delete failed:', err);
    }
  }

  deleteLocalStorageCache(key);
}

/**
 * Clear all cache by category
 */
async function clearCategoryCache(category) {
  const db = await initDB();
  if (db) {
    try {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readwrite');
        const store = tx.objectStore('cache');
        const index = store.index('category');
        const range = IDBKeyRange.only(category);
        const req = index.getAll(range);

        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const entries = req.result;
          entries.forEach(entry => {
            MEMORY_CACHE.delete(entry.cacheKey);
            store.delete(entry.cacheKey);
          });
          clearLocalStorageCategory(category);
          resolve(entries.length);
        };
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB category clear failed:', err);
    }
  }

  return clearLocalStorageCategory(category);
}

function clearLocalStorageCategory(category) {
  if (typeof localStorage === 'undefined') return 0;

  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('arise_') || key.endsWith('_meta')) continue;

      const raw = localStorage.getItem(key);
      if (!raw) continue;

      try {
        const entry = JSON.parse(raw);
        if (entry?.category === category) {
          keysToRemove.push(key);
        }
      } catch {
        // Ignore malformed cache payloads.
      }
    }

    keysToRemove.forEach((key) => {
      localStorage.removeItem(key);
      localStorage.removeItem(`${key}_meta`);
    });

    return keysToRemove.length;
  } catch (err) {
    console.warn('[Cache] localStorage category clear failed:', err);
    return 0;
  }
}

async function clearAllCache() {
  MEMORY_CACHE.clear();

  const db = await initDB();
  if (db) {
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readwrite');
        const store = tx.objectStore('cache');
        const req = store.clear();

        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve();
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB clear-all failed:', err);
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('arise_')) {
          keysToRemove.push(key);
        }
      }

      keysToRemove.forEach((key) => {
        localStorage.removeItem(key);
        localStorage.removeItem(`${key}_meta`);
      });
    } catch (err) {
      console.warn('[Cache] localStorage clear-all failed:', err);
    }
  }
}

/**
 * Get cache statistics
 */
async function getCacheStats() {
  let totalSize = 0;
  let totalEntries = 0;

  const db = await initDB();
  if (db) {
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readonly');
        const store = tx.objectStore('cache');
        const req = store.getAll();

        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const entries = req.result.filter(e => e.expiresAt > Date.now());
          totalSize = entries.reduce((sum, e) => sum + (e.size || 0), 0);
          totalEntries = entries.length;
          resolve({ totalSize, totalEntries, unit: 'bytes' });
        };
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB stats failed:', err);
      return { totalSize: 0, totalEntries: 0, unit: 'bytes' };
    }
  }

  return { totalSize, totalEntries, unit: 'bytes' };
}

/**
 * Cleanup expired entries
 */
async function cleanupExpiredCache() {
  const db = await initDB();
  if (db) {
    try {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['cache'], 'readwrite');
        const store = tx.objectStore('cache');
        const index = store.index('expiresAt');
        const range = IDBKeyRange.upperBound(Date.now());
        const req = index.getAll(range);

        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const expired = req.result;
          let deleted = 0;

          expired.forEach(entry => {
            MEMORY_CACHE.delete(entry.cacheKey);
            store.delete(entry.cacheKey);
            deleted++;
          });

          resolve(deleted);
        };
      });
    } catch (err) {
      console.warn('[Cache] IndexedDB cleanup failed:', err);
      return 0;
    }
  }
}

/**
 * LocalStorage fallback methods
 */
function setLocalStorageCache(key, entry) {
  if (typeof localStorage === 'undefined') return;
  try {
    // Store in localStorage with metadata
    const lsKey = `arise_${key}`;
    localStorage.setItem(lsKey, JSON.stringify(entry));
    localStorage.setItem(`${lsKey}_meta`, JSON.stringify({
      size: entry.size,
      expiresAt: entry.expiresAt,
    }));
  } catch (err) {
    if (err.name === 'QuotaExceededError') {
      console.warn('[Cache] localStorage quota exceeded');
    }
  }
}

function getLocalStorageCache(key) {
  if (typeof localStorage === 'undefined') return null;
  try {
    const lsKey = `arise_${key}`;
    const json = localStorage.getItem(lsKey);
    if (!json) return null;

    const entry = JSON.parse(json);
    if (entry.expiresAt > Date.now()) {
      MEMORY_CACHE.set(key, entry);
      return entry.value;
    } else {
      localStorage.removeItem(lsKey);
      localStorage.removeItem(`${lsKey}_meta`);
      return null;
    }
  } catch (err) {
    console.warn('[Cache] localStorage read failed:', err);
    return null;
  }
}

function deleteLocalStorageCache(key) {
  if (typeof localStorage === 'undefined') return;
  try {
    const lsKey = `arise_${key}`;
    localStorage.removeItem(lsKey);
    localStorage.removeItem(`${lsKey}_meta`);
  } catch (err) {
    console.warn('[Cache] localStorage delete failed:', err);
  }
}

function deleteIndexedDBCache(key) {
  const db = dbInstance;
  if (!db) return;
  try {
    const tx = db.transaction(['cache'], 'readwrite');
    const store = tx.objectStore('cache');
    store.delete(key);
  } catch (err) {
    console.warn('[Cache] IndexedDB delete failed:', err);
  }
}

/**
 * High-level API for episode data
 */
async function cacheEpisodeData(animeId, episodes) {
  const key = `${CACHE_KEYS.EPISODE_DATA}${animeId}`;
  return setCacheItem(key, episodes, CACHE_TTL.EPISODE_DATA, 'episodes');
}

async function getEpisodeDataCache(animeId) {
  const key = `${CACHE_KEYS.EPISODE_DATA}${animeId}`;
  return getCacheItem(key);
}

/**
 * Episode bundle cache (aggregated API payload)
 */
async function cacheEpisodeBundle(anilistId, bundle) {
  const key = `${CACHE_KEYS.EPISODE_BUNDLE}v12:${anilistId}`;
  return setCacheItem(key, bundle, CACHE_TTL.EPISODE_BUNDLE, 'episode_bundle');
}

async function getEpisodeBundleCache(anilistId) {
  const key = `${CACHE_KEYS.EPISODE_BUNDLE}v12:${anilistId}`;
  return getCacheItem(key);
}

/**
 * High-level API for anime info
 */
async function cacheAnimeInfo(animeId, info) {
  const key = `${CACHE_KEYS.ANIME_INFO}${animeId}`;
  return setCacheItem(key, info, CACHE_TTL.ANIME_INFO, 'anime');
}

async function getAnimeInfoCache(animeId) {
  const key = `${CACHE_KEYS.ANIME_INFO}${animeId}`;
  return getCacheItem(key);
}

/**
 * High-level API for embed URLs
 */
async function cacheEmbedUrl(serverId, episodeKey, embedUrl) {
  const key = `${CACHE_KEYS.EMBED_URL}${serverId}:${episodeKey}`;
  return setCacheItem(key, embedUrl, CACHE_TTL.EMBED_URL, 'embeds');
}

async function getEmbedUrlCache(serverId, episodeKey) {
  const key = `${CACHE_KEYS.EMBED_URL}${serverId}:${episodeKey}`;
  return getCacheItem(key);
}

/**
 * High-level API for search results
 */
function normalizeSearchKey(query) {
  return String(query || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

async function cacheSearchResults(query, results) {
  const key = `${CACHE_KEYS.SEARCH}${normalizeSearchKey(query)}`;
  return setCacheItem(key, results, CACHE_TTL.SEARCH, 'search');
}

async function getSearchResultsCache(query) {
  const key = `${CACHE_KEYS.SEARCH}${normalizeSearchKey(query)}`;
  return getCacheItem(key);
}

/**
 * High-level API for player state (progress, timestamps)
 */
async function cachePlayerState(animeId, epNum, state) {
  const key = `${CACHE_KEYS.PLAYER_STATE}${animeId}:${epNum}`;
  return setCacheItem(key, state, CACHE_TTL.PLAYER_STATE, 'player');
}

async function getPlayerStateCache(animeId, epNum) {
  const key = `${CACHE_KEYS.PLAYER_STATE}${animeId}:${epNum}`;
  return getCacheItem(key);
}

/**
 * High-level API for home page data
 */
async function cacheHomePageData(data, variant = 'default') {
  return setCacheItem(`${CACHE_KEYS.HOME_PAGE}:${variant}`, data, CACHE_TTL.HOME_PAGE, 'home');
}

async function getHomePageDataCache(variant = 'default') {
  return getCacheItem(`${CACHE_KEYS.HOME_PAGE}:${variant}`);
}

// Initialize DB on module load
if (typeof window !== 'undefined') {
  initDB().catch(err => console.warn('[Cache] DB init failed:', err));

  // Cleanup expired cache every hour
  setInterval(() => {
    cleanupExpiredCache().catch(err => console.warn('[Cache] Cleanup failed:', err));
  }, 60 * 60 * 1000);
}

export {
  // General API
  setCacheItem,
  getCacheItem,
  deleteCacheItem,
  clearCategoryCache,
  clearAllCache,
  getCacheStats,
  cleanupExpiredCache,
  // High-level APIs
  cacheEpisodeData,
  getEpisodeDataCache,
  cacheEpisodeBundle,
  getEpisodeBundleCache,
  cacheAnimeInfo,
  getAnimeInfoCache,
  cacheEmbedUrl,
  getEmbedUrlCache,
  cacheSearchResults,
  getSearchResultsCache,
  cachePlayerState,
  getPlayerStateCache,
  cacheHomePageData,
  getHomePageDataCache,
  // Constants
  CACHE_KEYS,
  CACHE_TTL,
};
