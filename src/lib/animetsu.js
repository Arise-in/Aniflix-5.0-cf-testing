/**
 * animetsu.js
 *
 * Centralized isomorphic helper utility for connecting to the Animetsu API.
 * Maps Animetsu API structures directly to internal Anilist/Home structures.
 */

const ANIMETSU_DEFAULT_BASE_URL = "https://animetsu-api.pages.dev";

function getBaseUrl() {
  if (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_ANIMETSU_API_URL) {
    return process.env.NEXT_PUBLIC_ANIMETSU_API_URL;
  }
  return ANIMETSU_DEFAULT_BASE_URL;
}

/**
 * Maps a single Animetsu anime item to the standard internal Anilist format
 */
export function mapAnimetsuToAnilistFormat(item) {
  if (!item) return null;

  const anilistId = item.anilist_id ? Number(item.anilist_id) : item.id;
  const coverLarge = item.cover_image?.large || item.cover_image?.medium || item.banner || "/default-banner.svg";
  const coverExtraLarge = item.cover_image?.large || item.cover_image?.medium || item.banner || coverLarge;

  return {
    id: anilistId,
    anilistId: anilistId,
    title: {
      romaji: item.title?.romaji || "",
      english: item.title?.english || item.title?.romaji || "",
      native: item.title?.native || "",
      userPreferred: item.title?.english || item.title?.romaji || item.title?.native || "",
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
    episodes: item.total_eps || null,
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
export async function getAnimetsuSchedule() {
  try {
    const payload = await fetchAnimetsu("/api/schedule");
    const d = payload?.data || [];
    return mapAnimetsuSchedule(d);
  } catch (error) {
    console.error("[Animetsu Client] Failed to fetch getAnimetsuSchedule:", error);
    return [];
  }
}
