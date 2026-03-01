
export const runtime = 'edge';

import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import Herosection from '@/components/home/Herosection'
import Navbarcomponent from '@/components/navbar/Navbar'
import { TrendingAnilist, PopularAnilist, Top100Anilist, SeasonalAnilist, MoviesAnilist, TopUpcomingAnilist } from '@/lib/Anilistfunctions'
import React from 'react'
import ContinueWatching from '@/components/home/ContinueWatching'
import RecentEpisodes from '@/components/home/RecentEpisodes'
import { redis } from '@/lib/rediscache'
import { getRecentEpisodes } from '@/lib/getData'
import SocialPrompt from '@/components/SocialPrompt'
import EstimatedSchedule from '@/components/home/EstimatedSchedule'
import MovieCards from '@/components/home/MovieCards'
import BentoGrid from '@/components/home/BentoGrid'
import { LatestComments } from '@/components/home/LatestComments'

async function getHomePage() {
  const cacheKey = 'homepage_v5';

  try {
    let cachedData;
    if (redis) {
      cachedData = await redis.get(cacheKey);
      if (cachedData) {
        const parsedData = JSON.parse(cachedData);
        if (Object.keys(parsedData).length === 0) {
          await redis.del(cacheKey);
          cachedData = null;
        }
      }
    }
    if (cachedData) {
      return JSON.parse(cachedData);
    } else {
      const [herodata, populardata, top100data, seasonaldata, recentEpisodes, moviesdata, topUpcomingAnimes] = await Promise.all([
        TrendingAnilist(),
        PopularAnilist(),
        Top100Anilist(),
        SeasonalAnilist(),
        getRecentEpisodes(),
        MoviesAnilist(),
        TopUpcomingAnilist()
      ]);

      const data = {
        herodata,
        populardata,
        top100data,
        seasonaldata,
        moviesdata,
        topUpcomingAnimes: topUpcomingAnimes || [],
        hianimeData: {
          latestEpisodeAnimes: recentEpisodes || []
        }
      };
      const cacheTime = 60 * 60 * 2;
      if (redis) {
        await redis.set(cacheKey, JSON.stringify(data), "EX", cacheTime);
      }
      return data;
    }
  } catch (error) {
    console.error("Error fetching homepage data: ", error);
    return null;
  }
}

async function Home() {
  const pageData = await getHomePage();
  const { herodata = [], populardata = [], top100data = [], seasonaldata = [], moviesdata = [], hianimeData = null, topUpcomingAnimes = [] } = pageData || {};

  const topUpcomingMapped = (topUpcomingAnimes || []).map((item) => {
    return {
      ...item,
      coverImage: item?.coverImage || {},
      title: item?.title || {},
      genres: item?.genres || [],
      studios: item?.studios || { nodes: [] },
      description: item?.description || '',
    };
  });

  return (
    <div>
      <Navbarcomponent home={true} />
      <SocialPrompt />
      <Herosection data={herodata} />
      <div className='sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto flex flex-col md:gap-11 sm:gap-7 gap-5 mt-8'>
        <div>
          <ContinueWatching />
        </div>
        <div>
          <RecentEpisodes cardid="Recently Updated" data={hianimeData?.latestEpisodeAnimes} />
        </div>
        <div>
          <SegmentedAnimeSection
            trending={herodata}
            popular={populardata}
            upcoming={topUpcomingMapped}
            top100={top100data}
            seasonal={seasonaldata}
          />
        </div>
        <div>
          <LatestComments />
        </div>
        <div id="movies">
          <MovieCards cardid="Movies" data={moviesdata} />
        </div>
        <div id="schedule">
          <EstimatedSchedule />
        </div>
        <div>
          <BentoGrid trending={herodata} popular={populardata} seasonal={seasonaldata} movies={moviesdata} />
        </div>
      </div>
    </div>
  )
}

export default Home
