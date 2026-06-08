/**
 * aniflixFetcher.js
 *
 * Fetches and caches the Aniflix anime database.
 * Data source: https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt
 *
 * This module:
 *  - Fetches the full anime list (fresh data)
 *  - Uses in-memory cache on the client to avoid re-fetching on navigation
 *  - Exposes helpers: getAniflixData, findAniflixMatchByAnilistId, findAniflixMatchByName
 */

const ADATA_URL =
  process.env.NEXT_PUBLIC_ANIME_DATA_URL ||
  'https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt';

// In-process memory cache for client (resets on reload)
let _clientMemoryCache = null;

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

function parseCommaList(str) {
  if (!str) return [];
  return str.split(',').map((s) => s.trim()).filter(Boolean);
}

function parseUrlList(str) {
  if (!str) return [];
  return str
    .split(/,\s*\n|\n,|,/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith('http'));
}

function normalizeComparableTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\b&\b/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse a raw anime record into our canonical internal format.
 */
function parseRecord(item) {
  const cnames = parseCommaList(item.cname);
  const cids = parseCommaList(item.cid);

  const servers = {};
  cnames.forEach((name, i) => {
    servers[name] = cids[i] || '';
  });

  const rawAnilistId = item.anilist_id;
  const anilistId =
    rawAnilistId && rawAnilistId !== 'N/A' && !isNaN(rawAnilistId)
      ? String(rawAnilistId)
      : null;

  const rawMalId = item.mal_id ?? item.myanimelist_id;
  const malId =
    rawMalId && rawMalId !== 'N/A' && !isNaN(rawMalId)
      ? String(rawMalId)
      : null;

  const rawKitsuId = item.kitsu_id;
  const kitsuId =
    rawKitsuId && rawKitsuId !== 'N/A' && !isNaN(rawKitsuId)
      ? String(rawKitsuId)
      : null;

  return {
    aid: item.aid,
    name: item.name || '',
    jname: item.jname || '',
    poster: parseUrlList(item.poster),
    banner: parseUrlList(item.banner),
    cname: cnames,
    cid: cids,
    servers,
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
    rname: Array.isArray(item.ranime) ? item.ranime : parseCommaList(item.ranime || ''),
    sname: parseCommaList(item.sanime || ''),
    anilist_id: anilistId,
    mal_id: malId,
    kitsu_id: kitsuId,
    _nameLower: (item.name || '').toLowerCase().trim(),
    _jnameLower: (item.jname || '').toLowerCase().trim(),
  };
}

// ---------------------------------------------------------------------------
// Fetch & cache
// ---------------------------------------------------------------------------

let _serverDataPromise = null;

/**
 * Server-side fetch (Next.js Edge/Node runtime).
 * Fetches and parses the full Aniflix anime database.
 * Uses a singleton promise to avoid redundant fetches within the same request.
 */
export async function getAniflixData() {
  if (_serverDataPromise) return _serverDataPromise;

  _serverDataPromise = (async () => {
    try {
      const response = await fetch(ADATA_URL, {
        next: { revalidate: 300 }, // Cache for 5 minutes
        headers: {
          'User-Agent': 'AniflixEdgeClient/1.0',
          'Accept': 'application/json'
        }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const text = await response.text();
      const raw = JSON.parse(text);
      if (!Array.isArray(raw)) throw new Error("Data is not an array");

      return raw.map(parseRecord);
    } catch (error) {
      console.error(`[AniflixFetcher] FETCH_DATA_ERROR: ${error.message} | URL: ${ADATA_URL}`);
      _serverDataPromise = null; // Allow retry on failure
      return [];
    }
  })();

  return _serverDataPromise;
}

/**
 * Client-side fetch.
 * Uses in-memory cache to persist data across navigation while browsing,
 * but resets on page refresh/reload.
 */
export async function getAniflixDataClient({ forceRefresh = false } = {}) {
  if (typeof window === 'undefined') return getAniflixData();

  if (!forceRefresh && _clientMemoryCache) return _clientMemoryCache;

  try {
    const response = await fetch(ADATA_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    const raw = JSON.parse(text);
    if (!Array.isArray(raw)) throw new Error("Data is not an array");

    _clientMemoryCache = raw.map(parseRecord);
    return _clientMemoryCache;
  } catch (error) {
    console.error('[AniflixFetcher Client] Failed to fetch:', error.message);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Season normalisation + match helpers
// ---------------------------------------------------------------------------

function extractSeasonInfo(title) {
  if (!title) return { baseName: '', season: 1 };
  let name = title.trim();
  let season = 1;

  name = name
    .replace(/\b(?:cour|part)\s*(\d+|[ivxlcdm]+)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const patterns = [
    /\bseason\s*(\d+)\b/i,
    /\b(\d+)(?:st|nd|rd|th)\s+season\b/i,
    /(?:^|\s)s(\d+)(?:\s|$)/i,
    /\s+(\d+)\s*(?:-.*)?$/,
  ];

  for (const re of patterns) {
    const m = name.match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n >= 1 && n <= 20) {
        season = n;
        name = name.replace(re, '').replace(/\s{2,}/g, ' ').trim();
        name = name.replace(/[-–]+\s*$/, '').trim();
        break;
      }
    }
  }

  return { baseName: name.trim(), season };
}

function scoreMatch(item, queryLower, queryBaseLower, querySeason) {
  const nameLower = item._nameLower;
  const jnameLower = item._jnameLower;
  const { baseName: itemBase, season: itemSeason } = extractSeasonInfo(item.name);
  const itemBaseLower = itemBase.toLowerCase();

  const { baseName: itemJBase } = extractSeasonInfo(item.jname || '');
  const itemJBaseLower = itemJBase.toLowerCase();
  const nameNorm = normalizeComparableTitle(item.name);
  const jnameNorm = normalizeComparableTitle(item.jname);
  const queryNorm = normalizeComparableTitle(queryLower);
  const itemBaseNorm = normalizeComparableTitle(itemBaseLower);
  const itemJBaseNorm = normalizeComparableTitle(itemJBaseLower);
  const queryBaseNorm = normalizeComparableTitle(queryBaseLower);

  let score = 0;

  if (nameLower === queryLower || jnameLower === queryLower || nameNorm === queryNorm || jnameNorm === queryNorm) {
    score += 1000;
  }

  if (itemBaseLower === queryBaseLower || itemJBaseLower === queryBaseLower || itemBaseNorm === queryBaseNorm || itemJBaseNorm === queryBaseNorm) {
    score += 800;
  } else {
    const itemComparable = itemBaseNorm || itemBaseLower;
    const queryComparable = queryBaseNorm || queryBaseLower;
    const longer = Math.max(itemComparable.length, queryComparable.length);
    const shorter = Math.min(itemComparable.length, queryComparable.length);
    const ratio = shorter / longer;

    if (
      (itemComparable.includes(queryComparable) || queryComparable.includes(itemComparable)) &&
      ratio >= 0.85
    ) {
      score += 200;
    }
  }

  if (itemSeason === querySeason) {
    score += 300;
  } else if (querySeason > 1 && itemSeason === 1) {
    score -= 500;
  }

  return score;
}

export async function findAniflixMatchByName(animeName) {
  if (!animeName) return null;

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

  return bestScore >= 500 ? bestItem : null;
}

export async function findAniflixMatchByAnilistId(anilistId) {
  if (!anilistId) return null;
  const str = String(anilistId);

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

  const data = await getAniflixData();
  return data.find((item) => item.anilist_id === str) || null;
}

export async function getAniflixDataById(aid) {
  const numericAid = parseInt(aid, 10);
  if (isNaN(numericAid)) return null;
  const data = await getAniflixData();
  return data.find((item) => item.aid === numericAid) || null;
}

export async function findAniflixMatchByTitles(titles) {
  if (!titles?.length) return null;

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

export async function findAniflixMatch(animeName, anilistId = null) {
  return findAniflixMatchByName(animeName);
}
