
export const runtime = 'edge';

import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import Herosection from '@/components/home/Herosection'
import Navbarcomponent from '@/components/navbar/Navbar'
import { TrendingAnilist, PopularAnilist, Top100Anilist, SeasonalAnilist, MoviesAnilist, TopUpcomingAnilist, GetRecentEpisodeExtrasByIdsAnilist } from '@/lib/Anilistfunctions'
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
import { getRandomServer } from '@/utils/serverConfig'

async function resolveAnilistId(slug) {
  if (!slug) return null;
  const baseUrl = getRandomServer().url;
  const url = `${baseUrl}/api/v2/hianime/anime/${slug}`;

  try {
    const resp = await fetch(url, { next: { revalidate: 60 * 60 * 12 } });
    if (!resp.ok) return null;
    const json = await resp.json();
    return Number(json?.data?.anime?.info?.anilistId) || null;
  } catch {
    return null;
  }
}

async function enrichRecentEpisodesWithAnilist(recentEpisodes = []) {
  if (!Array.isArray(recentEpisodes) || recentEpisodes.length === 0) return [];

  const candidateEpisodes = recentEpisodes.slice(0, 24);
  const idBySlug = new Map();

  await Promise.all(
    candidateEpisodes.map(async (episode) => {
      const aid = await resolveAnilistId(episode?.id);
      if (aid) idBySlug.set(episode.id, aid);
    })
  );

  const anilistIds = [...new Set(Array.from(idBySlug.values()))];
  const extras = await GetRecentEpisodeExtrasByIdsAnilist(anilistIds);
  const extrasMap = new Map(extras.map((entry) => [entry.id, entry]));

  return recentEpisodes.map((episode) => {
    const anilistId = idBySlug.get(episode.id) || null;
    const extra = anilistId ? extrasMap.get(anilistId) : null;

    return {
      ...episode,
      anilistId,
      anilistExtra: extra || null,
      characterAvatar: extra?.characters?.nodes?.[0]?.image?.large || null,
      trailer: extra?.trailer || null,
      coverImageColor: extra?.coverImage?.color || null,
      title: episode?.title || extra?.title || { romaji: episode?.name || '', english: episode?.name || '' },
    };
  });
}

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
  const cacheKey = 'homepage_v7';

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
        getSeedRecentEpisodes(),
        MoviesAnilist(),
        TopUpcomingAnilist({ page: 1, perPage: 50 })
      ]);

      const enrichedRecentEpisodes = await enrichRecentEpisodesWithAnilist(recentEpisodes || []);

      const data = {
        herodata,
        populardata,
        top100data,
        seasonaldata,
        moviesdata,
        topUpcomingAnimes: topUpcomingAnimes || [],
        hianimeData: {
          latestEpisodeAnimes: enrichedRecentEpisodes || []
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
