
"use client";
import React, { useEffect, useState } from 'react';
import Player from '@/components/videoplayer/VidstackPlayer/player';

export default function InstantPlayerClient({ anilistId, episodeNum, initialSource, initialProvider, serverName }) {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.history) {
      const normalUrl = `/anime/watch/${anilistId}/${episodeNum}`;
      const stateObj = (typeof window.history.state === 'object' && window.history.state !== null)
        ? { ...window.history.state }
        : {};
      window.history.replaceState(stateObj, '', normalUrl);

      // Notify the app that hydration for the standard layout should begin
      setHydrated(true);

      // Dispatch a custom event to tell the underlying store or watch route listener to fetch the rest
      window.dispatchEvent(new CustomEvent('instant-watch-hydration', {
         detail: { anilistId, episodeNum }
      }));
    }
  }, [anilistId, episodeNum]);

  return (
    <div className="w-full h-full min-h-screen bg-black flex flex-col items-center justify-center relative">
      {initialSource ? (
        <div className="w-full max-w-6xl aspect-video rounded overflow-hidden relative shadow-2xl z-10">
          <Player
            id="instant-player"
            src={initialSource}
            type="application/x-mpegURL"
            provider={initialProvider}
            title={`Episode ${episodeNum}`}
            poster="/default-banner.svg"
            primaryColor="#ffffff"
            autoPlay={true}
          />
          <div className="absolute top-2 right-2 text-xs bg-black/50 px-2 py-1 rounded text-white z-20">
            Playing from: {serverName}
          </div>
        </div>
      ) : (
        <div className="text-white text-xl animate-pulse">Resolving fastest source...</div>
      )}

      {!hydrated && (
        <div className="absolute bottom-4 right-4 text-xs text-white/50">
          Hydrating background data...
        </div>
      )}
    </div>
  );
}
