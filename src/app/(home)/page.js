export const runtime = 'edge';

import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import Herosection from '@/components/home/Herosection'
import Navbarcomponent from '@/components/navbar/Navbar'
import { GetMegaHomePageDataAnilist } from '@/lib/Anilistfunctions'
import React from 'react'
import ContinueWatching from '@/components/home/ContinueWatching'
import MobileContinueWatchingToast from '@/components/home/MobileContinueWatchingToast'
import RecentEpisodes from '@/components/home/RecentEpisodes'
import { redis } from '@/lib/rediscache'
import { getRecentEpisodesByPage } from '@/lib/getData'
import SocialPrompt from '@/components/SocialPrompt'
import EstimatedSchedule from '@/components/home/EstimatedSchedule'
import MovieCards from '@/components/home/MovieCards'
import BentoGrid from '@/components/home/BentoGrid'
import { LatestComments } from '@/components/home/LatestComments'
import BrowseGenresStrip from '@/components/home/BrowseGenresStrip'
import { getAniflixData } from '@/utils/aniflixFetcher'
import { enrichRecentEpisodes } from '@/lib/recentEpisodesEnrichment'

function normalizeHindiTitle(value) {
  if (!value) return '';
  let text = String(value).toLowerCase();
  text = text.replace(/\[[^\]]*]/g, ' ').replace(/\([^\)]*\)/g, ' ');
  text = text.replace(/\b(\d+)(st|nd|rd|th)\s+season\b/g, ' ');
  text = text.replace(/\bseason\s*\d+\b/g, ' ');
  text = text.replace(/\bpart\s*\d+\b/g, ' ');
  text = text.replace(/\bcour\s*\d+\b/g, ' ');
  text = text.replace(/\bfinal\s+season\b/g, ' ');
  text = text.replace(/[^a-z0-9]+/g, ' ');
  text = text.replace(/\s{2,}/g, ' ').trim();
  return text;
}

function expandHindiTitleVariants(value) {
  if (!value) return [];
  const raw = String(value).trim();
  if (!raw) return [];
  const variants = new Set([raw]);
  if (raw.includes(':')) {
    const beforeColon = raw.split(':')[0]?.trim();
    if (beforeColon) variants.add(beforeColon);
  }
  if (raw.includes(' - ')) {
    const beforeDash = raw.split(' - ')[0]?.trim();
    if (beforeDash) variants.add(beforeDash);
  }
  const noPart = raw.replace(/\bpart\s*\d+\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  if (noPart && noPart !== raw) variants.add(noPart);
  return Array.from(variants);
}

async function getHomePage() {
  const cacheKey = 'homepage_v15';
  const redisEnabled = !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

  try {
    let cachedData;
    if (redis && redisEnabled) {
      cachedData = await redis.get(cacheKey);
      if (cachedData) {
        const parsedData = typeof cachedData === 'string' ? JSON.parse(cachedData) : cachedData;
        // Check if data is actually valid (has at least trending and recent episodes)
        if (parsedData.herodata?.length > 0) {
          return parsedData;
        } else {
          await redis.del(cacheKey);
        }
      }
    }

    // Parallelize Mega AniList query and HiAnime Recent Episodes
    const [megaAnilistData, recentEpisodesBase] = await Promise.all([
      GetMegaHomePageDataAnilist(null, { includeSchedule: false }),
      getRecentEpisodesByPage(1),
    ]);
    let recentEpisodes = recentEpisodesBase || [];
    try {
      if (Array.isArray(recentEpisodes) && recentEpisodes.length > 0) {
        recentEpisodes = await enrichRecentEpisodes(recentEpisodes, {
          maxResolve: 15,
          maxExtras: 15,
          maxAnizip: 15,
        });
      }
    } catch {
      recentEpisodes = recentEpisodesBase || [];
    }

    const data = {
      herodata: megaAnilistData.trending || [],
      populardata: megaAnilistData.popular || [],
      top100data: megaAnilistData.top100 || [],
      seasonaldata: megaAnilistData.seasonal || [],
      moviesdata: megaAnilistData.movies || [],
      topUpcomingAnimes: megaAnilistData.upcoming || [],
      genreStripData: megaAnilistData.genres || [],
      scheduleData: [],
      hianimeData: {
        latestEpisodeAnimes: recentEpisodes || []
      }
    };

    const cacheTime = 60 * 60; // 1 hour cache
    // Only cache if we have real data to avoid caching failures
    if (redis && redisEnabled && data.herodata.length > 0 && Array.isArray(recentEpisodes) && recentEpisodes.length > 0) {
      await redis.set(cacheKey, JSON.stringify(data), "EX", cacheTime);
    }
    return data;
  } catch (error) {
    console.error("Error fetching homepage data: ", error);
    return null;
  }
}

/**
 * Build a Set of AniList IDs that have a match in the Aniflix (Hindi dub) database.
 * Runs server-side so we don't hit the client with the large ADATA file.
 */
async function buildHindiIds(lists) {
  try {
    const aniflixData = await getAniflixData();
    if (!aniflixData?.length) return new Set();

    // Build a fast lookup: anilist_id (string) → true
    const aniflixById = new Set();
    const aniflixByNameLower = new Set();
    const aniflixByNameNormalized = new Set();
    const addName = (name) => {
      if (!name) return;
      const lower = String(name).toLowerCase().trim();
      if (lower) aniflixByNameLower.add(lower);
      const variants = expandHindiTitleVariants(name);
      for (const variant of variants) {
        const normalized = normalizeHindiTitle(variant);
        if (normalized) aniflixByNameNormalized.add(normalized);
      }
    };
    for (const item of aniflixData) {
      if (item.anilist_id) aniflixById.add(item.anilist_id);
      addName(item.name || item._nameLower);
      addName(item.jname || item._jnameLower);
    }

    const result = new Set();
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const id = item?.id || item?.mediaRecommendation?.id || item?.node?.id;
        if (!id) continue;
        const idStr = String(id);
        if (aniflixById.has(idStr)) {
          result.add(idStr);
          continue;
        }
        // Fallback: name match
        const titles = [
          item?.title?.english,
          item?.title?.romaji,
          item?.title?.native,
          item?.mediaRecommendation?.title?.english,
          item?.mediaRecommendation?.title?.romaji,
          item?.mediaRecommendation?.title?.native,
          item?.node?.title?.english,
          item?.node?.title?.romaji,
          item?.node?.title?.native,
        ].filter(Boolean);
        let matched = false;
        for (const t of titles) {
          const lower = t.toLowerCase().trim();
          if (aniflixByNameLower.has(lower)) {
            matched = true;
            break;
          }
          const variants = expandHindiTitleVariants(t);
          for (const variant of variants) {
            const normalized = normalizeHindiTitle(variant);
            if (normalized && aniflixByNameNormalized.has(normalized)) {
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
  } catch {
    return new Set();
  }
}

/**
 * Sort an anime list so Aniflix (Hindi dub) entries come first,
 * then everything else. Stable sort preserves original relative order.
 */
function sortByHindi(list, hindiIds) {
  if (!hindiIds?.size || !Array.isArray(list)) return list;
  const hindi = [];
  const rest = [];
  for (const item of list) {
    const id = String(item?.id || item?.mediaRecommendation?.id || item?.node?.id || '');
    if (hindiIds.has(id)) hindi.push(item);
    else rest.push(item);
  }
  return [...hindi, ...rest];
}

import HomeClient from '../HomeClient'

async function Home() {
  const today = new Date();
  const pageData = await getHomePage();

  const {
    herodata = [],
    populardata = [],
    top100data = [],
    seasonaldata = [],
    moviesdata = [],
    hianimeData = null,
    topUpcomingAnimes = [],
    genreStripData = [],
    scheduleData = []
  } = pageData || {};

  const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const adjustedToday = today.getDay() === 0 ? 6 : today.getDay() - 1;
  const todayName = DAYS[adjustedToday];

  // Build the Hindi IDs set server-side (no extra client fetch needed)
  const hindiIdsSet = await buildHindiIds([herodata, populardata, top100data, seasonaldata, moviesdata, topUpcomingAnimes]);
  const hindiIds = Array.from(hindiIdsSet);

  // Sort each section: Hindi-dubbed anime first, then the rest
  const heroSorted = sortByHindi(herodata, hindiIdsSet);
  const popularSorted = sortByHindi(populardata, hindiIdsSet);
  const top100Sorted = sortByHindi(top100data, hindiIdsSet);
  const seasonalSorted = sortByHindi(seasonaldata, hindiIdsSet);

  const topUpcomingMapped = (topUpcomingAnimes || []).map((item) => ({
    ...item,
    coverImage: item?.coverImage || {},
    title: item?.title || {},
    genres: item?.genres || [],
    studios: item?.studios || { nodes: [] },
    description: item?.description || '',
  }));
  const upcomingSorted = sortByHindi(topUpcomingMapped, hindiIdsSet);

  // Pack all data for client persistence
  const initialData = {
    heroSorted,
    popularSorted,
    upcomingSorted,
    top100Sorted,
    seasonalSorted,
    moviesdata,
    genreStripData,
    scheduleData,
    latestEpisodes: hianimeData?.latestEpisodeAnimes || []
  };

  return (
    <div>
      <Navbarcomponent home={true} />
      <HomeClient
        initialData={initialData}
        hindiIds={hindiIds}
        todayName={todayName}
      />
    </div>
  )
}

export default Home
