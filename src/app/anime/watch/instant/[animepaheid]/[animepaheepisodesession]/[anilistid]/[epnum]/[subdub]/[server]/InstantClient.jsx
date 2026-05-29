"use client"
import React, { useEffect, useState } from 'react';
import { PlayerComponentWithCache } from '@/components/videoplayer/PlayerComponentWithCache';

export default function InstantWatchPage({ params }) {
    const { animepaheid, animepaheepisodesession, anilistid, epnum, subdub, server } = params;
    const [streamData, setStreamData] = useState(null);

    useEffect(() => {
        const cleanUrl = `/anime/watch/${anilistid}/${epnum}/${subdub}/${server}`;
        window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);

        // We do not setup directStreamData because it short circuits fetchSources
        // directly into 'zoro' mode and completely skips the edge playback bypass
        // 'if (isInstant)' block found in fetchSources in PlayerComponent.
        setStreamData(null);
    }, [animepaheid, animepaheepisodesession, anilistid, epnum, subdub, server]);

    return (
        <div className="w-full flex flex-col lg:flex-row px-[10px] lg:gap-[10px] mt-[70px]">
            <div className="flex-1 min-w-0 w-full h-full relative isolate overflow-visible z-10" data-player-layout-root>
                 <PlayerComponentWithCache
                    id={anilistid}
                    epId={epnum}
                    data={{}}
                    epNum={epnum}
                    subdub={subdub}
                    provider={server}
                    directStreamData={streamData}
                    isInstant={true}
                    animepaheanimesession={animepaheid}
                    animepaheepisodesession={animepaheepisodesession}
                />
            </div>
        </div>
    );
}
