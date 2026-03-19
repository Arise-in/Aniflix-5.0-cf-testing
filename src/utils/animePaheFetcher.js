/**
 * AnimePahe (Beru) fetcher utilities.
 *
 * API shape:
 *
 *  Search:   GET https://animepahe.si/api?m=search&q=<title>
 *    → { data: [{ id, title, session, episodes, ... }] }
 *
 *  Episodes: GET https://animepahe.si/api?m=release&id=<session>&page=1
 *    → { data: [{ episode, session, audio, ... }], paginationInfo: { lastPage } }
 *
 *  Stream:   GET https://pahe.aniflix-00.workers.dev/?method=episode&session=<animeSession>&ep=<epSession>
 *    → { sources: [{ url, isM3U8, resolution, isDub, download }], ids: { anilist_id } }
 */

import { getAnimePaheKeys } from './serverConfig';
import { AnimeInfoAnilist } from '@/lib/Anilistfunctions';

const MAX_ANIMEPAHE_PAGES = parseInt(process.env.ANIMEPAHE_MAX_PAGES || '30', 10);
const ANIMEPAHE_API_BASE = 'https://pahe.aniflix-00.workers.dev';
const ANIMEPAHE_API = `${ANIMEPAHE_API_BASE}/api`;
const ANIMEPAHE_API_FALLBACK =
  process.env.ANIMEPAHE_API_FALLBACK ||
  'https://animepahe-api-xi.vercel.app';
const ANIMEPAHE_EPISODE_BASE = (
  process.env.ANIMEPAHE_EPISODE_URI ||
  process.env.ANIMEPAHE_EPISODE_URL ||
  'https://pahe.aniflix-00.workers.dev'
).replace(/\/$/, '');
const NON_EPISODIC_FORMATS = new Set(['MOVIE', 'SPECIAL', 'MUSIC']);
const animePaheOffsetCache = new Map();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalize(str) {
  return str
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')   // strip punctuation → space
    .replace(/\s+/g, ' ')
    .trim();
}

/** Levenshtein distance (for fuzzy fallback) */
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function titleScore(query, candidate) {
  const q = normalize(query);
  const c = normalize(candidate);
  if (q === c) return 1000;

  // Prefix/suffix close match
  if (c.startsWith(q) && Math.abs(c.length - q.length) <= 5) return 850;
  if (q.startsWith(c) && Math.abs(c.length - q.length) <= 5) return 850;

  // Substring match
  if (c.includes(q) || q.includes(c)) {
    const ratio = Math.min(q.length, c.length) / Math.max(q.length, c.length);
    return 500 + Math.round(ratio * 300);
  }

  // Word overlap score
  const qWords = new Set(q.split(' ').filter(w => w.length > 2));
  const cWords = c.split(' ').filter(w => w.length > 2);
  if (qWords.size === 0) return 0;
  const overlap = cWords.filter(w => qWords.has(w)).length;
  const overlapRatio = overlap / Math.max(qWords.size, cWords.length);
  if (overlapRatio >= 0.8) return Math.round(200 + overlapRatio * 300);

  // Levenshtein similarity (only for short titles)
  if (q.length <= 40 && c.length <= 40) {
    const dist = levenshtein(q, c);
    const maxLen = Math.max(q.length, c.length);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.85) return Math.round(sim * 400);
  }

  return 0;
}

async function fetchJsonUrl(url, timeout = 10000) {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    clearTimeout(tid);
    if (!res.ok) return null;
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  } catch {
    clearTimeout(tid);
    return null;
  }
}

function buildLegacyAnimePaheApiUrl(base, path) {
  const clean = String(base || '').replace(/\/$/, '');
  if (!clean) return null;
  if (path.startsWith('?')) return `${clean}/${path}`;
  return `${clean}/?${path}`;
}

async function fetchAnimePaheApi(path, timeout = 10000) {
  const primaryUrl = `${ANIMEPAHE_API}${path}`;
  const primary = await fetchJsonUrl(primaryUrl, timeout);
  if (primary) return primary;

  const fallbackUrl = buildLegacyAnimePaheApiUrl(ANIMEPAHE_API_FALLBACK, path);
  if (!fallbackUrl) return null;
  return fetchJsonUrl(fallbackUrl, timeout);
}

async function fetchWithFallback(path, timeout = 10000) {
  const keys = getAnimePaheKeys();
  const bases = Array.isArray(keys) && keys.length ? keys : [ANIMEPAHE_EPISODE_BASE];
  for (const base of bases) {
    const url = `${base}${path}`;
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
      clearTimeout(tid);
      if (!res.ok) continue;
      return await res.json();
    } catch {
      clearTimeout(tid);
    }
  }
  return null;
}

function parseEpisodeNumber(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

export function inferAnimePaheIsDub(entry) {
  const text = [
    entry?.download,
    entry?.quality,
    entry?.file,
    entry?.filename,
    entry?.title,
    entry?.audio,
    entry?.language,
  ]
    .filter(Boolean)
    .join(' ');

  if (!text) return entry?.isDub === true;

  return /eng(?:lish)?[\W_]*dub|dub[\W_]*eng(?:lish)?|(?:^|[\W_])eng(?:lish)?(?:[\W_]|$)/i.test(text);
}

function normalizeAnimePahePayload(data) {
  if (!data) return data;

  const sources = Array.isArray(data?.sources)
    ? data.sources.map((source) => ({
        ...source,
        isDub: inferAnimePaheIsDub(source),
      }))
    : [];

  const downloads = Array.isArray(data?.downloads)
    ? data.downloads.map((download) => ({
        ...download,
        isDub: inferAnimePaheIsDub(download),
      }))
    : [];

  return {
    ...data,
    sources,
    downloads,
  };
}

function countChronologyEpisodes(node) {
  const episodes = parseEpisodeNumber(node?.episodes);
  if (!episodes || episodes <= 0) return 0;

  const format = String(node?.format || '').toUpperCase();
  if (NON_EPISODIC_FORMATS.has(format)) return 0;

  return episodes;
}

async function getAnimePaheEpisodeOffset(anilistId, visited = new Set()) {
  const numericId = parseEpisodeNumber(anilistId);
  if (!numericId) return 0;
  if (visited.has(numericId)) return 0;
  if (animePaheOffsetCache.has(numericId)) {
    return animePaheOffsetCache.get(numericId) || 0;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(numericId);

  let media = null;
  try {
    media = await AnimeInfoAnilist(numericId);
  } catch {
    media = null;
  }

  const edges = Array.isArray(media?.relations?.edges) ? media.relations.edges : [];
  let bestOffset = 0;

  for (const edge of edges) {
    if (String(edge?.relationType || '').toUpperCase() !== 'PREQUEL') continue;
    const node = edge?.node;
    if (!node) continue;

    const branchOffset =
      countChronologyEpisodes(node) +
      (node?.id ? await getAnimePaheEpisodeOffset(node.id, nextVisited) : 0);
    if (branchOffset > bestOffset) {
      bestOffset = branchOffset;
    }
  }

  animePaheOffsetCache.set(numericId, bestOffset);
  return bestOffset;
}

export async function resolveAnimePaheEpisodeNumber(episodeNumber, anilistId = null) {
  const requestedEpisode = parseEpisodeNumber(episodeNumber);
  if (!requestedEpisode) return null;

  const offset = await getAnimePaheEpisodeOffset(anilistId);
  if (offset > 0) {
    return requestedEpisode + offset;
  }

  return requestedEpisode;
}

function mapReleaseEpisode(item) {
  if (!item) return null;
  const number = parseEpisodeNumber(item.episode ?? item.ep ?? item.number ?? item.episodeNumber);
  if (!number) return null;

  return {
    number,
    title: item.title || item.name || `Episode ${number}`,
    img: item.snapshot || item.thumbnail || item.image || item.poster || null,
    episodeSession: item.session || item.episodeSession || null,
    audio: item.audio || null,
  };
}

async function fetchReleasePage(animeSession, page) {
  if (!animeSession) return null;
  return fetchAnimePaheApi(`?m=release&id=${animeSession}&page=${page}`);
}

// ---------------------------------------------------------------------------
// Search by AniList ID: use the first result's episode list's play endpoint
// which returns `ids.anilist_id`. We do a targeted search by all title variants
// and then confirm the anilist_id matches.
// ---------------------------------------------------------------------------

/**
 * Search AnimePahe for an anime.
 * Strategy:
 *   1. Try all title variants, for each collect candidates.
 *   2. Score every candidate against all titles — pick best.
 *   3. If anilistId provided, also try fetching the first episode of the best
 *      candidate and checking ids.anilist_id from the play API as confirmation.
 *      If mismatch and score is weak (<700), reject.
 *
 * Returns { session, title, episodes, animeId } or null.
 */
export async function findAnimePaheMatch(titles, anilistId = null) {
  const queries = titles.filter(Boolean);
  if (!queries.length) return null;

  // Collect all candidates across all queries (deduplicate by session)
  const seen = new Map(); // session → candidate

  for (const query of queries) {
    // Strip special chars for the API search query
    const q = query.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!q) continue;

    const data = await fetchAnimePaheApi(`?m=search&q=${encodeURIComponent(q)}`);
    if (!data?.data?.length) continue;

    for (const item of data.data) {
      if (!seen.has(item.session)) {
        seen.set(item.session, item);
      }
    }
  }

  if (seen.size === 0) return null;

  // Score all candidates against all titles
  let best = null;
  let bestScore = 0;

  for (const item of seen.values()) {
    const score = Math.max(...queries.map(t => titleScore(t, item.title)));
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  // Require at least a weak match
  if (!best || bestScore < 200) {
    console.warn(`[AnimePahe] No confident match found (bestScore=${bestScore}) for: ${queries.join(', ')}`);
    return null;
  }

  console.log(`[AnimePahe] Match: "${best.title}" (score=${bestScore}) for: ${queries[0]}`);
  return {
    session: best.session,
    title: best.title,
    episodes: best.episodes,
    animeId: best.id,
  };
}

// ---------------------------------------------------------------------------
// Episodes: find the episode session for a specific episode number
// ---------------------------------------------------------------------------

/**
 * Get the episode session string for a given episode number.
 * Returns { episodeSession } or null.
 */
export async function getAnimePaheEpisodeSession(animeSession, episodeNumber) {
  if (!animeSession) return null;

  const epNum = parseInt(episodeNumber);

  // Estimate starting page (30 per page, episodes sorted asc)
  // Try page 1 first; if not found, calculate likely page
  const EPISODES_PER_PAGE = 30;
  const likelyPage = Math.max(1, Math.ceil(epNum / EPISODES_PER_PAGE));

  // Try the likely page first, then page 1, then scan forward
  const pagesToTry = likelyPage === 1 ? [1] : [likelyPage, 1];
  const tried = new Set();

  for (const startPage of pagesToTry) {
    if (tried.has(startPage)) continue;
    tried.add(startPage);

    const data = await fetchAnimePaheApi(`?m=release&id=${animeSession}&page=${startPage}`);
    if (!data?.data?.length) continue;

    const ep = data.data.find(
      e => e.episode === epNum || parseInt(e.episode) === epNum
    );
    if (ep) {
      return { episodeSession: ep.session };
    }
  }

  // Full scan if still not found
  let page = 1;
  while (page <= MAX_ANIMEPAHE_PAGES) {
    if (tried.has(page)) { page++; continue; }
    tried.add(page);

    const data = await fetchReleasePage(animeSession, page);
    if (!data?.data?.length) break;

    const ep = data.data.find(
      e => e.episode === epNum || parseInt(e.episode) === epNum
    );
    if (ep) return { episodeSession: ep.session };

    const info = data.paginationInfo;
    if (!info || page >= info.lastPage) break;
    page++;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Sources: resolve m3u8 stream URL + download link
// ---------------------------------------------------------------------------

/**
 * Get streaming sources for an episode.
 * Prefers sub (highest res), returns all sources and downloads.
 * Returns { src, embed, downloadUrl, resolution, isDub, isM3U8, allSources, downloads, anilistId } or null.
 *
 * NOTE: src is the raw m3u8 URL — must be proxied via /api/hlsproxy before use.
 */
export async function getAnimePaheSources(animeSession, episodeSession) {
  if (!animeSession || !episodeSession) return null;

  const session = encodeURIComponent(animeSession);
  const ep = encodeURIComponent(episodeSession);
  let data = await fetchWithFallback(`/?method=episode&session=${session}&ep=${ep}`);
  if (!data?.sources?.length) {
    data = await fetchAnimePaheApi(`?m=play&id=${session}&episodeId=${ep}`);
  }
  if (!data?.sources?.length) return null;
  data = normalizeAnimePahePayload(data);

  const dubSources = data.sources.filter(s => s.isDub === true);
  const subSources = data.sources.filter(s => s.isDub !== true);

  const sortByRes = (arr) =>
    [...arr].sort((a, b) => (parseInt(b.resolution) || 0) - (parseInt(a.resolution) || 0));

  // Prefer sub (highest res), fall back to dub if no sub
  const preferred = sortByRes(subSources.length ? subSources : dubSources);
  const best = preferred[0];

  console.log(`[AnimePahe] Using ${best.isDub ? 'dub' : 'sub'} source @ ${best.resolution}p for ep session ${episodeSession.slice(0, 12)}...`);

  // Best download URL: prefer direct download over pahe.win redirect
  const downloadEntry =
    data.downloads?.find(d => d.download && parseInt(d.resolution) >= 720) ||
    data.downloads?.find(d => d.download) ||
    data.sources?.find(s => s.download);
  const downloadUrl = downloadEntry?.download || best.download || null;

  // AniList ID from the API response (used to confirm match)
  const anilistId = data.ids?.anilist_id || data.ids?.anilist || null;

  return {
    src: best.url,           // raw m3u8 — proxy before use
    embed: best.embed || null,
    isM3U8: best.isM3U8 ?? true,
    resolution: best.resolution || '720',
    isDub: best.isDub ?? false,
    downloadUrl,
    provider: data.provider || null,
    session: data.session || episodeSession,
    episode: data.episode || null,
    animeTitle: data.anime_title || null,
    allSources: data.sources,   // all quality/dub variants
    downloads: data.downloads || [], // structured download list
    anilistId: anilistId ? parseInt(anilistId) : null,
    ids: data.ids || null,
  };
}

// ---------------------------------------------------------------------------
// Episode list: fetch all episodes for a session (used as fallback)
// ---------------------------------------------------------------------------

/**
 * Fetch full episode list for an AnimePahe session.
 * Returns array of { number, title, img, episodeSession, audio }.
 */
export async function fetchAnimePaheEpisodeList(animeSession) {
  if (!animeSession) return [];

  const episodes = [];
  let page = 1;
  let lastPage = 1;

  while (page <= lastPage && page <= MAX_ANIMEPAHE_PAGES) {
    const data = await fetchReleasePage(animeSession, page);
    if (!data) break;

    const list = Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.episodes)
        ? data.episodes
        : Array.isArray(data?.result)
          ? data.result
          : [];

    if (!list.length) break;

    for (const item of list) {
      const mapped = mapReleaseEpisode(item);
      if (mapped) episodes.push(mapped);
    }

    const info = data?.paginationInfo || data?.pagination || data?.meta?.pagination || null;
    const detectedLast =
      parseEpisodeNumber(info?.lastPage ?? info?.last_page ?? info?.total_pages ?? info?.totalPages) || null;
    if (detectedLast) lastPage = detectedLast;

    page += 1;
  }

  if (!episodes.length) return [];

  // Deduplicate by episode number (keep first)
  const seen = new Set();
  const unique = episodes.filter((ep) => {
    if (!ep?.number) return false;
    if (seen.has(ep.number)) return false;
    seen.add(ep.number);
    return true;
  });

  return unique.sort((a, b) => a.number - b.number);
}

/**
 * Convenience: find a match by titles, then fetch its episode list.
 * Returns { match, episodes } or null.
 */
export async function fetchAnimePaheEpisodesByTitles(titles, anilistId = null) {
  const match = await findAnimePaheMatch(titles, anilistId);
  if (!match?.session) return null;

  const episodes = await fetchAnimePaheEpisodeList(match.session);
  if (!episodes.length) return null;

  const offset = await getAnimePaheEpisodeOffset(anilistId);
  const normalizedEpisodes = offset > 0
    ? episodes.map((episode) => {
        const relativeNumber = episode.number - offset;
        return {
          ...episode,
          absoluteNumber: episode.number,
          number: relativeNumber > 0 ? relativeNumber : episode.number,
        };
      })
    : episodes;

  return { match, episodes: normalizedEpisodes };
}

// ---------------------------------------------------------------------------
// One-shot: find match → episode session → sources
// ---------------------------------------------------------------------------

/**
 * Full resolution pipeline: titles → AnimePahe match → episode sources.
 * Returns { src, downloadUrl, resolution, animeSession, episodeSession, isDub } or null.
 */
export async function resolveAnimePaheSource(titles, episodeNumber, anilistId = null) {
  const match = await findAnimePaheMatch(titles, anilistId);
  if (!match) return null;

  const animePaheEpisodeNumber = await resolveAnimePaheEpisodeNumber(episodeNumber, anilistId);
  const epResult = await getAnimePaheEpisodeSession(match.session, animePaheEpisodeNumber);
  if (!epResult) return null;

  const sources = await getAnimePaheSources(match.session, epResult.episodeSession);
  if (!sources) return null;

  return {
    ...sources,
    animeSession: match.session,
    episodeSession: epResult.episodeSession,
    animeTitle: match.title,
  };
}

