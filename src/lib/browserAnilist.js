import { filterContentList } from "@/lib/contentFilter";
import {
  advancedsearch,
  animeinfo,
  homePageCombinedQuery,
  schedule as scheduleQuery,
  topUpcoming,
} from "@/lib/anilistqueries";
import { sanitizeAnilistMedia } from "@/lib/contentFilter";

const getAnilistUrl = () => {
  if (typeof window !== "undefined") {
    const host = window.location.host || "";
    if (host.includes("arise.aniflix.uno") || host.includes("localhost") || host.includes("127.0.0.1")) {
      return "https://graphql.anilist.co";
    }
  }
  return "/api/anilist/proxy";
};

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

  const executeFetch = async (targetUrl) => {
    const isGet = targetUrl.startsWith("http") && targetUrl.includes("arise.aniflix.uno");
    const fetchUrl = isGet
      ? `${targetUrl}?query=${encodeURIComponent(query)}&variables=${encodeURIComponent(JSON.stringify(variables || {}))}`
      : targetUrl;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BROWSER_ANILIST_TIMEOUT_MS);

    try {
      const response = await fetch(fetchUrl, {
        method: isGet ? "GET" : "POST",
        headers: {
          Accept: "application/json",
          ...(!isGet && { "Content-Type": "application/json" }),
        },
        ...(!isGet && { body: JSON.stringify({ query, variables }) }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      return response;
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  };

  const requestPromise = (async () => {
    const primaryUrl = getAnilistUrl();
    let response = null;
    let success = false;
    let data = null;

    // Try primary URL
    try {
      response = await executeFetch(primaryUrl);
      if (response.ok) {
        data = await response.json();
        if (!data?.errors || data.errors.length === 0) {
          success = true;
        }
      }
    } catch (err) {
      console.warn("[AniList client] Primary fetch failed:", err.message);
    }

    // Fallback 1: If primary was direct API and failed, try local proxy
    if (!success && primaryUrl === "https://graphql.anilist.co") {
      try {
        console.log("[AniList client] Falling back to local proxy");
        response = await executeFetch("/api/anilist/proxy");
        if (response.ok) {
          data = await response.json();
          if (!data?.errors || data.errors.length === 0) {
            success = true;
          }
        }
      } catch (err) {
        console.warn("[AniList client] Local proxy fallback failed:", err.message);
      }
    }

    // Fallback 2: If still failed and we are not on arise.aniflix.uno, try centralized proxy
    if (!success) {
      const host = typeof window !== "undefined" ? window.location.host || "" : "";
      if (!host.includes("arise.aniflix.uno")) {
        try {
          console.log("[AniList client] Falling back to centralized arise.aniflix.uno proxy");
          response = await executeFetch("https://arise.aniflix.uno/api/anilist/proxy");
          if (response.ok) {
            data = await response.json();
            if (!data?.errors || data.errors.length === 0) {
              success = true;
            }
          }
        } catch (err) {
          console.warn("[AniList client] Centralized proxy fallback failed:", err.message);
        }
      }
    }

    if (success && data?.data) {
      writeBrowserAniListCache(cacheKey, data.data, cacheTtlMs);
      return data.data;
    }
    return null;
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
  const { season, seasonYear } = getCurrentSeasonInfo();
  const data = await requestBrowserAniList(homePageCombinedQuery, {
    season,
    seasonYear,
    todayFuzzy: getTodayFuzzy(),
  });

  if (!data) return null;

  return {
    heroSorted: filterContentList(data?.trending?.media || [], hideAdultContent).map(normalizeHomeMedia),
    popularSorted: filterContentList(data?.popular?.media || [], hideAdultContent).map(normalizeHomeMedia),
    upcomingSorted: filterContentList(data?.upcoming?.media || [], hideAdultContent).map(normalizeHomeMedia),
    top100Sorted: filterContentList(data?.top100?.media || [], hideAdultContent).map(normalizeHomeMedia),
    seasonalSorted: filterContentList(data?.seasonal?.media || [], hideAdultContent).map(normalizeHomeMedia),
    moviesdata: filterContentList(data?.movies?.media || [], hideAdultContent).map(normalizeHomeMedia),
  };
}
