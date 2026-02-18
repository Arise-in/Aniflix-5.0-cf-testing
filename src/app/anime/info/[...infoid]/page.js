import Episodesection from '@/components/Episodesection'
import { AnimeInfoAnilist } from '@/lib/Anilistfunctions'

export const runtime = 'edge';

import React from 'react'
import AnimeDetailsTop from '@/components/details/AnimeDetailsTop'
import AnimeDetailsBottom from '@/components/details/AnimeDetailsBottom'
import Navbarcomponent from '@/components/navbar/Navbar'
import Animecards from '@/components/CardComponent/Animecards'
import { getAuthSessionEdge } from '@/lib/auth-edge'
import { headers } from 'next/headers'
import { redis } from '@/lib/rediscache'
import DetailsContainer from './DetailsContainer'
import { getRandomServer } from '@/utils/serverConfig'

async function resolveAnilistId(slug) {
  const baseUrl = getRandomServer().url;
  const url = `${baseUrl}/api/v2/hianime/anime/${slug}`;
  try {
    const resp = await fetch(url);
    const json = await resp.json();
    return json?.data?.anime?.info?.anilistId || null;
  } catch (err) {
    console.error('Error resolving AniList ID:', err);
    return null;
  }
}

async function getInfo(id) {
  try {
    let finalId = id;
    // Check if ID is a slug (contains non-digits)
    if (isNaN(id)) {
      const resolvedId = await resolveAnilistId(id);
      if (resolvedId) {
        finalId = resolvedId;
      }
    }

    let cachedData;
    if (redis) {
      cachedData = await redis.get(`info:${finalId}`); 
      if (!JSON.parse(cachedData)) {
        await redis.del(`info:${finalId}`);
        cachedData = null;
      }
    }
    if (cachedData) {
      return JSON.parse(cachedData);
    } else {
      const data = await AnimeInfoAnilist(finalId);
      const cacheTime = data?.nextAiringEpisode?.episode ? 60 * 60 * 2 : 60 * 60 * 24 * 45;
      if (redis && data !== null && data) {
        await redis.set(`info:${finalId}`, JSON.stringify(data), "EX", cacheTime);
      }
      return data;
    }
  } catch (error) {
    console.error("Error fetching info: ", error);
    return null;
  } 
}

export async function generateMetadata({ params }) {
  const id = params.infoid[0];
  const data = await getInfo(id);

  return {
    title: data?.title?.english || data?.title?.romaji || 'Loading...',
    description: data?.description?.slice(0, 180),
    openGraph: {
      title: data?.title?.english || data?.title?.romaji,
      images: [data?.coverImage?.extraLarge],
      description: data?.description,
    },
    twitter: {
      card: "summary",
      title: data?.title?.english || data?.title?.romaji,
      description: data?.description?.slice(0, 180),
    },
  }
}

async function AnimeDetails({ params }) {
  const reqHeaders = headers();
  const session = await getAuthSessionEdge({ headers: reqHeaders });
  const id = params.infoid[0];
  const data = await getInfo(id);

  return (
    <div className="">
      <Navbarcomponent />
     <DetailsContainer data={data} id={data?.id || id} session={session}/>
    </div>
  )
}

export default AnimeDetails