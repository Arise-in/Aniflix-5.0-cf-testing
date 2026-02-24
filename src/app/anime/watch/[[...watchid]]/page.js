import React from "react";
import { AnimeInfoAnilist } from '@/lib/Anilistfunctions'
import dynamic from "next/dynamic";

export const runtime = 'edge';

import NextAiringDate from "@/components/videoplayer/NextAiringDate";
import PlayerAnimeCard from "@/components/videoplayer/PlayerAnimeCard";
import Navbarcomponent from "@/components/navbar/Navbar";
import { VisualEngine } from "@/components/videoplayer/VidstackPlayer/components/AmbientCanvas";
import { getAuthSessionEdge } from "@/lib/auth-edge";
import { headers } from "next/headers";
import { redis } from '@/lib/rediscache';
import { getRandomServer } from '@/utils/serverConfig'
import WatchInfoSection from "@/components/videoplayer/WatchInfoSection"
import SeasonsSection from "@/components/videoplayer/SeasonsSection"
import DesktopEpisodeList from "@/components/videoplayer/DesktopEpisodeList"

const PlayerComponent = dynamic(() => import("@/components/videoplayer/PlayerComponent"), { ssr: false });

// Fetch AniZip episode metadata with Redis cache (24h TTL)
async function getAnizipEpisodes(anilistId) {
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
}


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
  
  export async function generateMetadata({ params, searchParams }) {
    const id = params.watchid?.[0] || searchParams?.id;
    const epnum = params.watchid?.[1] || searchParams?.ep;
    const data = await getInfo(id);
  
    const title = "Episode " + epnum + ' - ' + (data?.title?.english || data?.title?.romaji || 'Loading...');
  
    return {
      title: title,
      description: data?.description?.slice(0,180),
      openGraph: {
        title: title,
        images: [data?.coverImage?.extraLarge],
        description: data?.description,
      },
      twitter: {
        card: "summary",
        title: title,
        description: data?.description?.slice(0,180),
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

async function AnimeWatch({ params, searchParams }) {
  const reqHeaders = headers();
  const session = await getAuthSessionEdge({ headers: reqHeaders });
  const id = params.watchid?.[0] || searchParams.id;
  const epNum = params.watchid?.[1] || searchParams.ep;
  const provider = searchParams.host;
  const epId = searchParams.epid;
  const subdub = searchParams.type;
  
  // Fetch AniList info and AniZip episodes in parallel
  const [data, anizipEpisodes] = await Promise.all([
    getInfo(id),
    getAnizipEpisodes(id),
  ]);

  // Find current episode from AniZip immediately (server-side)
  const currentAnizipEp = anizipEpisodes.find(
    (e) => String(e.episode || e.number) === String(epNum)
  );
  const initialEpTitle = currentAnizipEp?.title?.en || currentAnizipEp?.title?.['x-jat'] || null;
  const initialEpDesc = currentAnizipEp?.overview || currentAnizipEp?.description || currentAnizipEp?.summary || null;

  const savedep = null;

    return (
      <>
          <Navbarcomponent />
          <div className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]">
              {/* ── Left: Player + info + comments ── */}
              <div className="flex-1 min-w-0 w-full h-full relative overflow-visible">
                <PlayerComponent id={id} epId={epId} provider={provider} epNum={epNum} data={data} subdub={subdub} session={session} savedep={savedep}/>
                <VisualEngine />
                {data?.status === 'RELEASING' &&
                    <NextAiringDate nextAiringEpisode={data?.nextAiringEpisode} />
                }

                  <div className="lg:px-0 mt-0">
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
                  </div>
              </div>

              {/* ── Right: Episodes (desktop) + Seasons + Recommendations ── */}
                <div className="h-full lg:flex lg:flex-col md:max-lg:w-full gap-8 mt-0 lg:mt-0 lg:shrink-0">
                  {/* Desktop sidebar */}
                  <div className="rounded-lg hidden lg:block lg:w-[320px] xl:w-[420px] xl:overflow-y-scroll xl:overflow-x-hidden overflow-hidden scrollbar-hide overflow-y-hidden">
                    <DesktopEpisodeList id={id} data={data} provider={provider} epNum={epNum} />
                    <SeasonsSection data={data} currentId={id} />
                    <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations"/>
                  </div>
                  {/* Mobile: show below the player/info section */}
                  <div className="lg:hidden px-2 mt-2 space-y-4">
                    <SeasonsSection data={data} currentId={id} />
                    {data?.recommendations?.nodes?.length > 0 && (
                      <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations"/>
                    )}
                  </div>
                </div>
          </div>
      </>
  );
}

export default AnimeWatch;
