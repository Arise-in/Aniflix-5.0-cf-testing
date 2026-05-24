import { getAnimetsuHomeFeed } from "@/lib/animetsu";
import {
  buildHindiIdSet,
  buildHindiLookupFromDataset,
} from "@/lib/hindiAvailability";
import { getAniflixData } from "@/utils/aniflixFetcher";

async function getHindiLookup() {
  try {
    const aniflixData = await getAniflixData();
    return buildHindiLookupFromDataset(aniflixData);
  } catch (error) {
    console.error("Failed to build Hindi lookup:", error);
    return { byId: new Set(), byNameLower: new Set(), byNameNormalized: new Set() };
  }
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
      const feed = await getAnimetsuHomeFeed();
      const list = feed.popular || [];
      const hindiIds = await buildHindiIds([list]);
      return {
        popular: sortByHindi(list, hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "top-rated": {
      const feed = await getAnimetsuHomeFeed();
      const top100 = feed.top100 || [];
      const seasonal = feed.seasonal || [];
      const hindiIds = await buildHindiIds([top100, seasonal]);
      return {
        top100: sortByHindi(top100, hindiIds),
        seasonal: sortByHindi(seasonal, hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "upcoming": {
      const feed = await getAnimetsuHomeFeed();
      const upcoming = (feed.upcoming || []).map(mapUpcomingItem);
      const hindiIds = await buildHindiIds([upcoming]);
      return {
        upcoming: sortByHindi(upcoming, hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "movies": {
      const aniflixDump = await getAniflixData();
      const movies = aniflixDump.filter(x => (x.type && typeof x.type === 'string' && x.type.toUpperCase() === 'MOVIE')).slice(0, 20).map(x => ({
        id: x.anilist_id ? Number(x.anilist_id) : `a${x.aid}`,
        title: { english: x.name !== 'N/A' ? x.name : '', romaji: x.name !== 'N/A' ? x.name : '', native: x.jname !== 'N/A' ? x.jname : '' },
        bannerImage: (x.banner && x.banner[0] && x.banner[0] !== 'N/A') ? x.banner[0] : ((x.poster && x.poster[0] && x.poster[0] !== 'N/A') ? x.poster[0] : null),
        coverImage: { extraLarge: (x.poster && x.poster[0] && x.poster[0] !== 'N/A') ? x.poster[0] : null },
        description: x.synopsis !== 'N/A' ? x.synopsis : '',
        genres: x.genre || [],
        status: x.status !== 'N/A' ? x.status : null,
        format: x.type !== 'N/A' ? x.type : null,
        averageScore: x.imdb_rating ? x.imdb_rating * 10 : null,
        episodes: x.total_episodes && x.total_episodes !== 'N/A' && !isNaN(x.total_episodes) ? Number(x.total_episodes) : null,
        aid: x.aid,
        _aniflixData: true,
      })).filter(entry => entry.coverImage.extraLarge || entry.bannerImage);

      const hindiIds = await buildHindiIds([movies]);
      return {
        movies: sortByHindi(movies, hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    case "genres": {
      return {
        genres: [],
        hindiIds: [],
      };
    }

    case "bento": {
      const feed = await getAnimetsuHomeFeed();
      const popular = feed.popular || [];
      const seasonal = feed.seasonal || [];

      const aniflixDump = await getAniflixData();
      const movies = aniflixDump.filter(x => (x.type && typeof x.type === 'string' && x.type.toUpperCase() === 'MOVIE')).slice(0, 20).map(x => ({
        id: x.anilist_id ? Number(x.anilist_id) : `a${x.aid}`,
        title: { english: x.name !== 'N/A' ? x.name : '', romaji: x.name !== 'N/A' ? x.name : '', native: x.jname !== 'N/A' ? x.jname : '' },
        bannerImage: (x.banner && x.banner[0] && x.banner[0] !== 'N/A') ? x.banner[0] : ((x.poster && x.poster[0] && x.poster[0] !== 'N/A') ? x.poster[0] : null),
        coverImage: { extraLarge: (x.poster && x.poster[0] && x.poster[0] !== 'N/A') ? x.poster[0] : null },
        description: x.synopsis !== 'N/A' ? x.synopsis : '',
        genres: x.genre || [],
        status: x.status !== 'N/A' ? x.status : null,
        format: x.type !== 'N/A' ? x.type : null,
        averageScore: x.imdb_rating ? x.imdb_rating * 10 : null,
        episodes: x.total_episodes && x.total_episodes !== 'N/A' && !isNaN(x.total_episodes) ? Number(x.total_episodes) : null,
        aid: x.aid,
        _aniflixData: true,
      })).filter(entry => entry.coverImage.extraLarge || entry.bannerImage);

      const hindiIds = await buildHindiIds([popular, seasonal, movies]);
      return {
        popular: sortByHindi(popular, hindiIds),
        seasonal: sortByHindi(seasonal, hindiIds),
        movies: sortByHindi(movies, hindiIds),
        hindiIds: Array.from(hindiIds),
      };
    }

    default:
      return { hindiIds: [] };
  }
}
