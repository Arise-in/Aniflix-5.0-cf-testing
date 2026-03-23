export const runtime = 'edge';

import Navbarcomponent from '@/components/navbar/Navbar';
import { GetMegaHomePageDataAnilist } from '@/lib/Anilistfunctions';
import { buildHindiIds, sortByHindi } from '@/lib/homePageData';
import { redis } from '@/lib/rediscache';
import { cookies } from 'next/headers';
import { HIDE_ADULT_CONTENT_COOKIE } from '@/lib/contentFilter';

import HomeClient from '../HomeClient';

async function getHomePage() {
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';
  const cacheKey = `homepage_v16:critical:${hideAdultContent ? 'safe' : 'all'}`;
  const redisEnabled = !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

  try {
    if (redis && redisEnabled) {
      const cachedData = await redis.get(cacheKey);
      if (cachedData) {
        const parsedData = typeof cachedData === 'string' ? JSON.parse(cachedData) : cachedData;
        if (parsedData?.herodata?.length > 0) {
          return parsedData;
        }
        await redis.del(cacheKey);
      }
    }

    const megaAnilistData = await GetMegaHomePageDataAnilist(null, {
      includeSchedule: false,
      includePopular: false,
      includeTop100: false,
      includeSeasonal: false,
      includeMovies: false,
      includeUpcoming: false,
      includeGenres: false,
    });

    const data = {
      herodata: megaAnilistData.trending || [],
      populardata: [],
      top100data: [],
      seasonaldata: [],
      moviesdata: [],
      topUpcomingAnimes: [],
      genreStripData: [],
      scheduleData: [],
      hianimeData: {
        latestEpisodeAnimes: [],
      },
    };

    if (redis && redisEnabled && data.herodata.length > 0) {
      await redis.set(cacheKey, JSON.stringify(data), 'EX', 60 * 60);
    }

    return data;
  } catch (error) {
    console.error('Error fetching homepage data: ', error);
    return null;
  }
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
    scheduleData = [],
  } = pageData || {};

  const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const adjustedToday = today.getDay() === 0 ? 6 : today.getDay() - 1;
  const todayName = DAYS[adjustedToday];

  const hindiIdsSet = await buildHindiIds([herodata]);
  const hindiIds = Array.from(hindiIdsSet);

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

  const initialData = {
    heroSorted,
    popularSorted,
    upcomingSorted,
    top100Sorted,
    seasonalSorted,
    moviesdata,
    genreStripData,
    scheduleData,
    latestEpisodes: hianimeData?.latestEpisodeAnimes || [],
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
  );
}

export default Home;
