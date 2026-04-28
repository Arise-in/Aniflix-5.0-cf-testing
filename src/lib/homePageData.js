import { GetMegaHomePageDataAnilist } from "@/lib/Anilistfunctions";
import { getAniflixData } from "@/utils/aniflixFetcher";

let hindiLookupPromise = null;

function normalizeHindiTitle(value) {
  if (!value) return "";
  let text = String(value).toLowerCase();
  text = text.replace(/\[[^\]]*]/g, " ").replace(/\([^\)]*\)/g, " ");
  text = text.replace(/\b(\d+)(st|nd|rd|th)\s+season\b/g, " ");
  text = text.replace(/\bseason\s*\d+\b/g, " ");
  text = text.replace(/\bpart\s*\d+\b/g, " ");
  text = text.replace(/\bcour\s*\d+\b/g, " ");
  text = text.replace(/\bfinal\s+season\b/g, " ");
  text = text.replace(/[^a-z0-9]+/g, " ");
  text = text.replace(/\s{2,}/g, " ").trim();
  return text;
}

function expandHindiTitleVariants(value) {
  if (!value) return [];
  const raw = String(value).trim();
  if (!raw) return [];
  const variants = new Set([raw]);
  if (raw.includes(":")) {
    const beforeColon = raw.split(":")[0]?.trim();
    if (beforeColon) variants.add(beforeColon);
  }
  if (raw.includes(" - ")) {
    const beforeDash = raw.split(" - ")[0]?.trim();
    if (beforeDash) variants.add(beforeDash);
  }
  const noPart = raw.replace(/\bpart\s*\d+\b/gi, "").replace(/\s{2,}/g, " ").trim();
  if (noPart && noPart !== raw) variants.add(noPart);
  return Array.from(variants);
}

async function getHindiLookup() {
  if (!hindiLookupPromise) {
    hindiLookupPromise = (async () => {
      const aniflixData = await getAniflixData();
      const byId = new Set();
      const byNameLower = new Set();
      const byNameNormalized = new Set();

      const addName = (name) => {
        if (!name) return;
        const lower = String(name).toLowerCase().trim();
        if (lower) byNameLower.add(lower);
        const variants = expandHindiTitleVariants(name);
        for (const variant of variants) {
          const normalized = normalizeHindiTitle(variant);
          if (normalized) byNameNormalized.add(normalized);
        }
      };

      const dataToIterate = Array.isArray(aniflixData) ? aniflixData : [];
      for (const item of dataToIterate) {
        if (item?.anilist_id) byId.add(String(item.anilist_id));
        addName(item?.name || item?._nameLower);
        addName(item?.jname || item?._jnameLower);
      }

      return { byId, byNameLower, byNameNormalized };
    })();
  }

  return hindiLookupPromise;
}

export async function buildHindiIds(lists) {
  const lookup = await getHindiLookup();
  const result = new Set();

  for (const list of lists || []) {
    if (!Array.isArray(list)) continue;

    for (const item of list) {
      const id = item?.id || item?.mediaRecommendation?.id || item?.node?.id;
      if (!id) continue;

      const idStr = String(id);
      if (lookup.byId.has(idStr)) {
        result.add(idStr);
        continue;
      }

      const titles = [
        item?.title?.english,
        item?.title?.romaji,
        item?.title?.native,
        item?.title?.userPreferred,
        item?.mediaRecommendation?.title?.english,
        item?.mediaRecommendation?.title?.romaji,
        item?.mediaRecommendation?.title?.native,
        item?.mediaRecommendation?.title?.userPreferred,
        item?.node?.title?.english,
        item?.node?.title?.romaji,
        item?.node?.title?.native,
        item?.node?.title?.userPreferred,
      ].filter(Boolean);

      let matched = false;

      for (const title of titles) {
        const lower = String(title).toLowerCase().trim();
        if (lookup.byNameLower.has(lower)) {
          matched = true;
          break;
        }

        const variants = expandHindiTitleVariants(title);
        for (const variant of variants) {
          const normalized = normalizeHindiTitle(variant);
          if (normalized && lookup.byNameNormalized.has(normalized)) {
            matched = true;
            break;
          }
        }

        if (matched) break;
      }

      if (matched) {
        result.add(idStr);
      }
    }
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
