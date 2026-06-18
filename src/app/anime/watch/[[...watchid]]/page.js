import React from "react";
import dynamic from "next/dynamic";
import { getAniflixInfo, getWatchBundle, buildSyntheticData } from "@/lib/watchBundle";

export const runtime = 'edge';

import { cookies } from "next/headers";
import TransitionClearSignal from "@/components/providers/TransitionClearSignal"
import { parseWatchRoute } from "@/utils/watchUrl";
import { notFound } from "next/navigation";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent, sanitizeAnilistMedia } from "@/lib/contentFilter";
import { buildAnimeFallbackData, buildAnimeFallbackTitle } from "@/lib/animeFallbackData";

import { Suspense } from "react";
import BrandBufferLoader from "@/components/BrandBufferLoader";
import WatchClientWrapper from "@/components/videoplayer/WatchClientWrapper";
;
;

const WATCH_BUNDLE_RETRY_DELAYS_MS = [0, 180, 420];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const panelSkeleton = (className, height = 240) => (
  <div className={`w-full rounded-xl border border-white/[0.05] ${className} skel`} style={{ height }} />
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
  loading: () => <div className="h-24 rounded-xl border border-white/[0.05] bg-[#0a0a0d] skel" />,
});

const PlayerAnimeCard = dynamic(() => import("@/components/videoplayer/PlayerAnimeCard"), {
  ssr: false,
  loading: () => <div className="h-64 rounded-xl border border-white/[0.05] bg-[#0a0a0d] skel mt-4" />,
});

const AniflixRelatedCards = dynamic(() => import("@/components/AniflixRelatedCards"), {
  ssr: false,
  loading: () => <div className="h-64 rounded-xl border border-white/[0.05] bg-[#0a0a0d] skel" />,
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

async function AnimeWatchContent({ params, searchParams }) {
  const route = parseWatchRoute({
    watchSegments: params?.watchid,
    searchParams,
  });
  const rawId = route?.animeId;
  const epNum = route?.episodeNumber || 1;
  const provider = route?.provider;
  const epId = route?.episodeId;
  const subdub = route?.type;
  const isInstant = route?.isInstant || false;
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  const isAniflixOnly = rawId && rawId.startsWith('a') && !isNaN(rawId.slice(1));

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const bundle = await getWatchBundleWithRetry({
      animeId: rawId,
      episodeNumber: epNum,
      includePrefetch: !isInstant,
    });
    const af = bundle?.aniflix || await getAniflixInfo(aid);
    if (!af || (hideAdultContent && isAdultContent(af))) {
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
    const data = sanitizeAnilistMedia(bundle?.anilist, hideAdultContent) || buildSyntheticData(af);
    const resolvedAnilistId = Number(bundle?.resolvedAnilistId || af?.anilist_id || data?.id);
    const hasAnilistId = Number.isFinite(resolvedAnilistId) && resolvedAnilistId > 0;
    const relationData = data?.relations?.edges || [];
    return (
      <WatchClientWrapper>
        <div className="w-full flex flex-col lg:flex-row px-[10px] lg:gap-[10px] mt-[70px]">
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
              session={null}
              savedep={null}
              prefetchSeed={bundle?.prefetch || null}
              isInstant={isInstant}
            />
            <div className="lg:px-0 mt-0 relative z-20">
              <WatchInfoSection
                data={data}
                epNum={epNum}
                epId={epId}
                session={null}
                animeId={rawId}
                provider={provider}
                initialEpTitle={null}
                initialEpDesc={null}
                initialAnizipEpisodes={bundle?.anizipEpisodes || null}
              />
            </div>
          </div>

          {/* ── Right: Sidebar Discovery ── */}
          <aside className="hidden lg:block lg:w-[320px] xl:w-[420px] lg:shrink-0">
            <div className="h-auto px-2 pb-10">
              <DesktopEpisodeList
                id={rawId}
                data={data}
                provider={provider}
                epNum={epNum}
                initialAnizipEpisodes={bundle?.anizipEpisodes || null}
              />
            </div>

            <div className="flex flex-col gap-10 w-full px-2 mt-8 pb-20">
              {hasAnilistId ? (
                <>
                  <SeasonsSection data={data} currentId={resolvedAnilistId} />
                  <PlayerAnimeCard data={data?.recommendations?.nodes || []} id="Recommendations" animeId={String(resolvedAnilistId)} />
                </>
              ) : (
                <>
                  <AniflixRelatedCards aid={aid} section="related" title="Related Anime" />
                  <AniflixRelatedCards aid={aid} section="similar" title="Similar Anime" />
                </>
              )}
            </div>
          </aside>
        </div>

        {/* Bottom Discovery (Mobile Only) */}
        <div className="mt-8 pb-12 lg:hidden">
          <div className="w-full px-[10px] space-y-8">
            {hasAnilistId ? (
              <>
                <div className="lg:hidden">
                  <SeasonsSection data={data} currentId={resolvedAnilistId} />
                </div>
                <PlayerAnimeCard data={data?.recommendations?.nodes || []} id="Recommendations" animeId={String(resolvedAnilistId)} />
              </>
            ) : (
              <>
                <AniflixRelatedCards aid={aid} section="related" title="Related Anime" />
                <AniflixRelatedCards aid={aid} section="similar" title="Similar Anime" />
              </>
            )}
          </div>
        </div>
      </WatchClientWrapper>
    );
  }

  const bundle = await getWatchBundleWithRetry({
    animeId: rawId,
    episodeNumber: epNum,
    includePrefetch: !isInstant,
  });
  let data = bundle?.anilist ? sanitizeAnilistMedia(bundle.anilist, hideAdultContent) : null;

  if (!data) {
    data = buildAnimeFallbackData({ id: bundle?.resolvedAnilistId || rawId, rawId });
  }

  return (
    <WatchClientWrapper>
      <div className="w-full flex flex-col lg:flex-row px-[10px] lg:gap-[10px] mt-[70px]">
        {/* ── Left: Player + info ── */}
        <div
          className="flex-1 min-w-0 w-full h-full relative isolate overflow-visible z-10"
          data-player-layout-root
        >
          <Suspense fallback={<div className="aspect-video rounded-lg border border-white/[0.05] skel" />}>
            <PlayerComponentWithCache
              id={rawId}
              epId={epId}
              provider={provider}
              epNum={epNum}
              data={data}
              episodeData={bundle?.anizipEpisodes || null}
              subdub={subdub}
              session={null}
              savedep={null}
              prefetchSeed={bundle?.prefetch || null}
              isInstant={isInstant}
            />
          </Suspense>

          {data?.status === 'RELEASING' && <NextAiringDate nextAiringEpisode={data?.nextAiringEpisode} />}

          <div className="lg:px-0 mt-0 relative z-20">
            <Suspense fallback={<div style={{ height: 160 }} className="w-full rounded-xl border border-white/[0.05] mt-4 skel" />}>
              <WatchInfoSection
                data={data}
                epNum={epNum}
                epId={epId}
                session={null}
                animeId={rawId}
                provider={provider}
                initialEpTitle={null}
                initialEpDesc={null}
                initialAnizipEpisodes={bundle?.anizipEpisodes || null}
              />
            </Suspense>
          </div>
        </div>

        {/* ── Right: Sidebar Discovery ── */}
        <aside className="hidden lg:block lg:w-[320px] xl:w-[420px] lg:shrink-0">
          <div className="h-auto px-2 pb-10">
            <DesktopEpisodeList
              id={rawId}
              data={data}
              provider={provider}
              epNum={epNum}
              initialAnizipEpisodes={bundle?.anizipEpisodes || null}
            />
          </div>

          <div className="flex flex-col gap-10 w-full px-2 mt-8 pb-20">
            <SeasonsSection data={data} currentId={rawId} />
            <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations" animeId={rawId} />
          </div>
        </aside>
      </div>

      {/* Bottom Discovery (Mobile Only) */}
      <div className="mt-8 pb-12 lg:hidden">
        <div className="w-full px-[10px] space-y-8">
          <PlayerAnimeCard data={data?.recommendations?.nodes} id="Recommendations" animeId={rawId} />
        </div>
      </div>
    </WatchClientWrapper>
  );
}

export default async function AnimeWatch({ params, searchParams }) {
  return (
    <>
      <TransitionClearSignal />
      <Suspense fallback={<BrandBufferLoader label="Loading watch page" />}>
        <AnimeWatchContent params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
