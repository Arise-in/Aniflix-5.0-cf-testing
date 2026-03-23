import Episodesection from '@/components/Episodesection'
import { AnimeInfoAnilist, AdvancedSearch } from '@/lib/Anilistfunctions'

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
import { isZoroEnabled } from '@/utils/serverConfig'
import { getRandomServer } from '@/utils/serverRuntimeConfig'
import { getAniflixDataById } from '@/utils/aniflixFetcher'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent, sanitizeAnilistMedia } from '@/lib/contentFilter'

async function resolveAnilistId(slug) {
  if (!isZoroEnabled()) return null;
  const baseUrl = getRandomServer()?.url;
  if (!baseUrl) return null;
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

async function getInfo(id, hideAdultContent = false) {
  try {
    let finalId = id;
    // Check if ID is a slug (contains non-digits)
    if (isNaN(id)) {
      const resolvedId = await resolveAnilistId(id);
      if (resolvedId) {
        finalId = resolvedId;
      } else {
        const fallbackId = await resolveAnilistIdFromTitle(String(id).replace(/[-_]+/g, ' '));
        if (fallbackId) {
          finalId = fallbackId;
        } else {
          return null;
        }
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
      return sanitizeAnilistMedia(JSON.parse(cachedData), hideAdultContent);
    } else {
      const data = await AnimeInfoAnilist(finalId);
      const cacheTime = data?.nextAiringEpisode?.episode ? 60 * 60 * 2 : 60 * 60 * 24 * 45;
      if (redis && data !== null && data) {
        await redis.set(`info:${finalId}`, JSON.stringify(data), "EX", cacheTime);
      }
      return sanitizeAnilistMedia(data, hideAdultContent);
    }
  } catch (error) {
    console.error("Error fetching info: ", error);
    return null;
  } 
}

async function resolveAnilistIdFromTitle(title) {
  if (!title) return null;
  try {
    const res = await AdvancedSearch(title);
    return res?.media?.[0]?.id || null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const rawId = params.infoid[0];
  const isAniflixOnly = rawId.startsWith('a') && !isNaN(rawId.slice(1));
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const aniflixData = await getAniflixDataById(aid);
    if (hideAdultContent && isAdultContent(aniflixData)) {
      return { title: 'Anime Info' };
    }
    return {
      title: aniflixData?.name || 'Anime Info',
      description: aniflixData?.synopsis?.slice(0, 180) || '',
      openGraph: {
        title: aniflixData?.name,
        images: [aniflixData?.poster?.[0]],
        description: aniflixData?.synopsis,
      },
      twitter: {
        card: "summary",
        title: aniflixData?.name,
        description: aniflixData?.synopsis?.slice(0, 180),
      },
    };
  }

  const data = await getInfo(rawId, hideAdultContent);
  if (!data) {
    return { title: 'Anime Info' };
  }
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
  const rawId = params.infoid[0];
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  // Detect aniflix-only route: starts with 'a' followed by a number (e.g. "a16")
  const isAniflixOnly = rawId.startsWith('a') && !isNaN(rawId.slice(1));

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const aniflixData = await getAniflixDataById(aid);
    if (!aniflixData || (hideAdultContent && isAdultContent(aniflixData))) {
      notFound();
    }
    let anilistData = null;
    const anilistId = aniflixData?.anilist_id;
    if (anilistId) {
      anilistData = await getInfo(anilistId, hideAdultContent);
    } else if (aniflixData?.name) {
      const resolvedId = await resolveAnilistIdFromTitle(aniflixData.name);
      if (resolvedId) {
        anilistData = await getInfo(resolvedId, hideAdultContent);
      }
    }
    return (
      <div className="">
        <Navbarcomponent />
        <DetailsContainer data={anilistData} aniflixData={aniflixData} id={rawId} session={session} />
      </div>
    );
  }

  const data = await getInfo(rawId, hideAdultContent);
  if (!data) {
    notFound();
  }
  return (
    <div className="">
      <Navbarcomponent />
      <DetailsContainer data={data} aniflixData={null} id={data?.id || rawId} session={session} />
    </div>
  )
}

export default AnimeDetails
