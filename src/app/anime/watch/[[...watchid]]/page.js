import React from "react";
import { AnimeInfoAnilist } from '@/lib/Anilistfunctions'

export const runtime = 'edge';

import NextAiringDate from "@/components/videoplayer/NextAiringDate";
import PlayerAnimeCard from "@/components/videoplayer/PlayerAnimeCard";
import Navbarcomponent from "@/components/navbar/Navbar";
import PlayerComponent from "@/components/videoplayer/PlayerComponent";
import Animecards from "@/components/CardComponent/Animecards";
import { VisualEngine } from "@/components/videoplayer/VidstackPlayer/components/AmbientCanvas";
import { createWatchEp, getEpisode } from "@/lib/EpHistoryfunctions";
import { WatchPageInfo } from "@/lib/AnilistUser";
import { getAuthSession } from "@/lib/auth";
import { redis } from '@/lib/rediscache';
import { CommentsSection } from "@/components/comments/CommentsSection";
import WatchAnimeInfo from "@/components/videoplayer/WatchAnimeInfo";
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
  
  export async function Ephistory(session, aniId, epNum){
    try {
      let savedep;
      if (session && aniId && epNum) {
        await createWatchEp(aniId, epNum, session?.user?.name || session?.user?.email);
        savedep = await getEpisode(aniId, epNum, session?.user?.name || session?.user?.email);
      }
      return savedep;
    } catch (error) {
      console.error(error);
      return null;
    }
  };

async function AnimeWatch({ params, searchParams }) {
  const session = await getAuthSession();
  const id = params.watchid?.[0] || searchParams.id;
  const epNum = params.watchid?.[1] || searchParams.ep;
  const provider = searchParams.host;
  const epId = searchParams.epid;
  const subdub = searchParams.type;
  
  const data = await getInfo(id);
  // Use data?.id as the AniList ID for history if id was a slug
  const aniId = data?.id || id;
  const savedep = await Ephistory(session, aniId, epNum);
  // console.log(savedep)
  // console.log(data)

    return (
      <>
          <Navbarcomponent />
        <div className=" w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]">
            <div className="flex-grow w-full h-full relative overflow-visible">
              <PlayerComponent id={id} epId={epId} provider={provider} epNum={epNum} data={data} subdub={subdub} session={session} savedep={savedep}/>
              <VisualEngine />
              {data?.status === 'RELEASING' &&
                  <NextAiringDate nextAiringEpisode={data?.nextAiringEpisode} />
                }
                    <div className="px-2 lg:px-0">
                      <WatchAnimeInfo data={data} epNum={epNum} epId={epId} session={session} />
                    </div>
              </div>
          <div className="h-full lg:flex lg:flex-col md:max-lg:w-full gap-8 mt-6 lg:mt-0">
            <div className="px-2 lg:px-0 lg:max-w-[280px] xl:max-w-[380px] w-full">
              <CommentsSection 
                animeId={id} 
                animeTitle={data?.title?.english || data?.title?.romaji} 
                animePoster={data?.coverImage?.large || data?.coverImage?.medium}
              />
            </div>
            <div className="rounded-lg hidden lg:block lg:max-w-[280px] xl:max-w-[380px] w-[100%] xl:overflow-y-scroll xl:overflow-x-hidden overflow-hidden scrollbar-hide overflow-y-hidden">
              <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations"/>
            </div>
          </div>

        {/* <div className="lg:hidden">
        <Animecards data={data?.relations?.edges} cardid="Related Anime"/>
        </div> */}
        {/* <div className="lg:hidden">
        <Animecards data={data?.recommendations?.nodes} cardid={"Recommendations"}/>
        </div> */}
      </div>
    </>
  );
}

export default AnimeWatch;
