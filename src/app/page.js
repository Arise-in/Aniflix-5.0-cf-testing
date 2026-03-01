
export const runtime = 'edge';

import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import Herosection from '@/components/home/Herosection'
import Navbarcomponent from '@/components/navbar/Navbar'
import { TrendingAnilist, PopularAnilist, Top100Anilist, SeasonalAnilist, MoviesAnilist, TopUpcomingAnilist, TopGenrePostersAnilist } from '@/lib/Anilistfunctions'
import React from 'react'
import ContinueWatching from '@/components/home/ContinueWatching'
import RecentEpisodes from '@/components/home/RecentEpisodes'
import { redis } from '@/lib/rediscache'
import { getRecentEpisodesByPage } from '@/lib/getData'
import SocialPrompt from '@/components/SocialPrompt'
import EstimatedSchedule from '@/components/home/EstimatedSchedule'
import MovieCards from '@/components/home/MovieCards'
import BentoGrid from '@/components/home/BentoGrid'
import { LatestComments } from '@/components/home/LatestComments'
import { enrichRecentEpisodes } from '@/lib/recentEpisodesEnrichment'
import BrowseGenresStrip from '@/components/home/BrowseGenresStrip'

async function getSeedRecentEpisodes() {
  const pages = [1, 2];
  const chunks = await Promise.all(pages.map((p) => getRecentEpisodesByPage(p)));
  const merged = chunks.flat();
  const seen = new Set();

  return merged.filter((item) => {
    const key = `${item?.id}-${item?.currentEpisode}`;
    if (!item?.id || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function getHomePage() {
  const cacheKey = 'homepage_v9';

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
      const [herodata, populardata, top100data, seasonaldata, recentEpisodes, moviesdata, topUpcomingAnimes, genreStripData] = await Promise.all([
        TrendingAnilist(),
        PopularAnilist(),
        Top100Anilist(),
        SeasonalAnilist(),
        getSeedRecentEpisodes(),
        MoviesAnilist(),
        TopUpcomingAnilist({ page: 1, perPage: 50 }),
        TopGenrePostersAnilist(['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Sci-Fi', 'Romance'])
      ]);

      const enrichedRecentEpisodes = await enrichRecentEpisodes(recentEpisodes || [], {
        maxResolve: 24,
        maxExtras: 24,
        maxAnizip: 24,
      });

        const sortedEnrichedRecentEpisodes = (enrichedRecentEpisodes || []).sort((a, b) => {
          if (a.isHindi && !b.isHindi) return -1;
          if (!a.isHindi && b.isHindi) return 1;
          return 0;
        });

        const data = {
          herodata,
          populardata,
          top100data,
          seasonaldata,
          moviesdata,
          topUpcomingAnimes: topUpcomingAnimes || [],
          genreStripData: genreStripData || [],
          hianimeData: {
            latestEpisodeAnimes: sortedEnrichedRecentEpisodes || []
          }
        };
      const cacheTime = 60 * 60 * 2;
      const hasRecentEpisodes = Array.isArray(enrichedRecentEpisodes) && enrichedRecentEpisodes.length > 0;
      if (redis && hasRecentEpisodes) {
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
  const { herodata = [], populardata = [], top100data = [], seasonaldata = [], moviesdata = [], hianimeData = null, topUpcomingAnimes = [], genreStripData = [] } = pageData || {};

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
          <SegmentedAnimeSection
            trending={herodata}
            popular={populardata}
            upcoming={topUpcomingMapped}
            top100={top100data}
            seasonal={seasonaldata}
          />
        </div>
        <div>
          <BrowseGenresStrip data={genreStripData} />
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
          <RecentEpisodes cardid="Recently Updated" data={hianimeData?.latestEpisodeAnimes} />
        </div>
        <div>
          <BentoGrid trending={herodata} popular={populardata} seasonal={seasonaldata} movies={moviesdata} />
        </div>
      </div>
    </div>
  )
}

export default Home
