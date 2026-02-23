/**
 * aniflixFetcher.js
 *
 * Fetches and caches the Aniflix anime database.
 * Data source: https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt
 *
 * This module:
 *  - Fetches the full anime list once per process (server-side in-memory cache)
 *  - Stores it in Redis (TTL 6 h) to survive cold starts
 *  - Also stores it in sessionStorage on the client to avoid re-fetching on navigation
 *  - Exposes helpers: getAniflixData, findAniflixMatchByAnilistId, findAniflixMatchByName
 */

import { redis } from '@/lib/rediscache';
import {
  resolveAniflixServerConfig,
  buildAniflixApiUrl,
  buildAniflixEmbedUrl,
} from './serverConfig';

const ADATA_URL =
  process.env.NEXT_PUBLIC_ANIME_DATA_URL ||
  'https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt';

const REDIS_KEY = 'aniflix:data';
const REDIS_TTL = 60 * 60 * 6; // 6 hours
const SESSION_KEY = 'aniflix_data_cache';

// In-process memory cache (survives hot-reload in dev; one per worker in prod)
let _memoryCache = null;

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

function parseCommaList(str) {
  if (!str) return [];
  return str.split(',').map((s) => s.trim()).filter(Boolean);
}

function parseUrlList(str) {
  if (!str) return [];
  // Handle both comma + newline separators that appear in the raw data
  return str
    .split(/,\s*\n|\n,|,/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith('http'));
}

/**
 * Parse a raw anime record into our canonical internal format.
 * All array fields are parsed from comma-separated strings.
 */
function parseRecord(item) {
  const cnames = parseCommaList(item.cname);
  const cids = parseCommaList(item.cid);

  // Build server map: { Filemoon: '134625', RpmShare: '128', Cloudio: '6' }
  const servers = {};
  cnames.forEach((name, i) => {
    servers[name] = cids[i] || '';
  });

  return {
    aid: item.aid,
    name: item.name || '',
    jname: item.jname || '',
    poster: parseUrlList(item.poster),
    banner: parseUrlList(item.banner),
    // Preserve originals for server mapping
    cname: cnames,
    cid: cids,
    servers, // { serverName: folderId }
    let: item.let || '',
    trailer: parseUrlList(item.trailer),
    genre: parseCommaList(item.genre),
    type: item.type || '',
    status: item.status || '',
    airing: item.airing === 'true' || item.airing === true,
    studio: item.studio || '',
    producers: parseCommaList(item.producers),
    total_episodes: item.total_episodes || 0,
    pg_rating: item.pg_rating || '',
    sanime: item.sanime ? parseCommaList(item.sanime) : [],
    imdb_rating: item.imdb_rating || null,
    imdb_votes: item.imdb_votes || null,
    synopsis: item.synopsis || '',
    ranime: Array.isArray(item.ranime) ? item.ranime : parseCommaList(item.ranime || ''),
    // Search-optimised lowercase copies
    _nameLower: (item.name || '').toLowerCase().trim(),
    _jnameLower: (item.jname || '').toLowerCase().trim(),
  };
}

// ---------------------------------------------------------------------------
// Fetch & cache
// ---------------------------------------------------------------------------

/**
 * Fetches the Aniflix dataset, using (in order):
 *  1. In-process memory cache
 *  2. Redis cache (server-side)
 *  3. Network fetch from GitHub raw URL
 *
 * Always returns a parsed array. Never throws — returns [] on failure.
 */
export async function getAniflixData() {
  // 1. In-memory
  if (_memoryCache) return _memoryCache;

  // 2. Redis (server-side only — redis is null on edge/client)
  if (redis) {
    try {
      const cached = await redis.get(REDIS_KEY);
      if (cached) {
        _memoryCache = JSON.parse(cached);
        return _memoryCache;
      }
    } catch (e) {
      // Redis miss — continue
    }
  }

  // 3. Network fetch
  try {
    const response = await fetch(ADATA_URL, {
      next: { revalidate: 21600 }, // Next.js edge cache: 6 h
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const text = await response.text();
    const raw = JSON.parse(text);

    const parsed = raw.map(parseRecord);
    _memoryCache = parsed;

    // Store in Redis (server-side)
    if (redis) {
      try {
        await redis.set(REDIS_KEY, JSON.stringify(parsed), 'EX', REDIS_TTL);
      } catch (e) {
        // Redis write failure — not critical
      }
    }

    return parsed;
  } catch (error) {
    console.error('[AniflixFetcher] Failed to fetch data:', error.message);
    return [];
  }
}

/**
 * Client-side version: uses sessionStorage as cache layer before network fetch.
 * Must only be called from browser context.
 */
export async function getAniflixDataClient() {
  if (typeof window === 'undefined') return getAniflixData();

  // Check sessionStorage
  const cached = sessionStorage.getItem(SESSION_KEY);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }

  // Fetch from raw URL
  try {
    const response = await fetch(ADATA_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    const raw = JSON.parse(text);
    const parsed = raw.map(parseRecord);

    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(parsed));
    } catch (e) {
      // Storage quota exceeded — not critical
    }

    return parsed;
  } catch (error) {
    console.error('[AniflixFetcher Client] Failed to fetch:', error.message);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Match helpers
// ---------------------------------------------------------------------------

/**
 * Find an Aniflix record by AniList ID.
 * The Aniflix API stores `aid` which is their own numeric ID — but since the
 * PRD says "Aniflix API conveniently returns AniList ID", we treat `aid` as
 * the AniList ID for mapping purposes.
 *
 * @param {number|string} anilistId
 */
export async function findAniflixMatchByAnilistId(anilistId) {
  if (!anilistId) return null;
  const data = await getAniflixData();
  const id = parseInt(anilistId, 10);
  return data.find((item) => item.aid === id) || null;
}

/**
 * Find an Aniflix record by anime name (English or Japanese).
 * Uses strict lowercase equality first, then fuzzy word-overlap fallback.
 *
 * @param {string} animeName
 */
export async function findAniflixMatchByName(animeName) {
  if (!animeName) return null;
  const data = await getAniflixData();
  const lowerQuery = animeName.toLowerCase().trim();

  // Strict exact match
  const exact = data.find(
    (item) => item._nameLower === lowerQuery || item._jnameLower === lowerQuery,
  );
  if (exact) return exact;

  // Partial / contains match
  const partial = data.find(
    (item) =>
      item._nameLower.includes(lowerQuery) ||
      lowerQuery.includes(item._nameLower) ||
      item._jnameLower.includes(lowerQuery),
  );
  return partial || null;
}

/**
 * Convenience: try AniList ID first, then name.
 */
export async function findAniflixMatch(animeName, anilistId = null) {
  if (anilistId) {
    const byId = await findAniflixMatchByAnilistId(anilistId);
    if (byId) return byId;
  }
  return findAniflixMatchByName(animeName);
}

// ---------------------------------------------------------------------------
// Episode list fetchers (per Aniflix server)
// ---------------------------------------------------------------------------

const MAX_PAGES = parseInt(process.env.MAX_FETCH_PAGES || '3', 10);

function extractEpisodeNumber(title) {
  let match = title.match(/S\d+E(\d+)/i);
  if (match) return parseInt(match[1], 10);
  match = title.match(/(?:^|\D)(\d{1,4})(?:\D|$)/);
  if (match) return parseInt(match[1], 10);
  return 1;
}

function extractFileCode(raw) {
  if (!raw) return '';
  let code = raw;
  if (raw.includes('/e/')) code = raw.split('/e/')[1].split('/')[0].split('?')[0];
  else if (raw.includes('/d/')) code = raw.split('/d/')[1].split('/')[0].split('?')[0];
  else code = raw.replace(/^.*\//, '').split('?')[0].split('.')[0];
  return code;
}

/**
 * Fetch episode file list for a specific Aniflix server + folder ID.
 * Returns array of { episodeNumber, title, file_code, thumbnail, embedUrl }
 *
 * @param {string} cname  - e.g. 'Filemoon', 'RpmShare', 'Cloudio', 'Aniflix'
 * @param {string} folderId
 */
export async function fetchAniflixEpisodes(cname, folderId) {
  const config = resolveAniflixServerConfig(cname);
  if (!config) {
    console.warn(`[AniflixFetcher] Unknown server: ${cname}`);
    return [];
  }

  // Check redis cache first
  const cacheKey = `aniflix:eps:${cname}:${folderId}`;
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch (e) {}
  }

  const allFiles = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const apiUrl = buildAniflixApiUrl(config, folderId, page);
    try {
      const resp = await fetch(apiUrl, { next: { revalidate: 300 } });
      if (!resp.ok) break;
      const data = await resp.json();
      const files = data?.result?.files || data?.files || data?.data?.files || [];
      if (!files.length) break;
      allFiles.push(...files);
    } catch (err) {
      console.error(`[AniflixFetcher] Page ${page} fetch error:`, err.message);
      break;
    }
  }

  const episodes = allFiles
    .map((file) => {
      const rawCode = file.file_code || file.link || file.url || '';
      const fileCode = extractFileCode(rawCode);
      return {
        episodeNumber: extractEpisodeNumber(file.title || ''),
        title: file.title || '',
        file_code: fileCode,
        thumbnail: file.thumbnail || file.splash_img || '',
        embedUrl: buildAniflixEmbedUrl(config, fileCode),
        serverName: config.name,
      };
    })
    .sort((a, b) => a.episodeNumber - b.episodeNumber);

  // Deduplicate by episodeNumber (keep first occurrence)
  const seen = new Set();
  const unique = episodes.filter((e) => {
    if (seen.has(e.episodeNumber)) return false;
    seen.add(e.episodeNumber);
    return true;
  });

  const cacheTtl = parseInt(process.env.EPISODES_CACHE_TIME || '300', 10);
  if (redis) {
    try {
      await redis.set(cacheKey, JSON.stringify(unique), 'EX', cacheTtl);
    } catch (e) {}
  }

  return unique;
}

/**
 * Get the embed URL for a specific episode number from an Aniflix server.
 *
 * @param {string} cname
 * @param {string} folderId
 * @param {number} episodeNumber
 * @returns {string|null}
 */
export async function getAniflixEpisodeEmbed(cname, folderId, episodeNumber) {
  const episodes = await fetchAniflixEpisodes(cname, folderId);
  const ep = episodes.find((e) => e.episodeNumber === episodeNumber);
  return ep?.embedUrl || null;
}
