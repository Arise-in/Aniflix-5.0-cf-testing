import { GetMegaHomePageDataAnilist } from "@/lib/Anilistfunctions";
import {
  buildHindiIdSet,
  buildHindiLookupFromDataset,
} from "@/lib/hindiAvailability";
import { getAniflixData } from "@/utils/aniflixFetcher";

let hindiLookupPromise = null;

async function getHindiLookup() {
  if (!hindiLookupPromise) {
    hindiLookupPromise = (async () => {
      try {
        const aniflixData = await getAniflixData();
        return buildHindiLookupFromDataset(aniflixData);
      } catch (error) {
        hindiLookupPromise = null;
        console.error("Failed to build Hindi lookup:", error);
        return { byId: new Set(), byNameLower: new Set(), byNameNormalized: new Set() };
      }
    })();
  }

  return hindiLookupPromise;
}

export async function buildHindiIds(lists) {
  const lookup = await getHindiLookup();
  const result = new Set();

  for (const list of lists || []) {
    const next = buildHindiIdSet(list, lookup);
    next.forEach((value) => result.add(value));
  }

  return result;
}

export function sortByHindi(list, hindiIds) {
  if (!Array.isArray(list) || !hindiIds?.size) return Array.isArray(list) ? list : [];
  const hindi = [];
  const rest = [];

  for (const item of list) {
    const id = String(item?.id || item?.mediaRecommendation?.id || item?.node?.id || "");
    if (hindiIds.has(id)) {
      hindi.push(item);
    } else {
      rest.push(item);
    }
  }

  return [...hindi, ...rest];
}

function mapUpcomingItem(item) {
  const coverLarge =
    item?.coverImage?.large ||
    item?.coverImage?.extraLarge ||
    item?.bannerImage ||
    '/default-banner.svg';
  const coverExtraLarge =
    item?.coverImage?.extraLarge ||
    item?.coverImage?.large ||
    item?.bannerImage ||
    coverLarge;

  return {
    ...item,
    coverImage: {
      ...(item?.coverImage || {}),
      large: coverLarge,
      extraLarge: coverExtraLarge,
      medium: item?.coverImage?.medium || coverLarge,
      color: item?.coverImage?.color || null,
    },
    title: item?.title || {},
    genres: item?.genres || [],
    studios: item?.studios || { nodes: [] },
    description: item?.description || "",
  };
}

export async function getHomeSectionPayload(name) {
  switch (name) {
    case "popular": {
      const data = await GetMegaHomePageDataAnilist(null, {
        includeSchedule: false,
        includeTrending: false,
        includeTop100: false,
        includeSeasonal: false,
        includeMovies: false,
        includeUpcoming: false,
        includeGenres: false,
      });
      const hindiIds = await buildHindiIds([data.popular]);
      return {
        popular: sortByHindi(data.popular || [], hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "top-rated": {
      const data = await GetMegaHomePageDataAnilist(null, {
        includeSchedule: false,
        includeTrending: false,
        includePopular: false,
        includeMovies: false,
        includeUpcoming: false,
        includeGenres: false,
      });
      const hindiIds = await buildHindiIds([data.top100, data.seasonal]);
      return {
        top100: sortByHindi(data.top100 || [], hindiIds),
        seasonal: sortByHindi(data.seasonal || [], hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "upcoming": {
      const data = await GetMegaHomePageDataAnilist(null, {
        includeSchedule: false,
        includeTrending: false,
        includePopular: false,
        includeTop100: false,
        includeSeasonal: false,
        includeMovies: false,
        includeGenres: false,
      });
      const upcoming = (data.upcoming || []).map(mapUpcomingItem);
      const hindiIds = await buildHindiIds([upcoming]);
      return {
        upcoming: sortByHindi(upcoming, hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "movies": {
      const data = await GetMegaHomePageDataAnilist(null, {
        includeSchedule: false,
        includeTrending: false,
        includePopular: false,
        includeTop100: false,
        includeSeasonal: false,
        includeUpcoming: false,
        includeGenres: false,
      });
      const hindiIds = await buildHindiIds([data.movies]);
      return {
        movies: sortByHindi(data.movies || [], hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "genres": {
      const data = await GetMegaHomePageDataAnilist(null, {
        includeSchedule: false,
        includeTrending: false,
        includePopular: false,
        includeTop100: false,
        includeSeasonal: false,
        includeMovies: false,
        includeUpcoming: false,
      });
      return {
        genres: data.genres || [],
        hindiIds: [],
      };
    }

    case "bento": {
      const data = await GetMegaHomePageDataAnilist(null, {
        includeSchedule: false,
        includeTrending: false,
        includeTop100: false,
        includeUpcoming: false,
        includeGenres: false,
      });
      const hindiIds = await buildHindiIds([data.popular, data.seasonal, data.movies]);
      return {
        popular: sortByHindi(data.popular || [], hindiIds),
        seasonal: sortByHindi(data.seasonal || [], hindiIds),
        movies: sortByHindi(data.movies || [], hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    default:
      return { hindiIds: [] };
  }
}
