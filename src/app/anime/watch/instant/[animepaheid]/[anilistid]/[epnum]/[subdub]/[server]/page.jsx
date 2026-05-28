import React from "react";
import dynamic from "next/dynamic";
import { getAniflixInfo, getWatchBundle, buildSyntheticData } from "@/lib/watchBundle";

export const runtime = 'edge';
export const dynamicParams = true;
export const revalidate = 0;

import { cookies } from "next/headers";
import TransitionClearSignal from "@/components/providers/TransitionClearSignal"
import { notFound } from "next/navigation";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent, sanitizeAnilistMedia } from "@/lib/contentFilter";
import { buildAnimeFallbackData } from "@/lib/animeFallbackData";

import { Suspense } from "react";
import WatchSkeleton from "@/components/videoplayer/WatchSkeleton";
import Skeleton from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';

const panelSkeleton = (className, height = 240) => (
  <Skeleton className={`w-full rounded-xl border border-white/[0.05] ${className}`} height={height} />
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
});

const PlayerComponentWithCache = dynamic(() => import("@/components/videoplayer/PlayerComponent"), {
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
  const WATCH_BUNDLE_RETRY_DELAYS_MS = [0, 180, 420];

  for (const delayMs of WATCH_BUNDLE_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    bundle = await getWatchBundle(options);
    if (bundle?.isAniflixOnly || bundle?.anilist) {
      return bundle;
    }
  }
  return bundle;
}

async function InstantWatchContent({ params }) {
  const { animepaheid, anilistid, epnum, subdub, server } = params;

  const rawId = anilistid;
  const epNum = epnum || 1;
  const provider = server;
  const subdubTrack = subdub;
  const hideAdultContent = cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  const isAniflixOnly = rawId && rawId.startsWith('a') && !isNaN(rawId.slice(1));

  let data = null;
  let bundle = null;
  let resolvedAnilistId = null;

  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    bundle = await getWatchBundleWithRetry({
      animeId: rawId,
      episodeNumber: epNum,
      includePrefetch: true,
      includeAnimePahe: true,
    });
    const af = bundle?.aniflix || await getAniflixInfo(aid);
    if (!af || (hideAdultContent && isAdultContent(af))) {
      notFound();
    }
    data = sanitizeAnilistMedia(bundle?.anilist, hideAdultContent) || buildSyntheticData(af);
    resolvedAnilistId = Number(bundle?.resolvedAnilistId || af?.anilist_id || data?.id);
  } else {
    bundle = await getWatchBundleWithRetry({
      animeId: rawId,
      episodeNumber: epNum,
      includePrefetch: true,
      includeAnimePahe: true,
    });
    data = bundle?.anilist ? sanitizeAnilistMedia(bundle.anilist, hideAdultContent) : null;

    if (!data) {
      data = buildAnimeFallbackData({ id: bundle?.resolvedAnilistId || rawId, rawId });
    }
    resolvedAnilistId = Number(bundle?.resolvedAnilistId || data?.id || rawId);
  }

  const hasAnilistId = Number.isFinite(resolvedAnilistId) && resolvedAnilistId > 0;

  return (
    <>
      {/* The Ghost Mask (URL Rewrite) */}
      <script
        dangerouslySetInnerHTML={{
          __html: `
            if (typeof window !== 'undefined') {
              const cleanUrl = '/anime/watch/' + encodeURIComponent('${anilistid}') + '/' + encodeURIComponent('${epnum}') + '/' + encodeURIComponent('${subdub}') + '/' + encodeURIComponent('${server}');
              window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
            }
          `,
        }}
      />
      <div className="w-full flex flex-col lg:flex-row px-[10px] lg:gap-[10px] mt-[70px]">
        {/* ── Left: Player + info ── */}
        <div
          className="flex-1 min-w-0 w-full h-full relative isolate overflow-visible z-10"
          data-player-layout-root
        >
          <PlayerComponentWithCache
            id={rawId}
            epId={null} // no ep id for instant router
            animepaheid={animepaheid}
            provider={provider}
            epNum={epNum}
            data={data}
            episodeData={bundle?.anizipEpisodes || null}
            subdub={subdubTrack}
            session={null}
            savedep={null}
            prefetchSeed={bundle?.prefetch || null}
            directStreamData={null}
          />
          <div className="lg:px-0 mt-0 relative">
            <WatchInfoSection
              data={data}
              epNum={epNum}
              epId={null}
              session={null}
              animeId={rawId}
              provider={provider}
              initialEpTitle={null}
              initialEpDesc={null}
            />
          </div>
        </div>

        {/* ── Right: Sidebar Discovery ── */}
        <aside className="hidden lg:block lg:w-[320px] xl:w-[420px] lg:shrink-0">
          <div className="h-auto px-2 pb-10">
            <DesktopEpisodeList id={rawId} data={data} provider={provider} epNum={epNum} />
          </div>

          <div className="flex flex-col gap-10 w-full px-2 mt-8 pb-20">
            {hasAnilistId ? (
              <>
                <SeasonsSection data={data} currentId={resolvedAnilistId} />
                <PlayerAnimeCard data={data?.recommendations?.nodes || []} id="Recommendations" animeId={String(resolvedAnilistId)} />
              </>
            ) : (
              <>
                <AniflixRelatedCards aid={isAniflixOnly ? parseInt(rawId.slice(1), 10) : resolvedAnilistId} section="related" title="Related Anime" />
                <AniflixRelatedCards aid={isAniflixOnly ? parseInt(rawId.slice(1), 10) : resolvedAnilistId} section="similar" title="Similar Anime" />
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
              <AniflixRelatedCards aid={isAniflixOnly ? parseInt(rawId.slice(1), 10) : resolvedAnilistId} section="related" title="Related Anime" />
              <AniflixRelatedCards aid={isAniflixOnly ? parseInt(rawId.slice(1), 10) : resolvedAnilistId} section="similar" title="Similar Anime" />
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default async function InstantWatch({ params }) {
  return (
    <>
      <TransitionClearSignal />
      <Suspense fallback={<WatchSkeleton />}>
        <InstantWatchContent params={params} />
      </Suspense>
    </>
  );
}
