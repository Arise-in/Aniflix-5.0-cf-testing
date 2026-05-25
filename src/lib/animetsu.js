/**
 * animetsu.js
 *
 * Centralized isomorphic helper utility for connecting to the Animetsu API.
 * Maps Animetsu API structures directly to internal Anilist/Home structures.
 */

const ANIMETSU_DEFAULT_BASE_URL = "https://animetsu-api.pages.dev";

function getBaseUrl() {
  if (typeof window !== "undefined") {
    // Client-side: Route through our Next.js API proxy router!
    return "/api/animetsu";
  }
  // Server-side: Use absolute API address to avoid unnecessary dynamic routing hops
  if (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_ANIMETSU_API_URL) {
    return process.env.NEXT_PUBLIC_ANIMETSU_API_URL;
  }
  return "https://api.aniflix.uno";
}

/**
 * Maps a single Animetsu anime item to the standard internal Anilist format
 */
export function mapAnimetsuToAnilistFormat(item) {
  if (!item) return null;

  const anilistId = item.anilist_id ? Number(item.anilist_id) : (item.id ? Number(item.id) || item.id : null);
  const coverLarge = item.cover_image?.large || item.cover_image?.medium || item.poster || item.banner || "/default-banner.svg";
  const coverExtraLarge = item.cover_image?.large || item.cover_image?.medium || item.poster || item.banner || coverLarge;
  
  const episodesCount = item.total_eps || (item.episodes && typeof item.episodes === 'object' ? item.episodes.sub || item.episodes.dub : null) || item.episodes || null;

  return {
    id: anilistId,
    anilistId: anilistId,
    title: {
      romaji: item.title?.romaji || item.name?.romaji || "",
      english: item.title?.english || item.name?.english || item.title?.romaji || item.name?.romaji || "",
      native: item.title?.native || item.name?.native || "",
      userPreferred: item.title?.english || item.name?.english || item.title?.romaji || item.name?.romaji || item.title?.native || item.name?.native || "",
    },
    coverImage: {
      extraLarge: coverExtraLarge,
      large: coverLarge,
      medium: item.cover_image?.medium || coverLarge,
      color: item.color || null,
    },
    bannerImage: item.banner || coverExtraLarge,
    description: item.description || "",
    genres: Array.isArray(item.genres) ? item.genres : [],
    status: item.status || null,
    format: item.format || null,
    averageScore: item.average_score || null,
    episodes: episodesCount,
    studios: {
      nodes: Array.isArray(item.studios) ? item.studios.map(s => ({ name: s.name })) : []
    },
    nextAiringEpisode: item.next_airing_ep ? {
      airingAt: item.next_airing_ep.airing_at,
      episode: item.next_airing_ep.ep_num
    } : null,
    trailer: item.trailer ? {
      id: item.trailer,
      site: "youtube"
    } : null,
    _animetsuData: true
  };
}

/**
 * Maps schedule items to internal estimatedSchedule format
 */
export function mapAnimetsuSchedule(animetsuSchedule) {
  return (animetsuSchedule || []).map((s) => {
    const anilistId = s.anilist_id ? Number(s.anilist_id) : s.id;
    const airingAtSeconds = s.airing_at ? Math.floor(s.airing_at / 1000) : 0;
    return {
      id: String(anilistId),
      anilistId: anilistId,
      name: s.title?.english || s.title?.romaji || s.title?.native || "Unknown",
      poster: s.cover_image?.large || s.cover_image?.medium || "/default-banner.svg",
      time: s.airing_at ? new Date(s.airing_at).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }) : "00:00",
      episode: s.airing_ep || 1,
      airingAt: airingAtSeconds,
    };
  });
}

/**
 * Maps Animetsu recent episodes to the recently updated format
 */
export function mapAnimetsuRecentEpisode(item) {
  if (!item) return null;

  const anilistId = item.anilist_id ? Number(item.anilist_id) : item.id;
  const coverLarge = item.cover_image?.large || item.cover_image?.medium || "/default-banner.svg";

  return {
    id: String(anilistId),
    anilistId: anilistId,
    title: {
      romaji: item.title?.romaji || "",
      english: item.title?.english || item.title?.romaji || "",
    },
    name: item.title?.english || item.title?.romaji || "",
    currentEpisode: item.ep_num || 0,
    episodes: { sub: item.ep_num || 0, dub: 0 },
    coverImage: coverLarge,
    poster: coverLarge,
    bannerImage: item.banner || coverLarge,
    createdAt: item.aired_at ? new Date(item.aired_at).toISOString() : null,
    source: "animetsu",
  };
}

/**
 * Fetches data from a specific Animetsu endpoint
 */
async function fetchAnimetsu(endpoint, init = {}) {
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${endpoint}`;

  // Limit server-side fetches to 2.5 seconds to avoid 524 gateway timeouts on SSR pages
  const isServer = typeof window === "undefined";
  const timeoutMs = isServer ? 2500 : 15000;

  let signal;
  let timer;
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    signal = AbortSignal.timeout(timeoutMs);
  } else {
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), timeoutMs);
    signal = controller.signal;
  }

  try {
    const response = await fetch(url, {
      next: { revalidate: 300 }, // Cache 5 minutes
      signal,
      headers: {
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        ...(init.headers || {})
      },
      ...init
    });

    if (timer) clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`Animetsu API returned ${response.status} for ${endpoint}`);
    }

    return response.json();
  } catch (err) {
    if (timer) clearTimeout(timer);
    throw err;
  }
}

/**
 * Retrieves mapped home feed
 */
export async function getAnimetsuHomeFeed() {
  try {
    const payload = await fetchAnimetsu("/api/home");
    const d = payload?.data || {};

    return {
      trending: (d.trending || []).map(mapAnimetsuToAnilistFormat).filter(Boolean),
      popular: (d.popular || []).map(mapAnimetsuToAnilistFormat).filter(Boolean),
      seasonal: (d.seasonal || []).map(mapAnimetsuToAnilistFormat).filter(Boolean),
      top100: (d.top || []).map(mapAnimetsuToAnilistFormat).filter(Boolean),
      upcoming: (d.upcoming || []).map(mapAnimetsuToAnilistFormat).filter(Boolean),
    };
  } catch (error) {
    console.error("[Animetsu Client] Failed to fetch getAnimetsuHomeFeed:", error);
    return { trending: [], popular: [], seasonal: [], top100: [], upcoming: [] };
  }
}

/**
 * Retrieves mapped recent episodes
 */
export async function getAnimetsuRecentEpisodes(page = 1) {
  try {
    const payload = await fetchAnimetsu(`/api/recent?page=${page}`);
    const results = payload?.data?.results || [];
    return results.map(mapAnimetsuRecentEpisode).filter(Boolean);
  } catch (error) {
    console.error(`[Animetsu Client] Failed to fetch getAnimetsuRecentEpisodes for page ${page}:`, error);
    return [];
  }
}

/**
 * Retrieves mapped airing schedule
 */
export async function getAnimetsuSchedule(date) {
  try {
    const endpoint = date ? `/api/schedule?date=${date}` : "/api/schedule";
    const payload = await fetchAnimetsu(endpoint);
    const d = payload?.data || [];
    const dataArray = Array.isArray(d) ? d : Object.values(d);
    return mapAnimetsuSchedule(dataArray);
  } catch (error) {
    console.error("[Animetsu Client] Failed to fetch getAnimetsuSchedule:", error);
    return [];
  }
}

/**
 * Retrieves mapped anime details by ID
 */
export async function getAnimetsuAnimeDetails(id) {
  try {
    const payload = await fetchAnimetsu(`/api/anime/${id}`);
    const d = payload?.data || payload;
    return mapAnimetsuToAnilistFormat(d);
  } catch (error) {
    console.error(`[Animetsu Client] Failed to fetch getAnimetsuAnimeDetails for id ${id}:`, error);
    return null;
  }
}

/**
 * Generic helper for paginated lists from Animetsu endpoints
 */
async function getPaginatedList(endpoint, page = 1) {
  try {
    const payload = await fetchAnimetsu(`${endpoint}?page=${page}`);
    const data = payload?.data || payload || {};
    const results = data.results || (Array.isArray(data) ? data : data.animes || []);
    return {
      results: results.map(mapAnimetsuToAnilistFormat).filter(Boolean),
      pageInfo: {
        currentPage: data.current_page || page,
        hasNextPage: data.current_page < data.last_page,
        lastPage: data.last_page || 1,
      }
    };
  } catch (error) {
    console.error(`[Animetsu Client] Failed to fetch paginated list for ${endpoint}:`, error);
    return { results: [], pageInfo: { currentPage: page, hasNextPage: false, lastPage: 1 } };
  }
}

/**
 * Retrieves paginated popular anime list
 */
export async function getAnimetsuPopular(page = 1) {
  return getPaginatedList("/api/popular", page);
}

/**
 * Retrieves paginated trending anime list
 */
export async function getAnimetsuTrending(page = 1) {
  return getPaginatedList("/api/trending", page);
}

/**
 * Retrieves paginated top-rated anime list
 */
export async function getAnimetsuTopRated(page = 1) {
  return getPaginatedList("/api/top-rated", page);
}

/**
 * Retrieves paginated upcoming anime list
 */
export async function getAnimetsuUpcoming(page = 1) {
  return getPaginatedList("/api/upcoming", page);
}

/**
 * Retrieves a random anime suggestion
 */
export async function getAnimetsuRandom() {
  try {
    const payload = await fetchAnimetsu("/api/random");
    const d = payload?.data || payload;
    return mapAnimetsuToAnilistFormat(d);
  } catch (error) {
    console.error("[Animetsu Client] Failed to fetch getAnimetsuRandom:", error);
    return null;
  }
}

/**
 * Retrieves seasonal anime list
 */
export async function getAnimetsuSeason(season, year) {
  try {
    let endpoint = "/api/season";
    if (season && year) {
      endpoint = `/api/season?season=${season}&year=${year}`;
    }
    const payload = await fetchAnimetsu(endpoint);
    const d = payload?.data || payload || [];
    const results = Array.isArray(d) ? d : d.results || d.animes || [];
    return results.map(mapAnimetsuToAnilistFormat).filter(Boolean);
  } catch (error) {
    console.error("[Animetsu Client] Failed to fetch getAnimetsuSeason:", error);
    return [];
  }
}

/**
 * Search for anime by query q
 */
export async function getAnimetsuSearch(q) {
  try {
    const payload = await fetchAnimetsu(`/api/search?q=${encodeURIComponent(q)}`);
    const d = payload?.data || payload || {};
    const results = d.animes || d.results || (Array.isArray(d) ? d : []);
    return results.map(mapAnimetsuToAnilistFormat).filter(Boolean);
  } catch (error) {
    console.error(`[Animetsu Client] Failed to fetch getAnimetsuSearch for query ${q}:`, error);
    return [];
  }
}
