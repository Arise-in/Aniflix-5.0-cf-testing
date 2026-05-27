"use client";
export const runtime = 'edge';

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import PlayerComponent from '@/components/videoplayer/PlayerComponent';
import { useWatchRoute, useTitle } from '@/lib/store';
import BrandSpinner from '@/components/BrandSpinner';
import WatchDiscoveryPane from '@/components/videoplayer/WatchDiscoveryPane';
import WatchInfoSection from '@/components/videoplayer/WatchInfoSection';

export default function InstantWatchPage() {
    const params = useParams();
    const router = useRouter();
    const { animepaheid, anilistid, epnum, subdub, server } = params;
    const [isMasked, setIsMasked] = useState(false);
    const [data, setData] = useState(null);

    useEffect(() => {
        // Set basic data needed to mount player initially, without standard fetch
        setData({
            id: Number(anilistid),
            title: {
                english: 'Loading...',
                romaji: 'Loading...',
                native: 'Loading...',
            },
            status: 'RELEASING',
            description: '',
            episodes: Number(epnum),
            bannerImage: null,
            coverImage: { extraLarge: null, large: null, medium: null },
            genres: [],
            isAdult: false,
            averageScore: 0,
            nextAiringEpisode: null,
        });

        // Push initial watch route config to Zustand to bypass fetching loops
        useWatchRoute.setState({
            watchRoute: {
                animeId: Number(anilistid),
                epNum: epnum,
                epId: null,
                type: subdub,
                server: server,
                hint: {
                    type: 'animepahe',
                    ids: { animeId: animepaheid, episodeId: null },
                }
            }
        });

        // The Ghost Mask
        const cleanUrl = `/anime/watch/${anilistid}/${epnum}/${subdub}/${server}`;
        window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
        setIsMasked(true);

        // We will fetch full Anilist data async in the background for info section
        fetch(`https://graphql.anilist.co`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            body: JSON.stringify({
                query: `query ($id: Int) { Media (id: $id) { id title { romaji english native } bannerImage coverImage { extraLarge large medium } description status episodes genres isAdult averageScore nextAiringEpisode { airingAt timeUntilAiring episode } } }`,
                variables: { id: Number(anilistid) }
            })
        })
        .then(res => res.json())
        .then(json => {
            if (json.data?.Media) {
                setData(json.data.Media);
                useTitle.setState({ title: json.data.Media.title });
            }
        })
        .catch(console.error);

    }, [animepaheid, anilistid, epnum, subdub, server]);

    if (!isMasked || !data) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen pt-20">
                <BrandSpinner size={60} />
                <p className="mt-4 text-white/70 animate-pulse">Initializing Instant Route...</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen pt-[70px] lg:pt-[80px] bg-background">
            <div className="max-w-[2000px] mx-auto">
                <div className="flex flex-col lg:flex-row gap-6 p-4 lg:p-6">
                    {/* Main Content Area */}
                    <div className="flex-1 min-w-0 flex flex-col gap-6">
                        {/* Player Container */}
                        <div className="w-full relative aspect-video bg-black/90 rounded-xl overflow-hidden ring-1 ring-white/5 shadow-2xl">
                            <PlayerComponent
                                id={anilistid}
                                epNum={epnum}
                                epId={null}
                                isAdult={data.isAdult}
                                data={data}
                                serverName={server}
                                routeTypeParam={subdub}
                                manualHindiServer={null}
                                prefetchSeed={{}}
                            />
                        </div>

                        {/* Desktop Only: Watch Info Below Player */}
                        <div className="hidden lg:block">
                            <WatchInfoSection
                                id={anilistid}
                                initialData={data}
                            />
                        </div>
                    </div>

                    {/* Right Sidebar */}
                    <div className="w-full lg:w-[400px] xl:w-[450px] shrink-0 flex flex-col gap-6">
                        <WatchDiscoveryPane currentAnimeId={anilistid} />
                    </div>
                </div>

                {/* Mobile Only: Watch Info Below Everything */}
                <div className="block lg:hidden p-4">
                    <WatchInfoSection
                        id={anilistid}
                        initialData={data}
                    />
                </div>
            </div>
        </div>
    );
}
