import Episodesection from '@/components/Episodesection'
import { AnimeInfoAnilist, AdvancedSearch } from '@/lib/Anilistfunctions'

export const runtime = 'edge';

import React from 'react'
import AnimeDetailsTop from '@/components/details/AnimeDetailsTop'
import AnimeDetailsBottom from '@/components/details/AnimeDetailsBottom'
import Animecards from '@/components/CardComponent/Animecards'
import { redis } from '@/lib/rediscache'
import DetailsContainer from './DetailsContainer'
import { getAniflixDataById } from '@/utils/aniflixFetcher'
import { fetchDesiDubAnime } from '@/utils/desidubProvider'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent, sanitizeAnilistMedia } from '@/lib/contentFilter'
import { resolveAnilistIdFromSlug } from '@/lib/anilistResolver'
import { buildAnimeFallbackTitle } from '@/lib/animeFallbackData'

const INFO_RETRY_DELAYS_MS = [0, 180, 420];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getInfo(id, hideAdultContent = false) {
  try {
    let finalId = id;
    // Check if ID is a slug (contains non-digits)
    if (isNaN(id)) {
      const isMalSlug = String(id).startsWith('mal-');
      const slug = isMalSlug ? String(id).slice(4) : id;
      const resolvedId = await resolveAnilistIdFromSlug(slug, isMalSlug);
      if (resolvedId) {
        finalId = resolvedId;
      } else {
        const fallbackId = await resolveAnilistIdFromTitle(String(slug).replace(/[-_]+/g, ' '));
        if (fallbackId) {
          finalId = fallbackId;
        } else {
          return null;
        }
      }
    }

    let cachedData = null;
    if (redis) {
      try {
        cachedData = await redis.get(`info_v2:${finalId}`);
        if (cachedData) {
          const parsed = typeof cachedData === 'string' ? JSON.parse(cachedData) : cachedData;
          if (parsed) {
            return sanitizeAnilistMedia(parsed, hideAdultContent);
          }
        }
      } catch {
        await redis.del(`info_v2:${finalId}`).catch(() => {});
      }
    }

    let data = null;
    for (const delayMs of INFO_RETRY_DELAYS_MS) {
      if (delayMs > 0) {
        await wait(delayMs);
      }
      data = await AnimeInfoAnilist(finalId);
      if (data) break;
    }

    if (!data) {
      return null;
    }

    const cacheTime = data?.nextAiringEpisode?.episode ? 60 * 60 * 2 : 60 * 60 * 24 * 45;
    if (redis) {
      await redis.set(`info_v2:${finalId}`, JSON.stringify(data), "EX", cacheTime).catch(() => {});
    }

    return sanitizeAnilistMedia(data, hideAdultContent);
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
    const anilistData = aniflixData?.anilist_id
      ? await getInfo(aniflixData.anilist_id, hideAdultContent)
      : null;
    const title = anilistData?.title?.english || anilistData?.title?.romaji || aniflixData?.name || 'Anime Info';
    const description = anilistData?.description || aniflixData?.synopsis || '';
    const image = anilistData?.coverImage?.extraLarge || anilistData?.coverImage?.large || aniflixData?.poster?.[0];
    return {
      title,
      description: description?.slice(0, 180) || '',
      openGraph: {
        title,
        images: [image],
        description,
      },
      twitter: {
        card: "summary",
        title,
        description: description?.slice(0, 180),
      },
    };
  }

  const data = await getInfo(rawId, hideAdultContent);
  if (!data) {
    return { title: buildAnimeFallbackTitle(rawId, 'Anime Info') };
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
  const rawId = params.infoid[0];
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  // Detect aniflix-only route: starts with 'a' followed by a number (e.g. "a16")
  const isAniflixOnly = rawId.startsWith('a') && !isNaN(rawId.slice(1));

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const aniflixData = await getAniflixDataById(aid);
    if (!aniflixData || (hideAdultContent && isAdultContent(aniflixData))) {
      return (
        <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-6">
          <div className="max-w-xl rounded-[28px] border border-white/10 bg-white/[0.03] px-6 py-8 text-center">
            <h2 className="text-xl font-semibold text-white">Service Temporarily Unavailable</h2>
            <p className="mt-3 text-sm leading-6 text-white/60">
              We're experiencing difficulties connecting to our anime database.
              Please try again in a few minutes.
            </p>
          </div>
        </div>
      );
    }
    
    let data = null;
    if (aniflixData.anilist_id) {
      data = await getInfo(aniflixData.anilist_id, hideAdultContent);
    }

    return (
      <div className="">
        <DetailsContainer data={data} aniflixData={aniflixData} id={rawId} session={null} />
      </div>
    );
  }

  if (isNaN(rawId)) {
    const isMalSlug = String(rawId).startsWith('mal-');
    const slug = isMalSlug ? String(rawId).slice(4) : rawId;
    const resolvedId = await resolveAnilistIdFromSlug(slug, isMalSlug);
    if (resolvedId) {
      redirect(`/anime/info/${resolvedId}`);
    }
  }

  const data = await getInfo(rawId, hideAdultContent);
  let desidubData = null;
  if (data) {
    desidubData = await fetchDesiDubAnime({
      titles: [data?.title?.english, data?.title?.romaji].filter(Boolean),
      malId: data?.idMal || null,
    });
  } else if (rawId.startsWith('mal-') || isNaN(rawId)) {
    const slug = rawId.startsWith('mal-') ? rawId.slice(4) : rawId;
    desidubData = await fetchDesiDubAnime({
      titles: [slug.replace(/[-_]+/g, ' ')],
    });
  }

  if (!data && !desidubData) {
    return (
      <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-6">
        <div className="max-w-xl rounded-[28px] border border-white/10 bg-white/[0.03] px-6 py-8 text-center">
          <h2 className="text-xl font-semibold text-white">Service Temporarily Unavailable</h2>
          <p className="mt-3 text-sm leading-6 text-white/60">
            We're experiencing difficulties connecting to our anime database.
            Please try again in a few minutes.
          </p>
        </div>
      </div>
    );
  }

  const hindiMarker = desidubData
    ? {
        name: desidubData.title || null,
        jname: null,
        total_episodes: desidubData.totalEpisodes || null,
        poster: desidubData.poster ? [desidubData.poster] : [],
        banner: desidubData.banner ? [desidubData.banner] : [],
        genre: desidubData.genres || [],
        synopsis: desidubData.synopsis || null,
        _desidubData: desidubData,
      }
    : null;
  return (
    <div className="">
      <DetailsContainer data={data || null} aniflixData={hindiMarker} id={rawId} session={null} />
    </div>
  )
}

export default AnimeDetails
