"use server"
import Animecard from '@/components/CardComponent/Animecards'

export const runtime = 'edge';

import Herosection from '@/components/home/Herosection'
import Navbarcomponent from '@/components/navbar/Navbar'
import { TrendingAnilist, PopularAnilist, Top100Anilist, SeasonalAnilist, MoviesAnilist, GetMultipleAnimeInfoAnilist } from '@/lib/Anilistfunctions'
import React from 'react'
import { MotionDiv } from '@/utils/MotionDiv'
import VerticalList from '@/components/home/VerticalList'
import ContinueWatching from '@/components/home/ContinueWatching'
import RecentEpisodes from '@/components/home/RecentEpisodes'
import { getAuthSession } from '@/lib/auth'
import { redis } from '@/lib/rediscache'
import { getHomeData } from '@/lib/getData'
import SocialPrompt from '@/components/SocialPrompt'
import EstimatedSchedule from '@/components/home/EstimatedSchedule'
import { getRandomServer } from '@/utils/serverConfig'
import MovieCards from '@/components/home/MovieCards'
import BentoGrid from '@/components/home/BentoGrid'
import { LatestComments } from '@/components/home/LatestComments'

async function resolveAnilistId(slug) {
  const baseUrl = getRandomServer().url;
  const url = `${baseUrl}/api/v2/hianime/anime/${slug}`;
  try {
    const resp = await fetch(url, { next: { revalidate: 3600 } });
    const json = await resp.json();
    return json?.data?.anime?.info?.anilistId || null;
  } catch (err) {
    return null;
  }
}

async function enrichWithAnilistIds(animes) {
  if (!animes || !Array.isArray(animes)) return [];
  
  const enriched = await Promise.all(
    animes.slice(0, 20).map(async (anime) => {
      const anilistId = await resolveAnilistId(anime.id);
      return {
        ...anime,
        anilistId
      };
    })
  );
  return enriched;
}

async function enrichUpcomingWithAnilistData(animes) {
  if (!animes || !Array.isArray(animes)) return [];
  
  const initialEnriched = await Promise.all(
    animes.slice(0, 20).map(async (anime) => {
      const anilistId = await resolveAnilistId(anime.id);
      return { ...anime, anilistId };
    })
  );

  const anilistIds = initialEnriched.map(a => a.anilistId).filter(id => id);
  if (anilistIds.length === 0) return initialEnriched;

  const anilistData = await GetMultipleAnimeInfoAnilist(anilistIds);
  const anilistMap = new Map(anilistData.map(item => [item.id, item]));

  return initialEnriched.map(anime => {
    if (anime.anilistId && anilistMap.has(Number(anime.anilistId))) {
      const extra = anilistMap.get(Number(anime.anilistId));
      return {
        ...anime,
        anilistData: extra
      };
    }
    return anime;
  });
}

async function getHomePage() {
  try {
    let cachedData;
    if (redis) {
      cachedData = await redis.get(`homepage_v4`);
      if (cachedData) {
        const parsedData = JSON.parse(cachedData);
        if (Object.keys(parsedData).length === 0) {
          await redis.del(`homepage_v4`);
          cachedData = null;
        }
      }
    }
    if (cachedData) {
      return JSON.parse(cachedData);
    } else {
      const [herodata, populardata, top100data, seasonaldata, hianimeData, moviesdata] = await Promise.all([
          TrendingAnilist(),
          PopularAnilist(),
          Top100Anilist(),
          SeasonalAnilist(),
          getHomeData(),
          MoviesAnilist()
        ]);
      
      const [enrichedLatestEpisodes, enrichedTopUpcoming] = await Promise.all([
        enrichWithAnilistIds(hianimeData?.latestEpisodeAnimes),
        enrichUpcomingWithAnilistData(hianimeData?.topUpcomingAnimes)
      ]);
      
      const data = { 
          herodata, 
          populardata, 
          top100data, 
          seasonaldata,
          moviesdata,
          hianimeData: {
            ...hianimeData,
            latestEpisodeAnimes: enrichedLatestEpisodes,
            topUpcomingAnimes: enrichedTopUpcoming
          }
        };
      const cacheTime = 60 * 60 * 2;
      if (redis) {
        await redis.set(`homepage_v4`, JSON.stringify(data), "EX", cacheTime);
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
  const { herodata = [], populardata = [], top100data = [], seasonaldata = [], moviesdata = [], hianimeData = null } = pageData || {};

  const topUpcomingMapped = hianimeData?.topUpcomingAnimes?.map(item => {
    const al = item.anilistData;
    return {
      id: item.anilistId || item.id,
      coverImage: al?.coverImage || { extraLarge: item.poster },
      title: al?.title || { romaji: item.name, english: item.name },
      status: al?.status || item.type,
      format: al?.format || item.type,
      episodes: al?.episodes || item.episodes?.sub || item.episodes?.dub || 0,
      nextAiringEpisode: al?.nextAiringEpisode
    };
  }) || [];

  return (
    <div>
      <Navbarcomponent home={true} />
      <SocialPrompt />
      <Herosection data={herodata} />
        <div className='sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[85%] mx-auto flex flex-col md:gap-11 sm:gap-7 gap-5 mt-8'>
            <div>
              <ContinueWatching />
            </div>
            <div>
              <RecentEpisodes cardid="Recently Updated" data={hianimeData?.latestEpisodeAnimes} />
            </div>
            <div id="trending">
              <Animecard data={herodata} cardid="Trending Now" />
            </div>
            <div>
              <LatestComments />
            </div>
              <div id="popular">
                <Animecard data={populardata} cardid="All Time Popular" />
              </div>
              <div id="movies">
                <MovieCards cardid="Movies" data={moviesdata} />
              </div>
              <div>
                <div className='lg:flex lg:flex-row justify-between lg:gap-20'>
                  <VerticalList data={top100data} mobiledata={seasonaldata} id="Top 100 Anime" />
                  <VerticalList data={seasonaldata} id="Seasonal Anime" />
                </div>
              </div>
              <div id="schedule">
                <EstimatedSchedule />
              </div>
              <div>
                <Animecard data={topUpcomingMapped} cardid="Top Upcoming" />
              </div>
          <div>
            <BentoGrid trending={herodata} popular={populardata} seasonal={seasonaldata} movies={moviesdata} />
          </div>
        </div>
    </div>
  )
}

export default Home
