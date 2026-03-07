import React from "react";
import { AnimeInfoAnilist } from '@/lib/Anilistfunctions'
import dynamic from "next/dynamic";
import { cache } from "react";

export const runtime = 'edge';

import NextAiringDate from "@/components/videoplayer/NextAiringDate";
import PlayerAnimeCard from "@/components/videoplayer/PlayerAnimeCard";
import Navbarcomponent from "@/components/navbar/Navbar";
import { getAuthSessionEdge } from "@/lib/auth-edge";
import { headers } from "next/headers";
import { redis } from '@/lib/rediscache';
import { getRandomServer } from '@/utils/serverConfig'
import WatchInfoSection from "@/components/videoplayer/WatchInfoSection"
import SeasonsSection from "@/components/videoplayer/SeasonsSection"
import DesktopEpisodeList from "@/components/videoplayer/DesktopEpisodeList"
import AniflixRelatedCards from "@/components/AniflixRelatedCards"
import TransitionClearSignal from "@/components/providers/TransitionClearSignal"
import { parseWatchRoute } from "@/utils/watchUrl";

import { Suspense } from "react";
import WatchSkeleton from "@/components/videoplayer/WatchSkeleton";

const PlayerComponentWithCache = dynamic(() => import("@/components/videoplayer/PlayerComponentWithCache"), {
  ssr: false,
  loading: () => (
    <div className="xl:w-[99%]" id="player-container">
      <div className="relative w-full aspect-video rounded-[8px] overflow-hidden bg-black shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
        <div className="absolute inset-0 bg-gradient-to-br from-[#121212] via-[#0b0b0f] to-[#151520] animate-pulse" />
      </div>
    </div>
  ),
});

// Fetch AniZip episode metadata with Redis cache (24h TTL)
const getAnizipEpisodes = cache(async (anilistId) => {
  if (!anilistId) return [];
  const cacheKey = `anizip:${anilistId}`;
  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    }
    const url = `https://api.ani.zip/mappings?anilist_id=${anilistId}`;
    const resp = await fetch(url, { next: { revalidate: 86400 } });
    if (!resp.ok) return [];
    const json = await resp.json();
    const episodes = json.episodes ? Object.values(json.episodes) : [];
    if (redis && episodes.length > 0) {
      await redis.set(cacheKey, JSON.stringify(episodes), "EX", 60 * 60 * 24);
    }
    return episodes;
  } catch {
    return [];
  }
});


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

const getInfo = cache(async (id) => {
  try {
    let finalId = id;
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
});

/**
 * Build a synthetic AniList-shaped data object from raw ADATA.
 * Mirrors buildSyntheticData in DetailsContainer.js.
 */
function buildSyntheticData(af) {
  if (!af) return null;
  return {
    id: `a${af.aid}`,
    title: {
      romaji: af.name || '',
      english: af.name || '',
      native: af.jname || '',
    },
    description: af.synopsis || '',
    coverImage: {
      extraLarge: af.poster?.[0] || null,
      large: af.poster?.[0] || null,
    },
    bannerImage: af.banner?.[0] || null,
    genres: Array.isArray(af.genre) ? af.genre : [],
    episodes: af.total_episodes || null,
    status: af.status ? af.status.toUpperCase() : null,
    format: af.type || null,
    studios: { nodes: af.studio ? [{ name: af.studio }] : [] },
    trailer: null,
    averageScore: af.imdb_rating ? Math.round(parseFloat(af.imdb_rating) * 10) : null,
    source: null,
    season: null,
    seasonYear: null,
    duration: null,
    popularity: null,
    countryOfOrigin: null,
    startDate: { year: null, month: null, day: null },
    endDate: { year: null, month: null, day: null },
    nextAiringEpisode: null,
    airing: af.airing || false,
    characters: { edges: [] },
    relations: { edges: [] },
    recommendations: { nodes: [] },
    _isAniflixOnly: true,
    _aniflixData: af,
  };
}

/**
 * Fetch Aniflix record by aid from the /api/aniflix/info route.
 * Edge-compatible (no direct Node imports).
 */
async function getAniflixInfo(aid) {
  try {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
    const resp = await fetch(`${siteUrl}/api/aniflix/info?aid=${aid}`, {
      next: { revalidate: 21600 },
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    return json?.anime || null;
  } catch (e) {
    console.error('[watch page] getAniflixInfo error:', e.message);
    return null;
  }
}

export async function generateMetadata({ params, searchParams }) {
  const route = parseWatchRoute({
    watchSegments: params?.watchid,
    searchParams,
  });
  const rawId = route?.animeId;
  const epnum = route?.episodeNumber || 1;

  const isAniflixOnly = rawId && rawId.startsWith('a') && !isNaN(rawId.slice(1));
  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const af = await getAniflixInfo(aid);
    const title = `Episode ${epnum} - ${af?.name || 'Anime'}`;
    return {
      title,
      description: af?.synopsis?.slice(0, 180) || '',
      openGraph: { title, images: [af?.poster?.[0]], description: af?.synopsis },
      twitter: { card: "summary", title, description: af?.synopsis?.slice(0, 180) },
    };
  }

  const data = await getInfo(rawId);
  const title = "Episode " + epnum + ' - ' + (data?.title?.english || data?.title?.romaji || 'Loading...');

  return {
    title: title,
    description: data?.description?.slice(0, 180),
    openGraph: {
      title: title,
      images: [data?.coverImage?.extraLarge],
      description: data?.description,
    },
    twitter: {
      card: "summary",
      title: title,
      description: data?.description?.slice(0, 180),
    },
  }
}

export async function generateViewport({ params, searchParams }) {
  return {
    themeColor: '#000000',
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
  }
}

async function AnimeWatchContent({ params, searchParams, session }) {
  const route = parseWatchRoute({
    watchSegments: params?.watchid,
    searchParams,
  });
  const rawId = route?.animeId;
  const epNum = route?.episodeNumber || 1;
  const provider = route?.provider;
  const epId = route?.episodeId;
  const subdub = route?.type;

  const isAniflixOnly = rawId && rawId.startsWith('a') && !isNaN(rawId.slice(1));

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const af = await getAniflixInfo(aid);
    const data = buildSyntheticData(af);

    return (
      <div className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]">
        {/* ── Left: Player + info ── */}
        <div className="flex-1 min-w-0 w-full h-full relative overflow-visible">
          <PlayerComponentWithCache
            id={rawId}
            epId={epId}
            provider={provider}
            epNum={epNum}
            data={data}
            episodeData={null}
            subdub={subdub}
            session={session}
            savedep={null}
          />
          <div className="lg:px-0 mt-0">
            <WatchInfoSection
              data={data}
              epNum={epNum}
              epId={epId}
              session={session}
              animeId={rawId}
              provider={provider}
              initialEpTitle={null}
              initialEpDesc={null}
            />
          </div>
        </div>

        {/* ── Right: Episode list + Related/Similar ── */}
        <div className="h-full lg:flex lg:flex-col md:max-lg:w-full gap-4 mt-0 lg:mt-0 lg:shrink-0">
          <div className="hidden lg:flex lg:flex-col lg:w-[320px] xl:w-[420px] h-full xl:overflow-y-scroll xl:overflow-x-hidden scrollbar-hide gap-4">
            <DesktopEpisodeList id={rawId} data={data} provider={provider} epNum={epNum} />
            <div className="px-1">
              <AniflixRelatedCards aid={aid} section="related" title="Related Anime" />
              <AniflixRelatedCards aid={aid} section="similar" title="Similar Anime" />
            </div>
          </div>
          <div className="lg:hidden px-2 mt-2 space-y-4">
            <AniflixRelatedCards aid={aid} section="related" title="Related Anime" />
            <AniflixRelatedCards aid={aid} section="similar" title="Similar Anime" />
          </div>
        </div>
      </div>
    );
  }

  // Standard flow
  const id = rawId;
  const data = await getInfo(id);

  return (
    <div className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]">
      {/* ── Left: Player + info ── */}
      <div className="flex-1 min-w-0 w-full h-full relative overflow-visible">
        <Suspense fallback={<div className="aspect-video bg-black/20 animate-pulse rounded-lg" />}>
          <WatchPlayerSection id={id} epId={epId} provider={provider} epNum={epNum} data={data} subdub={subdub} session={session} />
        </Suspense>

        {data?.status === 'RELEASING' && <NextAiringDate nextAiringEpisode={data?.nextAiringEpisode} />}

        <div className="lg:px-0 mt-0">
          <Suspense fallback={<div className="h-40 w-full bg-white/5 animate-pulse rounded-xl mt-4" />}>
            <WatchMetadataSection data={data} epNum={epNum} epId={epId} session={session} id={id} provider={provider} />
          </Suspense>
        </div>
      </div>

      {/* ── Right: Episodes + Seasons + Recommendations ── */}
      <div className="h-full lg:flex lg:flex-col md:max-lg:w-full gap-8 mt-0 lg:mt-0 lg:shrink-0">
        <div className="rounded-lg hidden lg:block lg:w-[320px] xl:w-[420px] xl:overflow-y-scroll xl:overflow-x-hidden overflow-hidden scrollbar-hide overflow-y-hidden">
          <Suspense fallback={<div className="h-96 w-full bg-white/5 animate-pulse rounded-xl" />}>
            <DesktopEpisodeList id={id} data={data} provider={provider} epNum={epNum} />
          </Suspense>
          <div className="mt-6"><SeasonsSection data={data} currentId={id} /></div>
          <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations" />
        </div>
        <div className="lg:hidden px-2 mt-2 space-y-4">
          <SeasonsSection data={data} currentId={id} />
          {data?.recommendations?.nodes?.length > 0 && <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations" />}
        </div>
      </div>
    </div>
  );
}

async function WatchPlayerSection({ id, epId, provider, epNum, data, subdub, session }) {
  const anizipEpisodes = await getAnizipEpisodes(id);
  return <PlayerComponentWithCache id={id} epId={epId} provider={provider} epNum={epNum} data={data} episodeData={anizipEpisodes} subdub={subdub} session={session} savedep={null} />;
}

async function WatchMetadataSection({ data, epNum, epId, session, id, provider }) {
  const anizipEpisodes = await getAnizipEpisodes(id);
  const currentAnizipEp = anizipEpisodes.find((e) => String(e.episode || e.number) === String(epNum));
  const initialEpTitle = currentAnizipEp?.title?.en || currentAnizipEp?.title?.['x-jat'] || null;
  const initialEpDesc = currentAnizipEp?.overview || currentAnizipEp?.description || currentAnizipEp?.summary || null;

  return (
    <WatchInfoSection
      data={data}
      epNum={epNum}
      epId={epId}
      session={session}
      animeId={id}
      provider={provider}
      initialEpTitle={initialEpTitle}
      initialEpDesc={initialEpDesc}
    />
  );
}

export default async function AnimeWatch({ params, searchParams }) {
  const reqHeaders = headers();
  const sessionPromise = getAuthSessionEdge({ headers: reqHeaders });

  return (
    <>
      <TransitionClearSignal />
      <Navbarcomponent />
      <Suspense fallback={<WatchSkeleton />}>
        <AnimeWatchContentWrapper params={params} searchParams={searchParams} sessionPromise={sessionPromise} />
      </Suspense>
    </>
  );
}

async function AnimeWatchContentWrapper({ params, searchParams, sessionPromise }) {
  const session = await sessionPromise;
  return <AnimeWatchContent params={params} searchParams={searchParams} session={session} />;
}
