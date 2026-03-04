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

async function getHomePage() {
  const cacheKey = 'homepage_v11';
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
    const [megaAnilistData, recentEpisodes] = await Promise.all([
      GetMegaHomePageDataAnilist(),
      getRecentEpisodesByPage(1),
    ]);

    const data = {
      herodata: megaAnilistData.trending || [],
      populardata: megaAnilistData.popular || [],
      top100data: megaAnilistData.top100 || [],
      seasonaldata: megaAnilistData.seasonal || [],
      moviesdata: megaAnilistData.movies || [],
      topUpcomingAnimes: megaAnilistData.upcoming || [],
      genreStripData: megaAnilistData.genres || [],
      scheduleData: megaAnilistData.schedule || [],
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
    const aniflixByNameLower = new Map();
    for (const item of aniflixData) {
      if (item.anilist_id) aniflixById.add(item.anilist_id);
      if (item._nameLower) aniflixByNameLower.set(item._nameLower, true);
      if (item._jnameLower) aniflixByNameLower.set(item._jnameLower, true);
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
          item?.mediaRecommendation?.title?.english,
          item?.mediaRecommendation?.title?.romaji,
          item?.node?.title?.english,
          item?.node?.title?.romaji,
        ].filter(Boolean);
        for (const t of titles) {
          if (aniflixByNameLower.has(t.toLowerCase().trim())) {
            result.add(idStr);
            break;
          }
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

  const initialSchedule = {
    data: {
      scheduledAnimes: scheduleData || []
    }
  };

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

  return (
    <div>
      <Navbarcomponent home={true} />
      <SocialPrompt />
      <Herosection data={heroSorted} hindiIds={hindiIds} />
      <div className='sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto flex flex-col md:gap-11 sm:gap-7 gap-5 mt-8'>
        <div>
          <ContinueWatching />
        </div>
        <div>
          <SegmentedAnimeSection
            trending={heroSorted}
            popular={popularSorted}
            upcoming={upcomingSorted}
            top100={top100Sorted}
            seasonal={seasonalSorted}
            hindiIds={hindiIds}
          />
        </div>
        <div>
          <BrowseGenresStrip data={genreStripData} />
        </div>
        <div>
          <LatestComments />
        </div>
        <div id="movies">
          <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
        </div>
        <div id="schedule">
          <EstimatedSchedule initialData={initialSchedule.data.scheduledAnimes} initialActiveTab={todayName} />
        </div>
        <div>
          <RecentEpisodes cardid="Recently Updated" data={hianimeData?.latestEpisodeAnimes} hindiIds={hindiIds} />
        </div>
        <div>
          <BentoGrid trending={heroSorted} popular={popularSorted} seasonal={seasonalSorted} movies={moviesdata} hindiIds={hindiIds} />
        </div>
      </div>
      <MobileContinueWatchingToast />
    </div>
  )
}

export default Home
