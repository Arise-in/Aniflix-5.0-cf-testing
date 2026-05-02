import React from "react";
import dynamic from "next/dynamic";
import { getAniflixInfo, getWatchBundle, buildSyntheticData } from "@/lib/watchBundle";

export const runtime = 'edge';

import Navbarcomponent from "@/components/navbar/Navbar";
import { getAuthSessionEdge } from "@/lib/auth-edge";
import { headers } from "next/headers";
import { cookies } from "next/headers";
import TransitionClearSignal from "@/components/providers/TransitionClearSignal"
import { parseWatchRoute } from "@/utils/watchUrl";
import { notFound } from "next/navigation";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent, sanitizeAnilistMedia } from "@/lib/contentFilter";
import { buildAnimeFallbackData, buildAnimeFallbackTitle } from "@/lib/animeFallbackData";

import { Suspense } from "react";
import WatchSkeleton from "@/components/videoplayer/WatchSkeleton";

const WATCH_BUNDLE_RETRY_DELAYS_MS = [0, 180, 420];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const panelSkeleton = (className, height = 240) => (
  <div className={className}>
    <div
      className="w-full rounded-xl border border-white/[0.05] bg-[#0a0a0d] animate-pulse"
      style={{ minHeight: height }}
    />
  </div>
);

const WatchInfoSection = dynamic(() => import("@/components/videoplayer/WatchInfoSection"), {
  ssr: false,
  loading: () => panelSkeleton("lg:px-0 mt-0", 280),
});

const DesktopEpisodeList = dynamic(() => import("@/components/videoplayer/DesktopEpisodeList"), {
  ssr: false,
  loading: () => panelSkeleton("lg:w-[320px] xl:w-[420px]", 720),
});

const SeasonsSection = dynamic(() => import("@/components/videoplayer/SeasonsSection"), {
  ssr: false,
  loading: () => <div className="h-24 rounded-xl border border-white/[0.05] bg-[#0a0a0d] animate-pulse" />,
});

const PlayerAnimeCard = dynamic(() => import("@/components/videoplayer/PlayerAnimeCard"), {
  ssr: false,
  loading: () => <div className="h-64 rounded-xl border border-white/[0.05] bg-[#0a0a0d] animate-pulse mt-4" />,
});

const AniflixRelatedCards = dynamic(() => import("@/components/AniflixRelatedCards"), {
  ssr: false,
  loading: () => <div className="h-64 rounded-xl border border-white/[0.05] bg-[#0a0a0d] animate-pulse" />,
});

const NextAiringDate = dynamic(() => import("@/components/videoplayer/NextAiringDate"), {
  ssr: false,
  loading: () => null,
});

const PlayerComponentWithCache = dynamic(() => import("@/components/videoplayer/PlayerComponentWithCache"), {
  ssr: false,
  loading: () => (
      <div className="xl:w-[99%]" id="player-container">
      <div className="relative w-full aspect-video rounded-[8px] overflow-hidden border border-white/[0.06] bg-[#09090c]">
        <div className="absolute inset-0 bg-gradient-to-br from-[#111115] via-[#0c0c10] to-[#09090c]" />
      </div>
    </div>
  ),
});

async function getWatchBundleWithRetry(options) {
  let bundle = null;

  for (const delayMs of WATCH_BUNDLE_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await wait(delayMs);
    }

    bundle = await getWatchBundle(options);
    if (bundle?.isAniflixOnly || bundle?.anilist) {
      return bundle;
    }
  }

  return bundle;
}

function WatchUnavailableState() {
  return (
    <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-6">
      <div className="max-w-lg rounded-[28px] border border-white/10 bg-white/[0.03] px-6 py-8 text-center">
        <h2 className="text-xl font-semibold text-white">Could not load this watch page yet</h2>
        <p className="mt-3 text-sm leading-6 text-white/60">
          Episode metadata is still unavailable after retrying. Open it again in a moment.
        </p>
      </div>
    </div>
  );
}

export async function generateMetadata({ params, searchParams }) {
  const route = parseWatchRoute({
    watchSegments: params?.watchid,
    searchParams,
  });
  const rawId = route?.animeId;
  const epnum = route?.episodeNumber || 1;
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  const isAniflixOnly = rawId && rawId.startsWith('a') && !isNaN(rawId.slice(1));
  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const af = await getAniflixInfo(aid);
    if (!af || (hideAdultContent && isAdultContent(af))) {
      return { title: 'Watch Anime' };
    }
    const title = `Episode ${epnum} - ${af?.name || 'Anime'}`;
    return {
      title,
      description: af?.synopsis?.slice(0, 180) || '',
      openGraph: { title, images: [af?.poster?.[0]], description: af?.synopsis },
      twitter: { card: "summary", title, description: af?.synopsis?.slice(0, 180) },
    };
  }

  const bundle = await getWatchBundleWithRetry({
    animeId: rawId,
    episodeNumber: epnum,
    includePrefetch: false,
    includeAnimePahe: false,
  });
  const data = sanitizeAnilistMedia(
    bundle?.anilist || buildAnimeFallbackData({ id: bundle?.resolvedAnilistId || rawId, rawId }),
    hideAdultContent,
  );
  if (!data) {
    return { title: buildAnimeFallbackTitle(rawId, 'Watch Anime') };
  }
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
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  const isAniflixOnly = rawId && rawId.startsWith('a') && !isNaN(rawId.slice(1));

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const bundle = await getWatchBundleWithRetry({
      animeId: rawId,
      episodeNumber: epNum,
      includePrefetch: true,
      includeAnimePahe: true,
    });
    const af = bundle?.aniflix || await getAniflixInfo(aid);
    if (!af || (hideAdultContent && isAdultContent(af))) {
      notFound();
    }
    const data = buildSyntheticData(af);
    return (
      <div className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]">
        {/* ── Left: Player + info ── */}
        <div
          className="flex-1 min-w-0 w-full h-full relative isolate overflow-visible z-10"
          data-player-layout-root
        >
          <PlayerComponentWithCache
            id={rawId}
            epId={epId}
            provider={provider}
            epNum={epNum}
            data={data}
            episodeData={bundle?.anizipEpisodes || null}
            subdub={subdub}
            session={session}
            savedep={null}
            prefetchSeed={bundle?.prefetch || null}
          />
          <div className="lg:px-0 mt-0 relative z-[100]">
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
        <div className="lg:h-[calc(100vh-80px)] lg:flex lg:flex-col md:max-lg:w-full gap-4 mt-0 lg:mt-0 lg:shrink-0 lg:sticky lg:top-[70px]">
          <div className="hidden lg:flex lg:flex-col lg:w-[320px] xl:w-[420px] h-full overflow-y-auto scrollbar-hide gap-4 overscroll-contain" data-lenis-prevent>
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

  const bundle = await getWatchBundleWithRetry({
    animeId: rawId,
    episodeNumber: epNum,
    includePrefetch: true,
    includeAnimePahe: true,
  });
  let data = bundle?.anilist ? sanitizeAnilistMedia(bundle.anilist, hideAdultContent) : null;

  if (!data) {
    data = buildAnimeFallbackData({ id: bundle?.resolvedAnilistId || rawId, rawId });
  }

  return (
    <div className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]">
      {/* ── Left: Player + info ── */}
      <div
        className="flex-1 min-w-0 w-full h-full relative isolate overflow-visible z-10"
        data-player-layout-root
      >
        <Suspense fallback={<div className="aspect-video rounded-lg border border-white/[0.05] bg-[#0a0a0d]" />}>
          <PlayerComponentWithCache
            id={rawId}
            epId={epId}
            provider={provider}
            epNum={epNum}
            data={data}
            episodeData={bundle?.anizipEpisodes || null}
            subdub={subdub}
            session={session}
            savedep={null}
            prefetchSeed={bundle?.prefetch || null}
          />
        </Suspense>

        {data?.status === 'RELEASING' && <NextAiringDate nextAiringEpisode={data?.nextAiringEpisode} />}

        <div className="lg:px-0 mt-0 relative z-[100]">
          <Suspense fallback={<div className="h-40 w-full rounded-xl border border-white/[0.05] bg-[#0a0a0d] mt-4" />}>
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
          </Suspense>
        </div>
      </div>

      {/* ── Right: Episodes + Seasons + Recommendations ── */}
      <div className="lg:h-[calc(100vh-80px)] lg:flex lg:flex-col md:max-lg:w-full gap-8 mt-0 lg:mt-0 lg:shrink-0 lg:sticky lg:top-[70px]">
        <div className="rounded-lg hidden lg:block lg:w-[320px] xl:w-[420px] h-full overflow-y-auto scrollbar-hide overscroll-contain" data-lenis-prevent>
          <Suspense fallback={<div className="h-96 w-full rounded-xl border border-white/[0.05] bg-[#0a0a0d]" />}>
            <DesktopEpisodeList id={rawId} data={data} provider={provider} epNum={epNum} />
          </Suspense>
          <div className="mt-6"><SeasonsSection data={data} currentId={rawId} /></div>
          <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations" />
        </div>
        <div className="lg:hidden px-2 mt-2 space-y-4">
          <SeasonsSection data={data} currentId={rawId} />
          {data?.recommendations?.nodes?.length > 0 && <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations" />}
        </div>
      </div>
    </div>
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
