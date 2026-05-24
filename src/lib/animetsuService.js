/**
 * Centralized service module for Animetsu API integration.
 * Includes a fallback utility that routes to legacy architecture if Animetsu fails.
 */

const ANIMETSU_BASE_URL = "https://animetsu-api.pages.dev";

/**
 * Universal wrapper for Animetsu API calls that enforces a strict 4-second timeout
 * and silently falls back to legacy architecture on failure.
 *
 * @param {Function} animetsuFetcher - Function that takes an AbortSignal and returns the Animetsu API promise.
 * @param {Function} legacyFetcher - Fallback function to call if Animetsu fails or times out.
 * @returns {Promise<{source: string, data: any}>}
 */
export async function fetchWithAnimetsuFallback(animetsuFetcher, legacyFetcher) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    let result;
    try {
      result = await animetsuFetcher(controller.signal);
    } finally {
      clearTimeout(timeout);
    }

    if (!result || result.success === false || !result.data) {
      throw new Error("Empty or unsuccessful response from Animetsu API");
    }

    // Attempt to extract anilist_id into anilistId bridge if not already present
    // Applies to single anime object
    if (result.data && typeof result.data === 'object' && result.data.anilist_id) {
        result.data.anilistId = result.data.anilist_id || result.data.id;
    }

    // Applies to search results / lists
    if (result.data && result.data.results && Array.isArray(result.data.results)) {
        result.data.results = result.data.results.map(item => ({
            ...item,
            anilistId: item.anilist_id || item.id
        }));
    }

    return { source: "animetsu", data: result.data };
  } catch (err) {
    console.warn("[Animetsu] Primary failed, falling back to legacy:", err.message);
    const legacyData = await legacyFetcher();
    return { source: "legacy", data: legacyData };
  }
}

/**
 * Helper to make the actual fetch call to Animetsu API
 */
async function animetsuFetch(endpoint, signal) {
  const res = await fetch(`${ANIMETSU_BASE_URL}${endpoint}`, {
    signal,
    headers: { 'Accept': 'application/json' }
  });
  if (!res.ok) throw new Error(`Animetsu API error: ${res.status}`);
  return await res.json();
}

// ---------------------------------------------------------------------------
// ENDPOINTS
// ---------------------------------------------------------------------------

export const animetsuService = {
  getHome: (signal) => animetsuFetch('/api/home', signal),
  getTrending: (page = 1, signal) => animetsuFetch(`/api/trending?page=${page}`, signal),
  getPopular: (page = 1, signal) => animetsuFetch(`/api/popular?page=${page}`, signal),
  getRecent: (page = 1, signal) => animetsuFetch(`/api/recent?page=${page}`, signal),
  getTopRated: (page = 1, signal) => animetsuFetch(`/api/top-rated?page=${page}`, signal),
  getUpcoming: (page = 1, signal) => animetsuFetch(`/api/upcoming?page=${page}`, signal),
  getSchedule: (date, signal) => {
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    return animetsuFetch(`/api/schedule${query}`, signal);
  },
  getSeason: (signal) => animetsuFetch('/api/season', signal),
  getRandom: (signal) => animetsuFetch('/api/random', signal),
  search: (query, signal) => animetsuFetch(`/api/search?q=${encodeURIComponent(query)}`, signal),

  getAnimeInfo: (id, signal) => animetsuFetch(`/api/anime/${encodeURIComponent(id)}`, signal),
  getEpisodes: (id, signal) => animetsuFetch(`/api/anime/${encodeURIComponent(id)}/episodes`, signal),
  getServers: (id, ep, signal) => animetsuFetch(`/api/anime/${encodeURIComponent(id)}/servers/${encodeURIComponent(ep)}`, signal),

  getWatch: (id, ep, server = 'pahe', sourceType = 'sub', signal) => {
    const params = new URLSearchParams({
      id: String(id),
      ep: String(ep),
      server: String(server),
      source_type: String(sourceType)
    });
    return animetsuFetch(`/api/watch?${params.toString()}`, signal);
  }
};
