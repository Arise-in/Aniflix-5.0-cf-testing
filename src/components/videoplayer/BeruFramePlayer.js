"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { useSettings } from "@/lib/store";
import {
  getActiveSkipWindow,
  getSkipLabel,
  getSkipStateKey,
  getSkipWindowKey,
  serializeSkipWindows,
} from "@/utils/playerSkipUtils";
import { VisualEngine } from "./VidstackPlayer/components/AmbientCanvas";
import { isDirectPlayableUrl } from "@/utils/watchUrl";

const frameDocCache = new Map();
const frameDocPromises = new Map();

function buildSerializableSources(sources = []) {
  return sources.map((entry) => {
    const mp4 = entry?.mp4 && isDirectPlayableUrl(entry.mp4) ? entry.mp4 : null;
    const streamUrl = entry?.streamUrl && isDirectPlayableUrl(entry.streamUrl) ? entry.streamUrl : null;
    const download = entry?.download && isDirectPlayableUrl(entry.download) ? entry.download : null;
    const link = entry?.link && isDirectPlayableUrl(entry.link) ? entry.link : null;
    return {
      resolution: entry?.resolution || null,
      isDub: entry?.isDub === true,
      fanSub: entry?.fanSub || entry?.fansub || null,
      mp4,
      streamUrl,
      download,
      link,
    };
  });
}

function toResolutionNumber(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getDirectUrl(entry) {
  const url = entry?.streamUrl || entry?.mp4 || entry?.download || entry?.link || null;
  if (!url) return null;
  if (!isDirectPlayableUrl(url)) return null;
  return url;
}

function pickAmbientSource(sources = [], downloads = [], track = "sub") {
  const wantsDub = track === "dub";
  const directEntries = [...sources, ...downloads]
    .filter((entry) => Boolean(getDirectUrl(entry)))
    .sort(
      (left, right) =>
        toResolutionNumber(left?.resolution) - toResolutionNumber(right?.resolution),
    );

  const preferred =
    directEntries.find((entry) => (entry?.isDub === true) === wantsDub) ||
    directEntries[0] ||
    null;

  return getDirectUrl(preferred);
}

function buildFrameDocKey(payload, track) {
  return JSON.stringify({
    variant: payload?.variant || "s1",
    title: payload?.title || "",
    poster: payload?.poster || null,
    settings: payload?.settings || {},
    sources: payload?.sources || [],
    downloads: payload?.downloads || [],
    skiptimes: payload?.skiptimes || [],
    track,
  });
}

export default function BeruFramePlayer({
  variant = "s1",
  title,
  poster,
  track = "sub",
  sources = [],
  downloads = [],
  skiptimes = [],
  serverLabel = "Beru",
  onTrackChange,
  onReady,
  onEnded,
  onPlaybackError,
  fallback = null,
}) {
  const iframeRef = useRef(null);
  const lastAutoSkipRef = useRef(null);
  const completedSourceRef = useRef(null);
  const settings = useStore(useSettings, (state) => state.settings);
  const [srcDoc, setSrcDoc] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [playerAmbientEnabled, setPlayerAmbientEnabled] = useState(
    settings?.ambilight !== false,
  );
  const [playerAutoSkipEnabled, setPlayerAutoSkipEnabled] = useState(
    settings?.autoskip === true,
  );
  const [dismissedSkipKeys, setDismissedSkipKeys] = useState({});
  const [ambientSource, setAmbientSource] = useState(() =>
    pickAmbientSource(sources, downloads, track),
  );
  const inferredAmbientSource = useMemo(
    () => pickAmbientSource(sources, downloads, track),
    [downloads, sources, track],
  );
  const [playbackState, setPlaybackState] = useState({
    currentTime: 0,
    duration: 0,
    paused: true,
  });
  const ambientEnabled = Boolean(settings?.ambilight) && playerAmbientEnabled;
  const autoSkipEnabled = playerAutoSkipEnabled === true;
  const skipStateKey = useMemo(() => getSkipStateKey(title, skiptimes), [skiptimes, title]);
  const activeSkip = useMemo(
    () => getActiveSkipWindow(skiptimes, playbackState.currentTime),
    [playbackState.currentTime, skiptimes],
  );
  const visibleSkip = useMemo(() => {
    const skipKey = getSkipWindowKey(activeSkip);
    if (!skipKey || dismissedSkipKeys[skipKey]) return null;
    return activeSkip;
  }, [activeSkip, dismissedSkipKeys]);

  const dismissSkipWindow = useCallback((skip) => {
    const skipKey = getSkipWindowKey(skip);
    if (!skipKey) return null;

    setDismissedSkipKeys((current) => {
      if (current[skipKey]) return current;
      return { ...current, [skipKey]: true };
    });

    return skipKey;
  }, []);

  const payload = useMemo(
    () => ({
      variant,
      title: title || "Episode",
      poster: poster || null,
      serverLabel: serverLabel || "Beru",
      settings: {
        autoplay: settings?.autoplay === true,
        audioMuted: settings?.audio === true,
        ambient: settings?.ambilight !== false,
        autoskip: settings?.autoskip === true,
      },
      sources: buildSerializableSources(sources),
      downloads: buildSerializableSources(downloads),
      skiptimes: serializeSkipWindows(skiptimes),
    }),
    [
      downloads,
      poster,
      serverLabel,
      settings?.ambilight,
      settings?.audio,
      settings?.autoplay,
      settings?.autoskip,
      skiptimes,
      sources,
      title,
      variant,
    ],
  );
  const frameDocKey = useMemo(
    () => buildFrameDocKey(payload, track),
    [payload, track],
  );
  const frameDocRequestBody = useMemo(
    () =>
      JSON.stringify({
        ...payload,
        track: track === "dub" ? "dub" : "sub",
      }),
    [payload, track],
  );

  useEffect(() => {
    setPlayerAmbientEnabled(settings?.ambilight !== false);
  }, [settings?.ambilight]);

  useEffect(() => {
    setPlayerAutoSkipEnabled(settings?.autoskip === true);
  }, [settings?.autoskip]);

  useEffect(() => {
    setDismissedSkipKeys({});
    lastAutoSkipRef.current = null;
  }, [skipStateKey]);

  useEffect(() => {
    if (inferredAmbientSource) {
      setAmbientSource(inferredAmbientSource);
    }
  }, [inferredAmbientSource]);

  useEffect(() => {
    lastAutoSkipRef.current = null;
    completedSourceRef.current = null;
    setPlaybackState({
      currentTime: 0,
      duration: 0,
      paused: true,
    });
  }, [ambientSource, srcDoc, track]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    window.dispatchEvent(
      new CustomEvent("arise-player-state", {
        detail: {
          source: ambientSource || null,
          track,
          currentTime: playbackState.currentTime,
          duration: playbackState.duration,
          paused: playbackState.paused,
          variant,
        },
      }),
    );

    return undefined;
  }, [ambientSource, playbackState.currentTime, playbackState.duration, playbackState.paused, track, variant]);

  useEffect(() => {
    let cancelled = false;
    setLoadFailed((current) => (current ? false : current));

    const applyFrameDoc = (html) => {
      if (typeof html !== "string") return;
      setSrcDoc((current) => (current === html ? current : html));
    };

    const cachedDoc = frameDocCache.get(frameDocKey);
    if (cachedDoc) {
      applyFrameDoc(cachedDoc);
      return () => {
        cancelled = true;
      };
    }

    const pendingDoc = frameDocPromises.get(frameDocKey);
    if (pendingDoc) {
      pendingDoc
        .then((html) => {
          if (cancelled || typeof html !== "string") return;
          applyFrameDoc(html);
        })
        .catch(() => {
          if (cancelled) return;
          setLoadFailed(true);
        });
      return () => {
        cancelled = true;
      };
    }

    const request = fetch("/api/beru/player-frame", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: frameDocRequestBody,
    })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((html) => {
        frameDocCache.set(frameDocKey, html);
        if (cancelled) return html;
        applyFrameDoc(html);
        return html;
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadFailed(true);
        }
        return null;
      })
      .finally(() => {
        frameDocPromises.delete(frameDocKey);
      });

    frameDocPromises.set(frameDocKey, request);

    return () => {
      cancelled = true;
    };
  }, [frameDocKey, frameDocRequestBody]);

  useEffect(() => {
    const handleMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      const isBeruMessage =
        data?.playerSource === "beru-player" || data?.source === "beru-player";
      if (!data || !isBeruMessage) return;

      const reportedSource =
        data?.mediaSource ||
        (typeof data?.source === "string" && data.source !== "beru-player" ? data.source : null);

      if (data.type === "track-change" && onTrackChange) {
        const nextTrack = data.track === "dub" ? "dub" : "sub";
        const currentTrack = track === "dub" ? "dub" : "sub";
        if (nextTrack !== currentTrack) {
          onTrackChange(nextTrack);
        }
      }

      if (data.type === "ready" && onReady) {
        onReady();
      }

      if (data.type === "error" && onPlaybackError) {
        onPlaybackError();
      }

      if (data.type === "ambient-state") {
        if (typeof data.enabled === "boolean") {
          setPlayerAmbientEnabled(data.enabled);
        }

        if (reportedSource) {
          setAmbientSource((current) => (current === reportedSource ? current : reportedSource));
        }
      }

      if (data.type === "autoskip-state" && typeof data.enabled === "boolean") {
        setPlayerAutoSkipEnabled(data.enabled);
      }

      if (data.type === "playback-state") {
        const nextCurrentTime = Number(data.currentTime);
        const nextDuration = Number(data.duration);
        const nextPaused = typeof data.paused === "boolean" ? data.paused : true;

        setPlaybackState((current) => {
          const resolvedCurrentTime = Number.isFinite(nextCurrentTime)
            ? nextCurrentTime
            : current.currentTime;
          const resolvedDuration = Number.isFinite(nextDuration)
            ? nextDuration
            : current.duration;

          if (
            Math.abs((current.currentTime || 0) - resolvedCurrentTime) < 0.2 &&
            Math.abs((current.duration || 0) - resolvedDuration) < 0.2 &&
            current.paused === nextPaused
          ) {
            return current;
          }

          return {
            currentTime: resolvedCurrentTime,
            duration: resolvedDuration,
            paused: nextPaused,
          };
        });

        if (reportedSource) {
          setAmbientSource((current) => (current === reportedSource ? current : reportedSource));
        }

        if (data.ended === true && settings?.autonext && onEnded) {
          const completionKey = `${reportedSource || ambientSource || variant}|${track}`;
          if (completedSourceRef.current !== completionKey) {
            completedSourceRef.current = completionKey;
            onEnded();
          }
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [ambientSource, onEnded, onPlaybackError, onReady, onTrackChange, settings?.autonext, track, variant]);

  useEffect(() => {
    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow) return;

    frameWindow.postMessage(
      {
        source: "beru-host",
        type: "set-track",
        track: track === "dub" ? "dub" : "sub",
      },
      "*",
    );
  }, [track, srcDoc]);

  useEffect(() => {
    if (!visibleSkip) {
      if (!activeSkip) {
        lastAutoSkipRef.current = null;
      }
      return;
    }
    if (!autoSkipEnabled) return;

    const skipKey = getSkipWindowKey(visibleSkip);
    if (!skipKey || lastAutoSkipRef.current === skipKey) return;

    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow) return;

    lastAutoSkipRef.current = dismissSkipWindow(visibleSkip) || skipKey;
    const nextTime = Number(visibleSkip.endTime) || playbackState.currentTime;
    frameWindow.postMessage(
      {
        source: "beru-host",
        type: "seek-to",
        time: nextTime,
      },
      "*",
    );
    setPlaybackState((current) => ({
      ...current,
      currentTime: nextTime,
    }));
  }, [activeSkip, autoSkipEnabled, dismissSkipWindow, playbackState.currentTime, visibleSkip]);

  if (loadFailed && fallback) {
    return fallback;
  }

  return (
    <div className="relative h-full w-full overflow-visible rounded-[8px]">
      {ambientEnabled ? (
        <VisualEngine
          pR={iframeRef}
          vU={ambientSource}
          currentTime={playbackState.currentTime}
          paused={playbackState.paused}
        />
      ) : null}
      <div className="relative z-10 h-full w-full overflow-hidden rounded-[8px] bg-black">
        {srcDoc ? (
          <iframe
            ref={iframeRef}
            title={`${variant}-beru-player`}
            srcDoc={srcDoc}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; picture-in-picture"
            sandbox="allow-forms allow-pointer-lock allow-same-origin allow-scripts"
            allowFullScreen
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs font-medium text-white/50">
            Loading player...
          </div>
        )}
      </div>
      {!autoSkipEnabled && visibleSkip ? (
        <button
          type="button"
          onClick={() => {
            const frameWindow = iframeRef.current?.contentWindow;
            if (!frameWindow) return;

            dismissSkipWindow(visibleSkip);
            const nextTime = Number(visibleSkip.endTime) || playbackState.currentTime;
            frameWindow.postMessage(
              {
                source: "beru-host",
                type: "seek-to",
                time: nextTime,
              },
              "*",
            );
            setPlaybackState((current) => ({
              ...current,
              currentTime: nextTime,
            }));
          }}
          className="absolute right-4 top-16 z-30 rounded-full border border-white/10 bg-white/8 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/12"
        >
          {getSkipLabel(visibleSkip)}
        </button>
      ) : null}
    </div>
  );
}
