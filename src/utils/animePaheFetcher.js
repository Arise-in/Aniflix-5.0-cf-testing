/**
 * AnimePahe (Anikai) fetcher utilities.
 *
 * API shape (from animepahe-api-xi.vercel.app):
 *
 *  Search:   GET /api/search?q=<title>
 *    → { data: [{ id, title, session, episodes, ... }] }
 *
 *  Episodes: GET /api/<session>/releases?sort=episode_asc&page=1
 *    → { data: [{ episode, session, ... }] }
 *
 *  Stream:   GET /api/play/<animeSession>?episodeId=<epSession>
 *    → { sources: [{ url, isM3U8, resolution, isDub, download }] }
 */

import { getAnikaiKeys } from './serverConfig';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalize(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleScore(query, candidate) {
  const q = normalize(query);
  const c = normalize(candidate);
  if (q === c) return 1000;
  if (c.startsWith(q) && Math.abs(c.length - q.length) <= 4) return 800;
  if (q.startsWith(c) && Math.abs(c.length - q.length) <= 4) return 800;
  // Must be at least 80% length match to score
  const ratio = Math.min(q.length, c.length) / Math.max(q.length, c.length);
  if (ratio < 0.8) return 0;
  if (c.includes(q) || q.includes(c)) return 500 + Math.round(ratio * 200);
  return 0;
}

async function fetchWithFallback(path, timeout = 8000) {
  const keys = getAnikaiKeys();
  for (const base of keys) {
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

// ---------------------------------------------------------------------------
// Search: find best-matching anime session by title
// ---------------------------------------------------------------------------

/**
 * Search AnimePahe for an anime by title array.
 * Returns { session, title, episodes } or null.
 */
export async function findAnimePaheMatch(titles) {
  const queries = titles.filter(Boolean);
  if (!queries.length) return null;

  for (const query of queries) {
    const q = query.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
    const data = await fetchWithFallback(`/api/search?q=${encodeURIComponent(q)}`);
    if (!data?.data?.length) continue;

    let best = null;
    let bestScore = 0;

    for (const item of data.data) {
      const score = Math.max(
        titleScore(query, item.title),
        ...queries.map(t => titleScore(t, item.title)),
      );
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    // Require a meaningful match
    if (best && bestScore >= 500) {
      console.log(`[AnimePahe] Match: "${best.title}" (score=${bestScore}) for query="${query}"`);
      return {
        session: best.session,
        title: best.title,
        episodes: best.episodes,
        animeId: best.id,
      };
    }
  }

  return null;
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

  // Episodes come paginated (30 per page), sorted desc by default.
  // We try page 1 first, then scan further if needed.
  let page = 1;
  let found = null;

  while (!found && page <= 20) {
    const data = await fetchWithFallback(
      `/api/${animeSession}/releases?sort=episode_asc&page=${page}`
    );
    if (!data?.data?.length) break;

    const ep = data.data.find(e => e.episode === episodeNumber || parseInt(e.episode) === episodeNumber);
    if (ep) {
      found = ep.session;
      break;
    }

    // If last page reached
    const info = data.paginationInfo;
    if (!info || page >= info.lastPage) break;
    page++;
  }

  return found ? { episodeSession: found } : null;
}

// ---------------------------------------------------------------------------
// Sources: resolve m3u8 stream URL + download link for an episode
// ---------------------------------------------------------------------------

/**
 * Get streaming sources for an episode.
 * Returns { src, downloadUrl, resolution, isDub, isM3U8 } or null.
 *
 * The m3u8 URL must be proxied on the client side.
 */
export async function getAnimePaheSources(animeSession, episodeSession) {
  if (!animeSession || !episodeSession) return null;

  const data = await fetchWithFallback(`/api/play/${animeSession}?episodeId=${episodeSession}`);
  if (!data?.sources?.length) return null;

  // Separate dub and sub sources, sort each group by resolution descending
  const dubSources = data.sources.filter(s => s.isDub === true);
  const subSources = data.sources.filter(s => s.isDub !== true);

  const sortByRes = (arr) => [...arr].sort((a, b) => (parseInt(b.resolution) || 0) - (parseInt(a.resolution) || 0));

  // Prefer dub if available, otherwise fall back to sub
  const preferred = sortByRes(dubSources.length ? dubSources : subSources);
  const best = preferred[0];

  console.log(`[AnimePahe] Using ${best.isDub ? 'dub' : 'sub'} source @ ${best.resolution}p`);

  return {
    src: best.url,
    isM3U8: best.isM3U8 ?? true,
    resolution: best.resolution || '720',
    isDub: best.isDub ?? false,
    downloadUrl: data.sources.find(s => s.download)?.download || null,
    embed: best.embed || null,
    allSources: data.sources,
  };
}

// ---------------------------------------------------------------------------
// One-shot: find match → episode session → sources
// ---------------------------------------------------------------------------

/**
 * Full resolution: titles → AnimePahe match → episode sources.
 * Returns { src, downloadUrl, resolution, animeSession, episodeSession } or null.
 */
export async function resolveAnimePaheSource(titles, episodeNumber) {
  const match = await findAnimePaheMatch(titles);
  if (!match) return null;

  const epResult = await getAnimePaheEpisodeSession(match.session, episodeNumber);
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
