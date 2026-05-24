import { filterContentList } from "@/lib/contentFilter";
import {
  advancedsearch,
  animeinfo,
  homePageCombinedQuery,
  schedule as scheduleQuery,
  topUpcoming,
} from "@/lib/anilistqueries";
import { sanitizeAnilistMedia } from "@/lib/contentFilter";

const ANILIST_URL = "https://graphql.anilist.co";
const BROWSER_ANILIST_TIMEOUT_MS = 8000;
const BROWSER_ANILIST_CACHE_TTL_MS = 30 * 1000;
const BROWSER_ANILIST_MAX_CACHE_ENTRIES = 80;
const browserAniListInFlight = new Map();
const browserAniListCache = new Map();

const RECENTLY_ADDED_QUERY = `
  query($page: Int = 1, $perPage: Int = 50) {
    Page(page: $page, perPage: $perPage) {
      media(sort: UPDATED_TIME_DESC, type: ANIME) {
        id
        title {
          romaji
          english
          userPreferred
        }
        coverImage {
          large
          extraLarge
          color
        }
        bannerImage
        description
        episodes
        status
        format
        genres
        isAdult
        averageScore
        popularity
        seasonYear
        startDate {
          year
          month
          day
        }
        trailer {
          id
          site
        }
      }
      pageInfo {
        total
        perPage
        currentPage
        lastPage
        hasNextPage
      }
    }
  }
`;

function isBrowser() {
  return typeof window !== "undefined";
}

function createBrowserAniListCacheKey(query, variables) {
  try {
    return `${query}::${JSON.stringify(variables || {})}`;
  } catch {
    return null;
  }
}

function readBrowserAniListCache(cacheKey) {
  if (!cacheKey) return null;

  const cached = browserAniListCache.get(cacheKey);
  if (!cached) return null;

  if (cached.expiresAt <= Date.now()) {
    browserAniListCache.delete(cacheKey);
    return null;
  }

  return cached.value;
}

function writeBrowserAniListCache(cacheKey, value, cacheTtlMs) {
  if (!cacheKey || value == null || cacheTtlMs <= 0) return;

  browserAniListCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + cacheTtlMs,
  });

  if (browserAniListCache.size <= BROWSER_ANILIST_MAX_CACHE_ENTRIES) return;

  for (const [key, entry] of browserAniListCache.entries()) {
    if (entry.expiresAt <= Date.now()) {
      browserAniListCache.delete(key);
    }
  }

  while (browserAniListCache.size > BROWSER_ANILIST_MAX_CACHE_ENTRIES) {
    const oldestKey = browserAniListCache.keys().next().value;
    if (!oldestKey) break;
    browserAniListCache.delete(oldestKey);
  }
}

function getTodayFuzzy(now = new Date()) {
  return Number(
    `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(
      now.getUTCDate(),
    ).padStart(2, "0")}`,
  );
}

function getCurrentSeasonInfo(now = new Date()) {
  const month = now.getUTCMonth();
  const season =
    month >= 2 && month <= 4
      ? "SPRING"
      : month >= 5 && month <= 7
        ? "SUMMER"
        : month >= 8 && month <= 10
          ? "FALL"
          : "WINTER";

  return {
    season,
    seasonYear: now.getUTCFullYear(),
  };
}

function normalizeHomeMedia(item) {
  if (!item || typeof item !== "object") return item;

  const coverLarge =
    item?.coverImage?.large ||
    item?.coverImage?.extraLarge ||
    item?.bannerImage ||
    "/default-banner.svg";
  const coverExtraLarge =
    item?.coverImage?.extraLarge ||
    item?.coverImage?.large ||
    item?.bannerImage ||
    coverLarge;

  return {
    ...item,
    title: item?.title || {},
    description: item?.description || "",
    genres: Array.isArray(item?.genres) ? item.genres : [],
    studios: item?.studios || { nodes: [] },
    coverImage: {
      ...(item?.coverImage || {}),
      large: coverLarge,
      extraLarge: coverExtraLarge,
      medium: item?.coverImage?.medium || coverLarge,
      color: item?.coverImage?.color || null,
    },
    bannerImage: item?.bannerImage || coverExtraLarge || coverLarge,
  };
}

function parseCalendarDate(dateString) {
  if (!dateString || typeof dateString !== "string") return null;
  const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function formatOffsetTime(airingAt, timezoneOffsetMinutes = 0) {
  const offsetMinutes = Number.isFinite(Number(timezoneOffsetMinutes))
    ? Number(timezoneOffsetMinutes)
    : 0;
  const localDate = new Date((Number(airingAt) - offsetMinutes * 60) * 1000);
  const hours = String(localDate.getUTCHours()).padStart(2, "0");
  const minutes = String(localDate.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function buildAdvancedSearchVariables({
  searchvalue,
  selectedYear,
  seasonvalue,
  formatvalue,
  genrevalue,
  sortbyvalue,
  currentPage,
}) {
  const types = {};

  for (const item of genrevalue || []) {
    const type = item?.type;
    const value = item?.value;
    if (!type || !value) continue;
    if (!types[type]) {
      types[type] = [];
    }
    types[type].push(value);
  }

  return {
    ...(searchvalue
      ? {
          search: searchvalue,
          ...(!sortbyvalue ? { sort: "SEARCH_MATCH" } : {}),
        }
      : {}),
    type: "ANIME",
    ...(selectedYear ? { seasonYear: selectedYear } : {}),
    ...(seasonvalue ? { season: seasonvalue } : {}),
    ...(formatvalue ? { format: formatvalue } : {}),
    ...(sortbyvalue ? { sort: sortbyvalue } : {}),
    ...(currentPage ? { page: currentPage } : {}),
    ...types,
  };
}

export function isFallbackAniListCollection(items = []) {
  if (!Array.isArray(items) || items.length === 0) return false;

  return items.some(
    (item) =>
      Boolean(item?._fallback) ||
      item?._fallbackSource === "aniflix" ||
      Boolean(item?._aniflixData) ||
      (typeof item?.id === "string" && /^a\d+$/i.test(item.id)),
  );
}

export async function requestBrowserAniList(query, variables = {}, options = {}) {
  if (!isBrowser()) return null;

  const cacheTtlMs = Number.isFinite(Number(options?.cacheTtlMs))
    ? Number(options.cacheTtlMs)
    : BROWSER_ANILIST_CACHE_TTL_MS;
  const cacheKey = createBrowserAniListCacheKey(query, variables);
  const cached = readBrowserAniListCache(cacheKey);

  if (cached) {
    return cached;
  }

  if (cacheKey && browserAniListInFlight.has(cacheKey)) {
    return browserAniListInFlight.get(cacheKey);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BROWSER_ANILIST_TIMEOUT_MS);

  const requestPromise = (async () => {
    try {
      const response = await fetch(ANILIST_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });

      if (!response.ok) {
        return null;
      }

      const json = await response.json();
      if (Array.isArray(json?.errors) && json.errors.length > 0) {
        return null;
      }

      const nextData = json?.data || null;
      if (nextData) {
        writeBrowserAniListCache(cacheKey, nextData, cacheTtlMs);
      }
      return nextData;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (cacheKey) {
        browserAniListInFlight.delete(cacheKey);
      }
    }
  })();

  if (cacheKey) {
    browserAniListInFlight.set(cacheKey, requestPromise);
  }

  return requestPromise;
}

export async function fetchDirectSearchPage({
  searchvalue = "",
  selectedYear = null,
  seasonvalue = null,
  formatvalue = null,
  genrevalue = [],
  sortbyvalue = null,
  currentPage = 1,
  hideAdultContent = false,
} = {}) {
  const data = await requestBrowserAniList(
    advancedsearch,
    buildAdvancedSearchVariables({
      searchvalue,
      selectedYear,
      seasonvalue,
      formatvalue,
      genrevalue,
      sortbyvalue,
      currentPage,
    }),
  );
  const page = data?.Page;
  if (!page) return null;

  return {
    ...page,
    media: filterContentList(page.media || [], hideAdultContent),
  };
}

export async function searchDirectAniListByTitle(title, hideAdultContent = false) {
  const page = await fetchDirectSearchPage({
    searchvalue: title,
    currentPage: 1,
    hideAdultContent,
  });

  return page?.media?.[0] || null;
}

export async function fetchDirectAnimeInfoById(animeId, hideAdultContent = false) {
  const numericId = Number(animeId);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;

  const data = await requestBrowserAniList(animeinfo, { id: numericId });
  const media = data?.Media || null;
  return sanitizeAnilistMedia(media, hideAdultContent);
}

export async function fetchDirectSchedule({
  date,
  timezoneOffsetMinutes = 0,
  hideAdultContent = false,
} = {}) {
  const parts = parseCalendarDate(date);
  if (!parts) return [];

  const offsetMinutes = Number.isFinite(Number(timezoneOffsetMinutes))
    ? Number(timezoneOffsetMinutes)
    : 0;
  const startMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0) +
    offsetMinutes * 60 * 1000;
  const from = Math.floor(startMs / 1000);
  const to = from + 86400;

  const data = await requestBrowserAniList(scheduleQuery, {
    page: 1,
    perPage: 50,
    from,
    to,
  });
  const schedules = filterContentList(data?.Page?.airingSchedules || [], hideAdultContent);

  return schedules.map((item) => ({
    id: String(item.media?.id || ""),
    anilistId: item.media?.id || null,
    name:
      item.media?.title?.english ||
      item.media?.title?.romaji ||
      item.media?.title?.userPreferred ||
      "Unknown",
    poster:
      item.media?.coverImage?.large ||
      item.media?.coverImage?.extraLarge ||
      item.media?.bannerImage ||
      "/default-banner.svg",
    time: formatOffsetTime(item.airingAt, offsetMinutes),
    episode: item.episode,
    airingAt: item.airingAt,
  }));
}

export async function fetchDirectUpcomingPage({
  page = 1,
  perPage = 50,
  hideAdultContent = false,
} = {}) {
  const data = await requestBrowserAniList(topUpcoming, {
    page,
    perPage,
    today: getTodayFuzzy(),
  });
  const pageData = data?.Page;
  if (!pageData) return null;

  return {
    media: filterContentList(pageData.media || [], hideAdultContent).map(normalizeHomeMedia),
    pageInfo: pageData.pageInfo || null,
  };
}

export async function fetchDirectRecentlyAddedPage({
  page = 1,
  perPage = 50,
  hideAdultContent = false,
} = {}) {
  const data = await requestBrowserAniList(RECENTLY_ADDED_QUERY, {
    page,
    perPage,
  });
  const pageData = data?.Page;
  if (!pageData) return null;

  return {
    media: filterContentList(pageData.media || [], hideAdultContent),
    pageInfo: pageData.pageInfo || null,
  };
}

export async function fetchDirectHomeSections({ hideAdultContent = false } = {}) {
  try {
    const baseUrl = (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_ANIMETSU_API_URL) 
      ? process.env.NEXT_PUBLIC_ANIMETSU_API_URL 
      : "https://animetsu-api.pages.dev";
      
    const response = await fetch(`${baseUrl}/api/home`, {
      headers: {
        "Accept": "application/json",
      }
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const d = payload?.data || {};

    const mapItem = (item) => {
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
    };

    return {
      heroSorted: filterContentList((d.trending || []).map(mapItem).filter(Boolean), hideAdultContent),
      popularSorted: filterContentList((d.popular || []).map(mapItem).filter(Boolean), hideAdultContent),
      upcomingSorted: filterContentList((d.upcoming || []).map(mapItem).filter(Boolean), hideAdultContent),
      top100Sorted: filterContentList((d.top || []).map(mapItem).filter(Boolean), hideAdultContent),
      seasonalSorted: filterContentList((d.seasonal || []).map(mapItem).filter(Boolean), hideAdultContent),
      moviesdata: [],
    };
  } catch (error) {
    console.error("[browserAnilist] fetchDirectHomeSections error:", error);
    return null;
  }
}
