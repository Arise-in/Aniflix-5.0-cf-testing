"use client";

import React, { useEffect, useState, useMemo } from 'react';
import { usePlaybackCache } from '@/lib/store';
import { notFound, useRouter } from 'next/navigation';
import PlayerComponentWithCache from '@/components/videoplayer/PlayerComponentWithCache';
import WatchInfoSection from '@/components/videoplayer/WatchInfoSection';
import DesktopEpisodeList from '@/components/videoplayer/DesktopEpisodeList';
import SeasonsSection from '@/components/videoplayer/SeasonsSection';
import PlayerAnimeCard from '@/components/videoplayer/PlayerAnimeCard';
import { buildWatchUrl } from '@/utils/watchUrl';

export const runtime = 'edge';

export default function DirectWatchPage({ params }) {
    const { hash } = params;
    const cacheData = usePlaybackCache((state) => state.getPrefetchCache(hash));
    const router = useRouter();

    const animeId = cacheData?.animeId;
    const ep = cacheData?.ep;
    const audio = cacheData?.audio;
    const server = cacheData?.server;
    const prefetchData = cacheData?.prefetchData;

    useEffect(() => {
        if (!cacheData) {
            router.push('/anime/watch');
        }
    }, [cacheData, router]);

    // Ghost Mask: Update URL without re-rendering
    useEffect(() => {
        if (!cacheData) return;
        const timeoutId = setTimeout(() => {
            const cleanUrl = buildWatchUrl({
                animeId,
                episodeNumber: ep,
                type: audio,
                server: server
            });
            try {
                window.history.replaceState(
                    { ...window.history.state, as: cleanUrl, url: cleanUrl },
                    '',
                    cleanUrl
                );
            } catch (err) {
                console.warn('History replaceState failed:', err);
            }
        }, 1500);

        return () => clearTimeout(timeoutId);
    }, [cacheData, animeId, ep, audio, server]);

    // Construct mock data payload for child components so they don't break
    const data = useMemo(() => {
        if (!cacheData) return {};
        return {
            id: animeId,
            title: prefetchData?.match?.name ? { english: prefetchData.match.name } : { english: "Loading..." },
            status: "RELEASING",
        };
    }, [cacheData, animeId, prefetchData]);

    if (!cacheData) {
        return (
            <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-6">
                <div className="max-w-lg rounded-[28px] border border-white/10 bg-white/[0.03] px-6 py-8 text-center">
                    <h2 className="text-xl font-semibold text-white">Direct Stream Unavailable</h2>
                    <p className="mt-3 text-sm leading-6 text-white/60">
                        The playback session could not be found or has expired. Redirecting...
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full flex flex-col lg:flex-row px-[10px] lg:gap-[10px] mt-[70px]">
            {/* Left: Player + info */}
            <div className="flex-1 min-w-0 w-full h-full relative isolate overflow-visible z-10" data-player-layout-root>
                <PlayerComponentWithCache
                    id={animeId}
                    epNum={ep}
                    provider={server}
                    subdub={audio}
                    data={data}
                    directStreamData={prefetchData}
                />

                <div className="lg:px-0 mt-0 relative">
                    <WatchInfoSection
                        data={data}
                        epNum={ep}
                        animeId={animeId}
                        provider={server}
                    />
                </div>
            </div>

            {/* Right: Sidebar Discovery */}
            <aside className="hidden lg:block lg:w-[320px] xl:w-[420px] lg:shrink-0">
                <div className="h-auto px-2 pb-10">
                    <DesktopEpisodeList id={animeId} data={data} provider={server} epNum={ep} />
                </div>
            </aside>
        </div>
    );
}
