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

function buildSerializableSources(sources = []) {
  return sources.map((entry) => ({
    resolution: entry?.resolution || null,
    isDub: entry?.isDub === true,
    fanSub: entry?.fanSub || entry?.fansub || null,
    mp4: entry?.mp4 || null,
    streamUrl: entry?.streamUrl || null,
    download: entry?.download || null,
    link: entry?.link || null,
  }));
}

function toResolutionNumber(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getDirectUrl(entry) {
  return entry?.streamUrl || entry?.mp4 || entry?.download || entry?.link || null;
}

function pickAmbientSource(sources = [], downloads = [], track = "sub") {
  const wantsDub = track === "dub";
  const directEntries = [...sources, ...downloads]
    .filter((entry) => Boolean(getDirectUrl(entry)))
    .sort(
      (left, right) =>
        toResolutionNumber(right?.resolution) - toResolutionNumber(left?.resolution),
    );

  const preferred =
    directEntries.find((entry) => (entry?.isDub === true) === wantsDub) ||
    directEntries[0] ||
    null;

  return getDirectUrl(preferred);
}

export default function BeruFramePlayer({
  variant = "s1",
  title,
  poster,
  track = "sub",
  sources = [],
  downloads = [],
  skiptimes = [],
  onTrackChange,
  onReady,
  onEnded,
  onPlaybackError,
  fallback = null,
}) {
  const iframeRef = useRef(null);
  const ambientCanvasRef = useRef(null);
  const ambientVideoRef = useRef(null);
  const ambientSyncRef = useRef({
    currentTime: 0,
    paused: true,
    enabled: true,
  });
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
  const [ambientReady, setAmbientReady] = useState(false);
  const [dismissedSkipKeys, setDismissedSkipKeys] = useState({});
  const [ambientSource, setAmbientSource] = useState(() =>
    pickAmbientSource(sources, downloads, track),
  );
  const initialTrackRef = useRef(track === "dub" ? "dub" : "sub");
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

  useEffect(() => {
    initialTrackRef.current = track === "dub" ? "dub" : "sub";
  }, [payload, track]);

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
      setAmbientReady(false);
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
    let cancelled = false;
    setLoadFailed(false);

    fetch("/api/beru/player-frame", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...payload,
        track: initialTrackRef.current,
      }),
    })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((html) => {
        if (cancelled) return;
        setSrcDoc(html);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [payload]);

  useEffect(() => {
    const handleMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data || data.source !== "beru-player") return;

      if (data.type === "track-change" && onTrackChange) {
        onTrackChange(data.track === "dub" ? "dub" : "sub");
      }

      if (data.type === "ready" && onReady) {
        onReady();
      }

      if (data.type === "error" && onPlaybackError) {
        onPlaybackError();
      }

      if (data.type === "ambient-state") {
        if (typeof data.enabled === "boolean") {
          ambientSyncRef.current.enabled = data.enabled;
          setPlayerAmbientEnabled(data.enabled);
        }

        if (Number.isFinite(Number(data.currentTime))) {
          ambientSyncRef.current.currentTime = Number(data.currentTime) || 0;
        }

        if (typeof data.paused === "boolean") {
          ambientSyncRef.current.paused = data.paused;
        }

        if (data.source) {
          setAmbientSource((current) => (current === data.source ? current : data.source));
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

        if (data.source) {
          setAmbientSource((current) => (current === data.source ? current : data.source));
        }

        if (data.ended === true && settings?.autonext && onEnded) {
          const completionKey = `${data.source || ambientSource || variant}|${track}`;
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

  useEffect(() => {
    const ambientVideo = ambientVideoRef.current;
    if (!ambientVideo || !ambientSource) return;

    if (ambientVideo.src !== ambientSource) {
      setAmbientReady(false);
    }
    if (ambientVideo.src !== ambientSource) {
      ambientVideo.src = ambientSource;
      ambientVideo.load();
    }

    if (ambientEnabled) {
      ambientVideo.play().catch(() => {});
    } else {
      ambientVideo.pause();
    }
  }, [ambientEnabled, ambientSource]);

  useEffect(() => {
    const ambientVideo = ambientVideoRef.current;
    if (!ambientVideo || !ambientEnabled) return undefined;

    const syncPlayback = () => {
      const { currentTime, paused, enabled } = ambientSyncRef.current;
      if (!enabled) {
        ambientVideo.pause();
        return;
      }

      if (Number.isFinite(currentTime) && Math.abs((ambientVideo.currentTime || 0) - currentTime) > 1.1) {
        try {
          ambientVideo.currentTime = currentTime;
        } catch {
          // Ignore sync failures from unloaded media.
        }
      }

      if (paused) {
        ambientVideo.pause();
      } else {
        ambientVideo.play().catch(() => {});
      }
    };

    syncPlayback();
    const interval = window.setInterval(syncPlayback, 450);
    return () => window.clearInterval(interval);
  }, [ambientEnabled, ambientSource]);

  useEffect(() => {
    const canvas = ambientCanvasRef.current;
    const ambientVideo = ambientVideoRef.current;
    if (!canvas || !ambientVideo || !ambientEnabled) {
      const ctx = canvas?.getContext?.("2d");
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
      }
      return undefined;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let rafId = null;

    const draw = () => {
      const width = canvas.clientWidth || 640;
      const height = canvas.clientHeight || 360;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      if (ambientVideo.readyState >= 2) {
        try {
          ctx.drawImage(ambientVideo, 0, 0, width, height);
        } catch {
          // Ignore cross-origin frame draw failures.
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [ambientEnabled, ambientSource]);

  useEffect(() => {
    const ambientVideo = ambientVideoRef.current;
    if (!ambientVideo) return undefined;

    const handleReady = () => {
      const syncTime = ambientSyncRef.current.currentTime;
      if (Number.isFinite(syncTime) && syncTime > 0) {
        try {
          ambientVideo.currentTime = syncTime;
        } catch {
          // Ignore sync failures before the duplicate stream is seekable.
        }
      }
      setAmbientReady(true);
      if (ambientEnabled && ambientSyncRef.current.paused === false) {
        ambientVideo.play().catch(() => {});
      }
    };
    const handleError = () => {
      setAmbientReady(false);
    };

    ambientVideo.addEventListener("loadeddata", handleReady);
    ambientVideo.addEventListener("canplay", handleReady);
    ambientVideo.addEventListener("error", handleError);
    return () => {
      ambientVideo.removeEventListener("loadeddata", handleReady);
      ambientVideo.removeEventListener("canplay", handleReady);
      ambientVideo.removeEventListener("error", handleError);
    };
  }, [ambientEnabled, ambientSource]);

  if (loadFailed && fallback) {
    return fallback;
  }

  return (
    <div className="relative h-full w-full overflow-visible rounded-[8px]">
      {ambientEnabled ? (
        <>
          <video
            ref={ambientVideoRef}
            aria-hidden="true"
            className="pointer-events-none absolute h-px w-px opacity-0"
            muted
            playsInline
            preload="auto"
            crossOrigin="anonymous"
          />
          <canvas
            ref={ambientCanvasRef}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-[-88px] z-0 h-[calc(100%+176px)] w-[calc(100%+176px)] scale-[1.16] blur-[92px] saturate-[2.15] brightness-[1.08] transition-opacity duration-300 ${
              ambientReady ? "opacity-[0.82]" : "opacity-0"
            }`}
          />
        </>
      ) : null}
      <div className="relative z-10 h-full w-full overflow-hidden rounded-[8px] bg-black">
        {srcDoc ? (
          <iframe
            ref={iframeRef}
            title={`${variant}-beru-player`}
            srcDoc={srcDoc}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; picture-in-picture"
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
          className="absolute right-4 top-16 z-30 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-xl transition-colors hover:bg-white/15"
        >
          {getSkipLabel(visibleSkip)}
        </button>
      ) : null}
    </div>
  );
}
