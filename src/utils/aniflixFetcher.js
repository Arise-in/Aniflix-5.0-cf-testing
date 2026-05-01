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

function normalizeComparableTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\b&\b/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

    // Parse anilist_id: store as string if valid number, otherwise null (covers "N/A", missing)
    const rawAnilistId = item.anilist_id;
    const anilistId =
      rawAnilistId && rawAnilistId !== 'N/A' && !isNaN(rawAnilistId)
        ? String(rawAnilistId)
        : null;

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
      // rname = related anime names (array). ranime and rname both point to same field.
      rname: Array.isArray(item.ranime) ? item.ranime : parseCommaList(item.ranime || ''),
      // sname = similar anime names (comma-separated string → array)
      sname: parseCommaList(item.sanime || ''),
      // AniList ID from ADATA (null when "N/A" or absent)
      anilist_id: anilistId,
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
export async function getAniflixData({ forceRefresh = false } = {}) {
  // 1. In-memory
  if (!forceRefresh && _memoryCache) return _memoryCache;

  // 2. Redis (server-side only — redis is null on edge/client)
  if (!forceRefresh && redis) {
    try {
      const cached = await redis.get(REDIS_KEY);
      if (cached) {
        const parsedCached = JSON.parse(cached);
        if (Array.isArray(parsedCached)) {
          _memoryCache = parsedCached;
          return _memoryCache;
        }
      }
    } catch (e) {
      // Redis miss — continue
    }
  }

  // 3. Network fetch
  try {
    const response = await fetch(ADATA_URL, {
      next: { revalidate: forceRefresh ? 0 : 21600 },
      headers: {
        'User-Agent': 'AniflixEdgeClient/1.0',
        'Accept': 'application/json'
      }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const text = await response.text();
    const raw = JSON.parse(text);

    if (!Array.isArray(raw)) throw new Error("Data is not an array");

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
export async function getAniflixDataClient({ forceRefresh = false } = {}) {
  if (typeof window === 'undefined') return getAniflixData({ forceRefresh });

  // Check sessionStorage
  const cached = forceRefresh ? null : sessionStorage.getItem(SESSION_KEY);
  if (cached) {
    try {
      const parsedCached = JSON.parse(cached);
      if (Array.isArray(parsedCached)) return parsedCached;
    } catch (e) {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }

  // Fetch from raw URL
  try {
    const response = await fetch(ADATA_URL, {
      cache: forceRefresh ? 'no-store' : 'force-cache',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    const raw = JSON.parse(text);
    if (!Array.isArray(raw)) throw new Error("Data is not an array");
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
// Season normalisation + match helpers
// ---------------------------------------------------------------------------

/**
 * Extract a canonical season number from a title string.
 * Returns { baseName, season } where season defaults to 1 if none found.
 * Examples:
 *   "Jujutsu Kaisen Season 2"   → { baseName: "Jujutsu Kaisen", season: 2 }
 *   "Jujutsu Kaisen 2nd Season" → { baseName: "Jujutsu Kaisen", season: 2 }
 *   "My Hero Academia 2"        → { baseName: "My Hero Academia", season: 2 }
 *   "Solo Leveling"             → { baseName: "Solo Leveling", season: 1 }
 */
function extractSeasonInfo(title) {
  if (!title) return { baseName: '', season: 1 };
  let name = title.trim();
  let season = 1;

  // Cour/part markers are release splits, not always database season numbers.
  // Strip them before the trailing-number rule so "Cour 3" does not become S3.
  name = name
    .replace(/\b(?:cour|part)\s*(\d+|[ivxlcdm]+)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const patterns = [
    // "Season 2", "Season II"
    /\bseason\s*(\d+)\b/i,
    // "2nd Season", "3rd Season"
    /\b(\d+)(?:st|nd|rd|th)\s+season\b/i,
    // "S2" standalone (not part of SxxExx)
    /(?:^|\s)s(\d+)(?:\s|$)/i,
    // Trailing " 2" " 3" etc — e.g. "Boku no Hero Academia 2"
    /\s+(\d+)\s*(?:-.*)?$/,
  ];

  for (const re of patterns) {
    const m = name.match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n >= 1 && n <= 20) {
        season = n;
        name = name.replace(re, '').replace(/\s{2,}/g, ' ').trim();
        // Strip trailing dashes/hyphens left over
        name = name.replace(/[-–]+\s*$/, '').trim();
        break;
      }
    }
  }

  return { baseName: name.trim(), season };
}

/**
 * Score a candidate ADATA record against a query.
 * Higher score = better match.
 *
 * Scoring tiers (minimum to pass = 500):
 *  1000 — exact full-title match (name or jname)
 *   800 — exact base-name match after season stripping
 *   300 — Season bonus (added on top of base match)
 *  -500 — wrong season penalty (prevents S1 stealing S2+ slots)
 *
 * Partial substring matches no longer score above the threshold,
 * preventing unrelated anime from being returned when the query
 * only appears as a fragment of a much longer title.
 */
function scoreMatch(item, queryLower, queryBaseLower, querySeason) {
  const nameLower = item._nameLower;
  const jnameLower = item._jnameLower;
  const { baseName: itemBase, season: itemSeason } = extractSeasonInfo(item.name);
  const itemBaseLower = itemBase.toLowerCase();

  // Also extract base from jname for Japanese title matching
  const { baseName: itemJBase } = extractSeasonInfo(item.jname || '');
  const itemJBaseLower = itemJBase.toLowerCase();
  const nameNorm = normalizeComparableTitle(item.name);
  const jnameNorm = normalizeComparableTitle(item.jname);
  const queryNorm = normalizeComparableTitle(queryLower);
  const itemBaseNorm = normalizeComparableTitle(itemBaseLower);
  const itemJBaseNorm = normalizeComparableTitle(itemJBaseLower);
  const queryBaseNorm = normalizeComparableTitle(queryBaseLower);

  let score = 0;

  // Exact full name match (best possible)
  if (nameLower === queryLower || jnameLower === queryLower || nameNorm === queryNorm || jnameNorm === queryNorm) {
    score += 1000;
  }

  // Exact base name match (after season stripping)
  if (itemBaseLower === queryBaseLower || itemJBaseLower === queryBaseLower || itemBaseNorm === queryBaseNorm || itemJBaseNorm === queryBaseNorm) {
    score += 800;
  } else {
    // Partial match — only reward if the overlap ratio is very high
    // to avoid false positives like "Magister" matching inside a long unrelated title
    const itemComparable = itemBaseNorm || itemBaseLower;
    const queryComparable = queryBaseNorm || queryBaseLower;
    const longer = Math.max(itemComparable.length, queryComparable.length);
    const shorter = Math.min(itemComparable.length, queryComparable.length);
    const ratio = shorter / longer;

    if (
      (itemComparable.includes(queryComparable) || queryComparable.includes(itemComparable)) &&
      ratio >= 0.85  // names must be at least 85% the same length
    ) {
      score += 200;
    }
    // else: no score — partial match with low ratio is ignored
  }

  // Season number match bonus (only meaningful combined with a base match)
  if (itemSeason === querySeason) {
    score += 300;
  } else if (querySeason > 1 && itemSeason === 1) {
    // Wrong season — penalise heavily so S1 doesn't steal S2+ matches
    score -= 500;
  }

  return score;
}

/**
 * Find an Aniflix record by anime name (English or Japanese).
 * Uses scored matching so Season 2/3 titles win over Season 1 base-name matches.
 *
 * When called from the browser, routes through /api/aniflix/match to avoid
 * fetching the large raw ADATA file on mobile.
 *
 * @param {string} animeName
 */
export async function findAniflixMatchByName(animeName) {
  if (!animeName) return null;

  // Client-side: use the API proxy route
  if (typeof window !== 'undefined') {
    try {
      const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
      const apiUrl = workerUrl ? `${workerUrl}/api/aniflix/match?name=${encodeURIComponent(animeName)}` : `/api/aniflix/match?name=${encodeURIComponent(animeName)}`;
      const res = await fetch(apiUrl);
      if (res.ok) {
        const json = await res.json();
        return json?.match || null;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  // Server-side: use in-process data
  const data = await getAniflixData();
  const lowerQuery = animeName.toLowerCase().trim();
  const { baseName: queryBase, season: querySeason } = extractSeasonInfo(animeName);
  const queryBaseLower = queryBase.toLowerCase();

  let bestScore = 0;
  let bestItem = null;

  for (const item of data) {
    const s = scoreMatch(item, lowerQuery, queryBaseLower, querySeason);
    if (s > bestScore) {
      bestScore = s;
      bestItem = item;
    }
  }

  // Require a minimum score to avoid garbage matches
  // 500 = exact base name match; anything below is a false positive
  return bestScore >= 500 ? bestItem : null;
}

/**
 * Find an Aniflix record by AniList ID.
 * ADATA now includes an `anilist_id` field — use it for exact matching.
 * Falls back to null if not found (caller should then use name matching).
 *
 * When called from the browser, routes through /api/aniflix/match?anilistId=...
 *
 * @param {number|string} anilistId
 */
export async function findAniflixMatchByAnilistId(anilistId) {
  if (!anilistId) return null;
  const str = String(anilistId);

  // Client-side: use API proxy route
  if (typeof window !== 'undefined') {
    try {
      const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
      const apiUrl = workerUrl ? `${workerUrl}/api/aniflix/match?anilistId=${encodeURIComponent(str)}` : `/api/aniflix/match?anilistId=${encodeURIComponent(str)}`;
      const res = await fetch(apiUrl);
      if (res.ok) {
        const json = await res.json();
        return json?.match || null;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  // Server-side: direct lookup in parsed data
  const data = await getAniflixData();
  return data.find((item) => item.anilist_id === str) || null;
}

/**
 * Get a single Aniflix record by its internal `aid` (sequential integer key).
 *
 * @param {number|string} aid
 */
export async function getAniflixDataById(aid) {
  const numericAid = parseInt(aid, 10);
  if (isNaN(numericAid)) return null;
  const data = await getAniflixData();
  return data.find((item) => item.aid === numericAid) || null;
}

/**
 * Convenience: try multiple title variants and return the best match.
 * Accepts an array of candidate titles (e.g. english, romaji, native).
 *
 * When called from the browser, uses the /api/aniflix/match proxy route
 * instead of fetching the large raw ADATA file directly — this fixes
 * mobile browsers where large cross-origin fetches fail or time out.
 *
 * @param {string[]} titles
 */
export async function findAniflixMatchByTitles(titles) {
  if (!titles?.length) return null;

  // Client-side: use the API proxy route to avoid large mobile fetches
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams();
      titles.filter(Boolean).forEach(t => params.append('titles[]', t));
      const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
      const apiUrl = workerUrl ? `${workerUrl}/api/aniflix/match?${params.toString()}` : `/api/aniflix/match?${params.toString()}`;
      const res = await fetch(apiUrl);
      if (res.ok) {
        const json = await res.json();
        if (json?.match) return json.match;
      }
    } catch (e) {
      // silent fail
    }
    return null;
  }

  // Server-side: use in-process data (fast)
  const data = await getAniflixData();

  let globalBestScore = 0;
  let globalBestItem = null;

  for (const title of titles) {
    if (!title) continue;
    const lowerQuery = title.toLowerCase().trim();
    const { baseName: queryBase, season: querySeason } = extractSeasonInfo(title);
    const queryBaseLower = queryBase.toLowerCase();

    for (const item of data) {
      const s = scoreMatch(item, lowerQuery, queryBaseLower, querySeason);
      if (s > globalBestScore) {
        globalBestScore = s;
        globalBestItem = item;
      }
    }
  }

  return globalBestScore >= 500 ? globalBestItem : null;
}

/**
 * Convenience: try name matching (anilistId param ignored — kept for compat).
 */
export async function findAniflixMatch(animeName, anilistId = null) {
  return findAniflixMatchByName(animeName);
}
