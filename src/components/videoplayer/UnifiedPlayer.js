"use client";

import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BeruFramePlayer from "./BeruFramePlayer";
import { useMobilePortrait } from "./useMobilePortrait";
import { solveIgrisPow } from "@/utils/extractors/servers/igrisPow";

const VidstackPlayerSurface = dynamic(() => import("./VidstackPlayer/player"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-xs font-medium text-white/50">
      Loading player...
    </div>
  ),
});

/**
 * UnifiedPlayer - Supports multiple server types:
 * - Igris (Filemoon)
 * - Vmoly (Vidmoly)
 * - Animepahe/Beru
 * - Anikai/Bellion
 *
 * Usage:
 * <UnifiedPlayer
 *   server="igris"
 *   embedUrl="https://..."
 *   onPlay={(data) => console.log(data)}
 * />
 */
export default function UnifiedPlayer({
  server = "igris",
  embedUrl,
  prefetchApiUrl,
  title = "Episode",
  onPlay,
  onEnded,
  onError,
  autoplay = true,
  muted = false,
}) {
  const [loading, setLoading] = useState(true);
  const [loadingMessage, setLoadingMessage] = useState("Loading stream...");
  const [error, setError] = useState(null);
  const [streamData, setStreamData] = useState(null);
  const isMobilePortrait = useMobilePortrait();

  // Fetch stream data from prefetch API
  useEffect(() => {
    if (!prefetchApiUrl && !embedUrl) {
      setError("No embed URL or prefetch API provided");
      setLoading(false);
      return;
    }

    const apiUrl = prefetchApiUrl || 
      {
        igris: `/api/igris/prefetch?url=${encodeURIComponent(embedUrl)}`,
        vmoly: `/api/vmoly/prefetch?url=${encodeURIComponent(embedUrl)}`,
      }[server.toLowerCase()];

    if (!apiUrl) {
      setError(`Unsupported server: ${server}`);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadingMessage("Loading stream...");

    (async () => {
      try {
        const response = await fetch(apiUrl);
        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        let data = await response.json();
        if (cancelled) return;

        // Handle client-side POW captcha delegation
        if (data.captchaRequired) {
          setLoadingMessage("Solving playback challenge (takes a few seconds)...");
          const solution = await solveIgrisPow(data.pow_nonce, data.pow_difficulty);
          if (cancelled) return;
          
          if (!solution) {
            throw new Error("Playback verification challenge failed");
          }

          setLoadingMessage("Verifying secure connection...");
          const fingerprintParam = encodeURIComponent(JSON.stringify(data.fingerprint));
          const retryUrl = `${apiUrl}&solution=${solution}&pow_token=${data.pow_token}&apiDomain=${encodeURIComponent(data.apiDomain)}&fileCode=${data.fileCode}&fingerprint=${fingerprintParam}`;
          
          const retryRes = await fetch(retryUrl);
          if (!retryRes.ok) {
            throw new Error(`Verification retry failed: ${retryRes.status}`);
          }
          
          data = await retryRes.json();
          if (cancelled) return;
        }

        if (!data.success && !data.streamUrl) {
          throw new Error(data.error || "Failed to extract stream");
        }

        setStreamData({
          streamUrl: data.proxiedStreamUrl || data.streamUrl,
          isM3U8: data.isM3U8 !== false,
          subtitles: data.subtitles || [],
          spritesheet: data.spritesheet || null,
          headers: data.headers || {},
          skipTimes: data.skipTimes || { intro: null, outro: null },
        });

        if (onPlay) {
          onPlay({
            server,
            streamUrl: data.streamUrl,
            proxiedUrl: data.proxiedStreamUrl,
            isM3U8: data.isM3U8,
          });
        }
      } catch (err) {
        if (cancelled) return;
        const errorMessage = err.message || "Failed to fetch stream data";
        setError(errorMessage);
        if (onError) {
          onError(err);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [server, embedUrl, prefetchApiUrl, onPlay, onError]);

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black/40 text-sm text-white/70">
        <div className="text-center">
          <div className="mb-3 animate-spin">
            <svg
              className="h-8 w-8 text-white/50"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
          <p>{loadingMessage}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black/40 text-sm text-red-400">
        <div className="text-center">
          <p className="mb-2 font-medium">Playback Error</p>
          <p className="text-xs opacity-75">{error}</p>
          <p className="mt-2 text-xs text-white/50">Check console for details</p>
        </div>
      </div>
    );
  }

  if (!streamData) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black/40 text-sm text-white/50">
        No stream data available
      </div>
    );
  }

  return (
    <VidstackPlayerSurface
      src={streamData.streamUrl}
      title={title}
      poster={null}
      subtitles={
        streamData.subtitles && streamData.subtitles.length > 0
          ? streamData.subtitles.map((sub) => ({
              kind: "captions",
              src: sub.url,
              srclang: sub.lang?.split("-")[0] || "en",
              label: sub.label || sub.lang || "Subtitle",
            }))
          : []
      }
      tracks={
        streamData.subtitles && streamData.subtitles.length > 0
          ? streamData.subtitles.map((sub) => ({
              kind: "captions",
              src: sub.url,
              srclang: sub.lang?.split("-")[0] || "en",
              label: sub.label || sub.lang || "Subtitle",
            }))
          : []
      }
      autoplay={autoplay}
      muted={muted}
      onEnded={onEnded}
    />
  );
}
