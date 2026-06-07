import { filterContentList, sanitizeAnilistMedia } from "./contentFilter";
import { getAniflixData } from "@/utils/aniflixFetcher";

const DEFAULT_GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Mystery",
  "Horror",
  "Sci-Fi",
  "Romance",
  "Slice of Life",
];

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeFormat(value) {
  const upper = String(value || "").trim().toUpperCase();
  if (!upper || upper === "N/A") return null;
  if (upper === "TV SERIES") return "TV";
  if (upper === "TV SPECIAL") return "SPECIAL";
  return upper;
}

function normalizeStatus(value, airing = false) {
  if (airing) return "RELEASING";

  const lower = normalizeText(value);
  if (lower === "current") return "RELEASING";
  if (lower === "finished") return "FINISHED";
  if (lower === "tba") return "NOT_YET_RELEASED";
  return null;
}

function toAverageScore(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.max(1, Math.min(100, Math.round(numeric * 10)));
}

function toEpisodeCount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.round(numeric);
}

function getPrimaryPoster(item) {
  return item?.poster?.[0] || item?.banner?.[0] || "/default-banner.svg";
}

function getPrimaryBanner(item) {
  return item?.banner?.[0] || item?.poster?.[0] || null;
}

function toAniListId(item) {
  if (item?.anilist_id && /^\d+$/.test(String(item.anilist_id))) {
    return Number(item.anilist_id);
  }
  return `a${item?.aid}`;
}

function compareByTitle(a, b) {
  const aTitle = String(a?.title?.userPreferred || a?.title?.english || a?.title?.romaji || "");
  const bTitle = String(b?.title?.userPreferred || b?.title?.english || b?.title?.romaji || "");
  return aTitle.localeCompare(bTitle);
}

function sortByScore(items) {
  return [...items].sort((a, b) => {
    const scoreDiff = (Number(b?.averageScore) || 0) - (Number(a?.averageScore) || 0);
    if (scoreDiff !== 0) return scoreDiff;

    const popularityDiff = (Number(b?.popularity) || 0) - (Number(a?.popularity) || 0);
    if (popularityDiff !== 0) return popularityDiff;

    return compareByTitle(a, b);
  });
}

function takeUnique(items, limit) {
  const seen = new Set();
  const result = [];

  for (const item of items || []) {
    const key = String(item?.id || "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
    if (result.length >= limit) break;
  }

  return result;
}

function matchesFormat(item, formatvalue) {
  if (!formatvalue) return true;
  return normalizeFormat(item?.type) === String(formatvalue).trim().toUpperCase();
}

function matchesGenreFilters(item, genrevalue = []) {
  if (!Array.isArray(genrevalue) || genrevalue.length === 0) return true;

  const genres = new Set((item?.genre || []).map((entry) => normalizeText(entry)));
  const synopsis = normalizeText(item?.synopsis);

  return genrevalue.every((entry) => {
    const value = normalizeText(entry?.value || entry?.name);
    if (!value) return true;
    if (entry?.type === "genres") {
      return genres.has(value);
    }
    return genres.has(value) || synopsis.includes(value);
  });
}

function buildSearchScore(item, query) {
  if (!query) {
    return (item?.airing ? 100 : 0) + (Number(item?.imdb_rating) || 0);
  }

  const q = normalizeText(query);
  const name = normalizeText(item?.name);
  const jname = normalizeText(item?.jname);
  const genres = (item?.genre || []).map((entry) => normalizeText(entry));

  let score = 0;
  if (name === q || jname === q) score += 400;
  if (name.startsWith(q) || jname.startsWith(q)) score += 220;
  if (name.includes(q) || jname.includes(q)) score += 140;

  const terms = q.split(/\s+/).filter(Boolean);
  for (const term of terms) {
    if (name.includes(term) || jname.includes(term)) score += 35;
    if (genres.some((genre) => genre.includes(term))) score += 10;
  }

  if (item?.airing) score += 25;
  score += Number(item?.imdb_rating) || 0;
  return score;
}

export function mapAniflixEntryToAniListMedia(item, options = {}) {
  if (!item || typeof item !== "object") return null;
  const includeRawAniflixData = options?.includeRawAniflixData !== false;

  const cover = getPrimaryPoster(item);
  const banner = getPrimaryBanner(item) || cover;
  const title = item?.name || item?.jname || `Anime ${item?.aid || ""}`.trim();
  const studioName = String(item?.studio || "").trim();
  const averageScore = toAverageScore(item?.imdb_rating);
  const episodes = toEpisodeCount(item?.total_episodes);

  const media = {
    id: toAniListId(item),
    aid: item?.aid || null,
    anilist_id: item?.anilist_id || null,
    idMal: null,
    title: {
      romaji: item?.name || item?.jname || title,
      english: item?.name || item?.jname || title,
      native: item?.jname || item?.name || title,
      userPreferred: item?.name || item?.jname || title,
    },
    coverImage: {
      large: cover,
      extraLarge: cover,
      medium: cover,
      color: null,
    },
    image: cover,
    description: item?.synopsis || "",
    bannerImage: banner,
    episodes,
    status: normalizeStatus(item?.status, item?.airing),
    duration: null,
    genres: Array.isArray(item?.genre) ? item.genre : [],
    isAdult: false,
    source: null,
    season: null,
    format: normalizeFormat(item?.type),
    averageScore,
    popularity: averageScore ? averageScore * 100 : 0,
    seasonYear: null,
    startDate: {
      year: null,
      month: null,
      day: null,
    },
    endDate: {
      year: null,
      month: null,
      day: null,
    },
    nextAiringEpisode: item?.airing
      ? {
          airingAt: null,
          timeUntilAiring: null,
          episode: episodes ? Number(episodes) + 1 : null,
        }
      : null,
    trailer: item?.trailer?.[0]
      ? {
          id: null,
          site: "YOUTUBE",
          thumbnail: item.trailer[0],
        }
      : null,
    studios: {
      nodes: studioName ? [{ name: studioName }] : [],
    },
    _fallback: true,
    _fallbackSource: "aniflix",
    pg_rating: item?.pg_rating || "",
  };

  if (includeRawAniflixData) {
    media._aniflixData = item;
  }

  return media;
}

export async function getFallbackHomePageData(options = {}, hideAdultContent = false) {
  const data = await getAniflixData();
  const mapped = filterContentList(
    data
      .map((item) => mapAniflixEntryToAniListMedia(item, { includeRawAniflixData: false }))
      .filter(Boolean),
    hideAdultContent,
  );

  const airing = mapped.filter((item) => item?.status === "RELEASING");
  const scored = sortByScore(mapped);
  const notYetReleased = sortByScore(
    mapped.filter((item) => item?.status === "NOT_YET_RELEASED"),
  );
  const movies = sortByScore(
    mapped.filter((item) => item?.format === "MOVIE"),
  );

  const trendingPool = airing.length > 0 ? [...airing, ...scored] : scored;
  const seasonalPool = airing.length > 0 ? [...airing, ...scored] : scored;
  const upcomingPool = notYetReleased.length > 0 ? notYetReleased : scored;
  const genreResults = DEFAULT_GENRES.map((genre) => {
    const match = sortByScore(
      mapped.filter((item) =>
        Array.isArray(item?.genres) &&
        item.genres.some((entry) => normalizeText(entry) === normalizeText(genre)),
      ),
    )[0] || null;

    return {
      genre,
      id: match?.id || null,
      title: match?.title || {},
      poster: match?.bannerImage || match?.coverImage?.extraLarge || match?.coverImage?.large || null,
      color: match?.coverImage?.color || null,
    };
  });

  return {
    trending: options?.includeTrending === false ? [] : takeUnique(trendingPool, 15),
    popular: options?.includePopular === false ? [] : takeUnique(scored, 15),
    top100: options?.includeTop100 === false ? [] : takeUnique(scored, 10),
    seasonal: options?.includeSeasonal === false ? [] : takeUnique(seasonalPool, 10),
    movies: options?.includeMovies === false ? [] : takeUnique(movies, 15),
    upcoming: options?.includeUpcoming === false ? [] : takeUnique(upcomingPool, 15),
    schedule: [],
    genres: options?.includeGenres === false ? [] : genreResults,
  };
}

export async function getFallbackSearchPage({
  searchvalue = "",
  selectedYear = null,
  seasonvalue = null,
  formatvalue = null,
  genrevalue = [],
  sortbyvalue = null,
  currentPage = 1,
  perPage = 20,
  hideAdultContent = false,
} = {}) {
  const query = String(searchvalue || "").trim();
  const data = await getAniflixData();

  let filtered = data.filter((item) => {
    if (!matchesFormat(item, formatvalue)) return false;
    if (!matchesGenreFilters(item, genrevalue)) return false;

    if (!query) return true;
    const q = normalizeText(query);
    return (
      normalizeText(item?.name).includes(q) ||
      normalizeText(item?.jname).includes(q) ||
      normalizeText(item?.synopsis).includes(q)
    );
  });

  if (selectedYear || seasonvalue) {
    filtered = filtered.filter((item) => Boolean(item));
  }

  filtered.sort((a, b) => {
    if (sortbyvalue === "TITLE_ROMAJI" || sortbyvalue === "TITLE_ENGLISH") {
      return String(a?.name || a?.jname || "").localeCompare(String(b?.name || b?.jname || ""));
    }
    if (sortbyvalue === "SCORE_DESC") {
      return (Number(b?.imdb_rating) || 0) - (Number(a?.imdb_rating) || 0);
    }
    return buildSearchScore(b, query) - buildSearchScore(a, query);
  });

  const mapped = filterContentList(
    filtered
      .map((item) => mapAniflixEntryToAniListMedia(item, { includeRawAniflixData: false }))
      .filter(Boolean),
    hideAdultContent,
  );

  const safePage = Math.max(1, Number(currentPage) || 1);
  const safePerPage = Math.max(1, Number(perPage) || 20);
  const start = (safePage - 1) * safePerPage;
  const media = mapped.slice(start, start + safePerPage);
  const total = mapped.length;
  const lastPage = Math.max(1, Math.ceil(total / safePerPage));

  return {
    media,
    pageInfo: {
      total,
      perPage: safePerPage,
      currentPage: safePage,
      lastPage,
      hasNextPage: safePage < lastPage,
    },
    _fallbackSource: "aniflix",
  };
}

export async function getFallbackAnimeInfo(animeid, hideAdultContent = false) {
  if (!animeid) return null;
  const data = await getAniflixData();
  const match = data.find((item) => String(item?.anilist_id || "") === String(animeid)) || null;
  return sanitizeAnilistMedia(
    match ? mapAniflixEntryToAniListMedia(match, { includeRawAniflixData: true }) : null,
    hideAdultContent,
  );
}

export async function getFallbackMultipleMedia(ids = [], hideAdultContent = false) {
  const idSet = new Set((ids || []).map((id) => String(id)).filter(Boolean));
  if (idSet.size === 0) return [];

  const data = await getAniflixData();
  const matches = data
    .filter((item) => item?.anilist_id && idSet.has(String(item.anilist_id)))
    .map((item) => mapAniflixEntryToAniListMedia(item))
    .filter(Boolean);

  return filterContentList(matches, hideAdultContent);
}

export async function getFallbackRecentEpisodeExtras(ids = [], hideAdultContent = false) {
  return getFallbackMultipleMedia(ids, hideAdultContent);
}
