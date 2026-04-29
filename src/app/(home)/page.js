export const runtime = 'edge';

import Navbarcomponent from '@/components/navbar/Navbar';
import { GetMegaHomePageDataAnilist } from '@/lib/Anilistfunctions';
import { buildHindiIds, sortByHindi } from '@/lib/homePageData';
import { redis } from '@/lib/rediscache';
import { getAniflixData } from '@/utils/aniflixFetcher';
import { cookies } from 'next/headers';
import { HIDE_ADULT_CONTENT_COOKIE } from '@/lib/contentFilter';

import HomeClient from '../HomeClient';

async function getHomePage() {
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';
  const cacheKey = `homepage_v18:critical:${hideAdultContent ? 'safe' : 'all'}`;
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
      includeMovies: true,
      includeUpcoming: false,
      includeGenres: false,
    });

    const data = {
      herodata: megaAnilistData.trending || [],
      populardata: [],
      top100data: [],
      seasonaldata: [],
      moviesdata: megaAnilistData.movies || [],
      topUpcomingAnimes: [],
      genreStripData: [],
      scheduleData: [],
      hianimeData: {
        latestEpisodeAnimes: [],
      },
    };

    let aniflixDump = null;

    if (data.herodata.length === 0) {
      aniflixDump = await getAniflixData();
      const airing = aniflixDump.filter(x => x.airing).slice(0, 10);
      data.herodata = airing.map(x => ({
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
      }));
    }

    if (data.moviesdata.length === 0) {
      if (!aniflixDump) aniflixDump = await getAniflixData();
      const movies = aniflixDump.filter(x => (x.type && typeof x.type === 'string' && x.type.toUpperCase() === 'MOVIE')).slice(0, 20);
      data.moviesdata = movies.map(x => ({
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
      })).filter(entry => entry.coverImage.extraLarge || entry.bannerImage);
    }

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

  const hindiIdsSet = await buildHindiIds([
    herodata,
    populardata,
    top100data,
    seasonaldata,
    moviesdata,
    hianimeData?.latestEpisodeAnimes,
    topUpcomingAnimes
  ]);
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
      />
    </div>
  );
}

export default Home;
