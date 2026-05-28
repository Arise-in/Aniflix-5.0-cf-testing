"use client"
import React, { useEffect, useState } from 'react';
import { PlayerComponentWithCache } from '@/components/videoplayer/PlayerComponentWithCache';

export default function InstantWatchPage({ params }) {
    const { animepaheid, anilistid, epnum, subdub, server } = params;
    const [streamData, setStreamData] = useState(null);

    useEffect(() => {
        const cleanUrl = `/anime/watch/${anilistid}/${epnum}/${subdub}/${server}`;
        window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);

        // Setup directStreamData here using animepaheid
        setStreamData({
             provider: 'animepahe',
             source: { id: animepaheid, provider: 'animepahe' }
        });
    }, [animepaheid, anilistid, epnum, subdub, server]);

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
                />
            </div>
        </div>
    );
}
