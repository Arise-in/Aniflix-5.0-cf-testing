"use client";

import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Settings2,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { VisualEngine } from "./VidstackPlayer/components/AmbientCanvas";
import { useStore } from "zustand";
import { AmbientIcon } from "@/components/AmbientIcon";
import { useSettings } from "@/lib/store";
import {
  getActiveSkipWindow,
  getSkipLabel,
  getSkipSegments,
  getSkipStateKey,
  getSkipWindowKey,
} from "@/utils/playerSkipUtils";
import BeruFramePlayer from "./BeruFramePlayer";
import { useMobilePortrait } from "./useMobilePortrait";

const VidstackPlayerSurface = dynamic(() => import("./VidstackPlayer/player"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-xs font-medium text-white/50">
      Loading Vidstack...
    </div>
  ),
});

const JWPLAYER_SCRIPT = "https://ssl.p.jwpcdn.com/player/v/8.33.2/jwplayer.js";
const JWPLAYER_KEY = "cLGMn8T20tGvW+0eXPhq4NNmLB57TrscPjd1IyJF84o=";


export function isDirectPlayableUrl(url) {
  if (!url) return false;
  const v = String(url);
  if (/pahe\.win/i.test(v)) return false;
  if (/https?:\/\/kwik\.[^/]+\/[ef]\//i.test(v)) return false;
  return (
    /\.m3u8($|\?)/i.test(v) ||
    /\.mp4($|\?)/i.test(v) ||
    /\/mp4\//i.test(v) ||
    /owocdn\.top/i.test(v) ||
    /\/api\/player\/frame\b/i.test(v)
  );
}

export function getDirectUrl(entry) {
  if (!entry) return null;
  if (isDirectPlayableUrl(entry.embed)) return entry.embed;
  if (isDirectPlayableUrl(entry.proxiedUrl)) return entry.proxiedUrl;
  if (isDirectPlayableUrl(entry.streamUrl)) return entry.streamUrl;
  if (isDirectPlayableUrl(entry.mp4)) return entry.mp4;
  if (isDirectPlayableUrl(entry.url)) return entry.url;
  return entry.embed || entry.proxiedUrl || entry.streamUrl || entry.mp4 || entry.url || entry.src || entry.link || entry.file || entry.download || null;
}


let jwScriptPromise = null;

function loadJwPlayer() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.jwplayer) return Promise.resolve(true);
  if (jwScriptPromise) return jwScriptPromise;

  jwScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = JWPLAYER_SCRIPT;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = reject;
    document.head.appendChild(script);
  });

  return jwScriptPromise;
}

function guessMediaType(url) {
  if (!url) return "video/mp4";
  const str = String(url);
  try {
    const parsed = new URL(str, typeof window !== "undefined" ? window.location.href : "http://localhost");
    const queryType = parsed.searchParams.get("type");
    if (queryType === "hls" || queryType === "m3u8") {
      return "application/x-mpegurl";
    }
  } catch {}
  if (/\.m3u8($|\?)/i.test(str) || /[?&]type=hls\b/i.test(str) || /[?&]mediaType=hls\b/i.test(str)) {
    return "application/x-mpegurl";
  }
  return "video/mp4";
}

function toResolutionNumber(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortByResolution(items = []) {
  return [...items].sort(
    (left, right) => toResolutionNumber(right?.resolution) - toResolutionNumber(left?.resolution),
  );
}

function buildTrackSources(sources = [], track = "sub") {
  const wantsDub = track === "dub";
  const preferred = sortByResolution(
    sources.filter((source) => (source?.isDub === true) === wantsDub),
  );
  if (preferred.length > 0) return preferred;
  return sortByResolution(sources.filter(Boolean));
}

function buildTrackDownloads(downloads = [], track = "sub") {
  const wantsDub = track === "dub";
  const preferred = sortByResolution(
    downloads.filter((entry) => (entry?.isDub === true) === wantsDub),
  );
  if (preferred.length > 0) return preferred;
  return sortByResolution(downloads.filter(Boolean));
}



function getTrackFile(track) {
  return track?.src || track?.file || track?.url || null;
}

function getThumbnailTrack(thumbnails = null) {
  if (!thumbnails) return null;
  if (Array.isArray(thumbnails)) {
    for (const entry of thumbnails) {
      const file = getTrackFile(entry);
      if (file) return file;
    }
    return null;
  }
  return getTrackFile(thumbnails) || (typeof thumbnails === "string" ? thumbnails : null);
}

function buildJwTracks(subtitles = [], thumbnails = null) {
  const tracks = [];

  for (const subtitle of subtitles || []) {
    const file = getTrackFile(subtitle);
    if (!file) continue;

    tracks.push({
      file,
      label: subtitle?.label || subtitle?.lang || "Subtitle",
      kind: subtitle?.kind === "captions" ? "captions" : "captions",
      default: subtitle?.default === true,
    });
  }

  const thumbnailTrack = getThumbnailTrack(thumbnails);
  if (thumbnailTrack) {
    tracks.push({
      file: thumbnailTrack,
      kind: "thumbnails",
    });
  }

  return tracks;
}

function buildAmbientSources(sources = [], downloads = [], track = "sub") {
  const wantsDub = track === "dub";
  const directEntries = [...sources, ...downloads].filter((entry) => Boolean(getDirectUrl(entry)));
  const preferred = directEntries.filter((entry) => (entry?.isDub === true) === wantsDub);
  const scopedEntries = preferred.length > 0 ? preferred : directEntries;

  return [...scopedEntries].sort(
    (left, right) => toResolutionNumber(left?.resolution) - toResolutionNumber(right?.resolution),
  );
}

function pickAmbientSource(sources = [], downloads = [], track = "sub") {
  return getDirectUrl(buildAmbientSources(sources, downloads, track)[0]) || null;
}

function pickSourceByResolution(trackSources, resolution = null) {
  if (!Array.isArray(trackSources) || trackSources.length === 0) return null;
  if (!resolution) return trackSources[0];
  return (
    trackSources.find((entry) => String(entry?.resolution) === String(resolution)) ||
    trackSources[0]
  );
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function openDownload(url) {
  if (!url || typeof window === "undefined") return;
  window.open(url, "_blank", "noopener,noreferrer");
}

function SkipActionButton({ skip, onClick }) {
  if (!skip) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute right-4 top-16 z-30 rounded-full border border-white/10 bg-white/8 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/12"
    >
      {getSkipLabel(skip)}
    </button>
  );
}

function SkipRangeMarkers({ segments = [], className = "" }) {
  if (!segments.length) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full ${className}`}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          title={getSkipLabel(segment)}
          className={`absolute inset-y-0 rounded-full border ${
            segment.kind === "outro"
              ? "border-rose-300/45 bg-rose-300/20"
              : "border-amber-300/50 bg-amber-300/24"
          }`}
          style={{
            left: `${segment.left}%`,
            width: `${segment.width}%`,
          }}
        />
      ))}
    </div>
  );
}

function TrackToggle({ track, hasSub, hasDub, onTrackChange, compact = false }) {
  if (!hasSub && !hasDub) return null;

  if (hasSub && !hasDub) {
    return (
      <div
        className={`rounded-full border border-white/10 bg-black/28 px-3 py-1 text-white/70 backdrop-blur-md ${
          compact ? "text-[10px]" : "text-[11px] font-semibold"
        }`}
      >
        Sub only
      </div>
    );
  }

  return (
    <div
      className={`flex items-center rounded-full border border-white/10 bg-black/28 p-1 backdrop-blur-md ${
        compact ? "gap-1" : "gap-1.5"
      }`}
    >
      {hasSub && (
        <button
          type="button"
          onClick={() => onTrackChange("sub")}
          className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
            track === "sub" ? "bg-white text-black" : "text-white/70 hover:text-white"
          }`}
        >
          Sub
        </button>
      )}
      {hasDub && (
        <button
          type="button"
          onClick={() => onTrackChange("dub")}
          className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
            track === "dub" ? "bg-white text-black" : "text-white/70 hover:text-white"
          }`}
        >
          Dub
        </button>
      )}
    </div>
  );
}

function SettingsMenu({
  open,
  onClose,
  track,
  trackSources,
  downloads,
  currentResolution,
  onResolutionChange,
}) {
  const settings = useStore(useSettings, (state) => state.settings);
  const isMobilePortrait = useMobilePortrait();

  if (!open) return null;

  const panel = (
    <div
      className={`overflow-hidden border backdrop-blur-lg ${
        isMobilePortrait
          ? "w-[min(92vw,360px)] rounded-[28px] border-white/12 bg-[linear-gradient(180deg,rgba(24,24,31,0.92)_0%,rgba(8,8,12,0.88)_100%)] shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
          : "w-[280px] rounded-2xl border-white/10 bg-[#09090df2] shadow-[0_12px_34px_rgba(0,0,0,0.45)]"
      }`}
    >
      <div className="border-b border-white/8 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/35">
          Beru Settings
        </p>
      </div>
      <div className="space-y-3 p-4">
        <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-3 space-y-3">
          <div className="flex items-center gap-3">
            <AmbientIcon className="h-9 w-9 text-white" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-white">Ambient mode</p>
              <p className="text-[10px] text-white/45">Consumes more internet</p>
            </div>
            <button
              type="button"
              onClick={() => {
                useSettings.setState({
                  settings: {
                    ...useSettings.getState().settings,
                    ambilight: !settings?.ambilight,
                  },
                });
              }}
              className={`ml-auto rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                settings?.ambilight ? "bg-white text-black" : "bg-white/10 text-white/70"
              }`}
            >
              {settings?.ambilight ? "On" : "Off"}
            </button>
          </div>
          <div className="flex items-center gap-3 border-t border-white/5 pt-3">
            <Play className="h-4 w-4 text-white/60" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-white">Autoplay</p>
            </div>
            <button
              type="button"
              onClick={() => {
                useSettings.setState({
                  settings: {
                    ...useSettings.getState().settings,
                    autoplay: !settings?.autoplay,
                  },
                });
              }}
              className={`ml-auto rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                settings?.autoplay ? "bg-white text-black" : "bg-white/10 text-white/70"
              }`}
            >
              {settings?.autoplay ? "On" : "Off"}
            </button>
          </div>
        </div>

        {trackSources.length > 0 && (
          <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/35">
              Quality - {track === "dub" ? "Dub" : "Sub"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {trackSources.map((entry) => {
                const active = String(entry?.resolution) === String(currentResolution);
                return (
                  <button
                    key={`${track}-${entry?.resolution}`}
                    type="button"
                    onClick={() => onResolutionChange(entry?.resolution)}
                    className={`rounded-xl px-3 py-2 text-[12px] font-semibold transition-colors ${
                      active
                        ? "bg-white text-black"
                        : "bg-white/6 text-white/70 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {entry?.resolution ? `${entry.resolution}p` : "Auto"}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {downloads.length > 0 && (
          <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/35">
              Download
            </p>
            <div className="space-y-2">
              {downloads.map((entry) => (
                <button
                  key={`${track}-${entry?.resolution}-${entry?.download}`}
                  type="button"
                  onClick={() => {
                    openDownload(entry?.download || entry?.link || entry?.mp4);
                    if (isMobilePortrait) onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-xl bg-white/6 px-3 py-2 text-left transition-colors hover:bg-white/10"
                >
                  <span className="text-[12px] font-semibold text-white">
                    {entry?.resolution ? `${entry.resolution}p` : "Download"}
                  </span>
                  <Download className="h-4 w-4 text-white/50" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="block w-full border-t border-white/8 px-4 py-3 text-[12px] font-semibold text-white/60 transition-colors hover:bg-white/5 hover:text-white"
      >
        Close
      </button>
    </div>
  );

  if (!isMobilePortrait) {
    return panel;
  }

  return (
    <>
      <button
        type="button"
        aria-label="Close settings"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]"
      />
      <div className="fixed inset-x-0 bottom-[max(16px,calc(env(safe-area-inset-bottom,0px)+16px))] z-50 flex justify-center px-3">
        {panel}
      </div>
    </>
  );
}

function SurfaceHeader({
  track,
  hasSub,
  hasDub,
  onTrackChange,
  onToggleMenu,
  serverLabel = "Beru",
  compact = false,
  currentResolution = null,
  showSettings = true,
  rightSlot = null,
}) {
  return (
    <div className="pointer-events-none absolute left-0 right-0 top-0 z-20 flex items-start justify-between p-3">
      <div className="pointer-events-auto flex items-center gap-2">
        <div className="rounded-full border border-emerald-400/30 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
          {serverLabel}
          {currentResolution ? ` - ${currentResolution}p` : ""}
        </div>
        <TrackToggle
          track={track}
          hasSub={hasSub}
          hasDub={hasDub}
          onTrackChange={onTrackChange}
          compact={compact}
        />
      </div>
      <div className="pointer-events-auto flex items-center gap-2">
        {rightSlot}
        {showSettings && (
          <button
            type="button"
            onClick={onToggleMenu}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/28 text-white/75 backdrop-blur-md transition-colors hover:text-white"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function JwPlayerS1({
  title,
  poster,
  track,
  sources,
  downloads,
  subtitles,
  thumbnails,
  skiptimes,
  serverLabel,
  onTrackChange,
  onReady,
  onEnded,
  onPlaybackError,
}) {
  const settings = useStore(useSettings, (state) => state.settings);
  const shellRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const lastLoadedSourceRef = useRef(null);
  const controlsHideTimerRef = useRef(null);
  const autoplaySettingRef = useRef(Boolean(settings?.autoplay));
  const audioSettingRef = useRef(Boolean(settings?.audio));
  const hostId = useId().replace(/:/g, "");
  const [scriptReady, setScriptReady] = useState(
    Boolean(typeof window !== "undefined" && window.jwplayer),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [currentResolution, setCurrentResolution] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(Boolean(autoplaySettingRef.current));
  const [dismissedSkipKeys, setDismissedSkipKeys] = useState({});
  const lastAutoSkipRef = useRef(null);

  const hasSub = sources.some((entry) => entry?.isDub !== true);
  const hasDub = sources.some((entry) => entry?.isDub === true);
  const trackSources = useMemo(() => buildTrackSources(sources, track), [sources, track]);
  const trackDownloads = useMemo(() => buildTrackDownloads(downloads, track), [downloads, track]);
  const playerTracks = useMemo(
    () => buildJwTracks(subtitles, thumbnails),
    [subtitles, thumbnails],
  );
  const skipStateKey = useMemo(() => getSkipStateKey(title, skiptimes), [skiptimes, title]);
  const currentSource = useMemo(
    () => pickSourceByResolution(trackSources, currentResolution),
    [currentResolution, trackSources],
  );
  const activeSkip = useMemo(
    () => getActiveSkipWindow(skiptimes, currentTime),
    [currentTime, skiptimes],
  );
  const visibleSkip = useMemo(() => {
    const skipKey = getSkipWindowKey(activeSkip);
    if (!skipKey || dismissedSkipKeys[skipKey]) return null;
    return activeSkip;
  }, [activeSkip, dismissedSkipKeys]);
  const skipSegments = useMemo(
    () => getSkipSegments(skiptimes, duration),
    [duration, skiptimes],
  );
  const seedSource = useMemo(
    () => sortByResolution(sources.filter((entry) => entry?.streamUrl))[0] || currentSource || null,
    [currentSource, sources],
  );

  const dismissSkipWindow = useCallback((skip) => {
    const skipKey = getSkipWindowKey(skip);
    if (!skipKey) return null;

    setDismissedSkipKeys((current) => {
      if (current[skipKey]) return current;
      return { ...current, [skipKey]: true };
    });

    return skipKey;
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);

    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }

    if (!isPlaying || menuOpen) return;

    controlsHideTimerRef.current = window.setTimeout(() => {
      controlsHideTimerRef.current = null;
      setControlsVisible(false);
    }, 3500);
  }, [isPlaying, menuOpen]);

  useEffect(() => {
    autoplaySettingRef.current = Boolean(settings?.autoplay);
    audioSettingRef.current = Boolean(settings?.audio);
  }, [settings?.audio, settings?.autoplay]);

  useEffect(() => {
    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }

    setControlsVisible(true);

    if (!isPlaying || menuOpen) return undefined;

    controlsHideTimerRef.current = window.setTimeout(() => {
      controlsHideTimerRef.current = null;
      setControlsVisible(false);
    }, 3500);

    return () => {
      if (controlsHideTimerRef.current) {
        clearTimeout(controlsHideTimerRef.current);
        controlsHideTimerRef.current = null;
      }
    };
  }, [isPlaying, menuOpen, currentSource?.streamUrl]);

  useEffect(() => {
    if (
      !currentResolution ||
      !trackSources.some((entry) => String(entry?.resolution) === String(currentResolution))
    ) {
      setCurrentResolution(trackSources[0]?.resolution || null);
    }
  }, [currentResolution, trackSources]);

  useEffect(() => {
    setDismissedSkipKeys({});
    lastAutoSkipRef.current = null;
  }, [skipStateKey]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    window.dispatchEvent(
      new CustomEvent("arise-player-state", {
        detail: {
          source: currentSource?.streamUrl || seedSource?.streamUrl || null,
          track,
          currentTime,
          duration,
          paused: !isPlaying,
          variant: "jw-skin-1",
        },
      }),
    );

    return undefined;
  }, [currentSource?.streamUrl, currentTime, duration, isPlaying, seedSource?.streamUrl, track]);

  useEffect(() => {
    let cancelled = false;

    loadJwPlayer()
      .then(() => {
        if (cancelled) return;
        window.jwplayer.key = JWPLAYER_KEY;
        setScriptReady(true);
      })
      .catch(() => {
        if (!cancelled) setScriptReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!scriptReady || typeof window === "undefined" || !seedSource?.streamUrl) return undefined;

    const mount = window.jwplayer(hostId);
    playerRef.current = mount;
    readyRef.current = false;
    lastLoadedSourceRef.current = seedSource.streamUrl;
    setCurrentTime(0);
    setDuration(0);

    mount.setup({
      sources: [
        {
          file: seedSource.streamUrl,
          type: seedSource.type || guessMediaType(seedSource.streamUrl),
        },
      ],
      tracks: playerTracks,
      title: "",
      image: poster || undefined,
      width: "100%",
      height: "100%",
      stretching: "fit",
      autostart: autoplaySettingRef.current,
      mute: audioSettingRef.current,
      volume: audioSettingRef.current ? 0 : 90,
      playbackRateControls: true,
      displaytitle: false,
      displaydescription: false,
      skin: { name: "netflix" },
    });

    mount.on("ready", () => {
      readyRef.current = true;
      if (typeof mount.setMute === "function") mount.setMute(audioSettingRef.current);
      if (!audioSettingRef.current && typeof mount.setVolume === "function") mount.setVolume(90);
      if (typeof mount.getDuration === "function") {
        setDuration(Number(mount.getDuration()) || 0);
      }
      if (onReady) onReady();
    });
    mount.on("error", () => {
      if (onPlaybackError) onPlaybackError();
    });
    mount.on("setupError", () => {
      if (onPlaybackError) onPlaybackError();
    });
    mount.on("time", (event) => {
      const position = Number(event?.position) || 0;
      setCurrentTime(position);
      setDuration(
        Number(event?.duration) ||
          (typeof mount.getDuration === "function" ? Number(mount.getDuration()) || 0 : 0),
      );
    });
    mount.on("play", () => {
      setIsPlaying(true);
    });
    mount.on("pause", () => {
      setIsPlaying(false);
    });
    mount.on("complete", () => {
      setIsPlaying(false);
      const finalTime =
        typeof mount.getDuration === "function" ? Number(mount.getDuration()) || 0 : 0;
      setCurrentTime(finalTime);
      setDuration(finalTime);
      if (onEnded) onEnded();
    });

    return () => {
      readyRef.current = false;
      lastLoadedSourceRef.current = null;
      try {
        mount.remove();
      } catch {
        // Ignore cleanup failures from stale instances.
      }
    };
  }, [
    hostId,
    onEnded,
    onPlaybackError,
    onReady,
    playerTracks,
    poster,
    scriptReady,
    seedSource?.streamUrl,
    seedSource?.type,
  ]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    if (!currentSource?.streamUrl) return;
    if (lastLoadedSourceRef.current === currentSource.streamUrl) return;

    const position =
      typeof player.getPosition === "function" ? Number(player.getPosition()) || 0 : 0;
    lastLoadedSourceRef.current = currentSource.streamUrl;

    player.load([
      {
        file: currentSource.streamUrl,
        type: currentSource.type || guessMediaType(currentSource.streamUrl),
        tracks: playerTracks,
      },
    ]);

    player.once("firstFrame", () => {
      if (position > 1 && typeof player.seek === "function") {
        player.seek(position);
      }
      if (settings?.autoplay && typeof player.play === "function") {
        player.play();
      }
    });
  }, [currentSource?.streamUrl, currentSource?.type, playerTracks, settings?.autoplay]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current || typeof player.setMute !== "function") return;

    player.setMute(Boolean(settings?.audio));
    if (!settings?.audio && typeof player.setVolume === "function") {
      player.setVolume(90);
    }
  }, [settings?.audio]);

  useEffect(() => {
    if (!visibleSkip) {
      if (!activeSkip) {
        lastAutoSkipRef.current = null;
      }
      return;
    }

    const player = playerRef.current;
    if (!player || !readyRef.current || !settings?.autoskip) return;

    const skipKey = getSkipWindowKey(visibleSkip);
    if (!skipKey || lastAutoSkipRef.current === skipKey) return;

    lastAutoSkipRef.current = dismissSkipWindow(visibleSkip) || skipKey;
    const nextTime = Number(visibleSkip.endTime) || currentTime;
    if (typeof player.seek === "function") {
      player.seek(nextTime);
    }
    setCurrentTime(nextTime);
  }, [activeSkip, currentTime, dismissSkipWindow, settings?.autoskip, visibleSkip]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer = null;

    const renderSkipMarkers = () => {
      const slider =
        shellRef.current?.querySelector(".jw-slider-time") ||
        shellRef.current?.querySelector(".jw-slider-container");

      if (!slider) return false;

      if (window.getComputedStyle(slider).position === "static") {
        slider.style.position = "relative";
      }

      let layer = slider.querySelector(".beru-jw-skip-ranges");
      if (!layer) {
        layer = document.createElement("div");
        layer.className = "beru-jw-skip-ranges";
        Object.assign(layer.style, {
          position: "absolute",
          left: "0",
          right: "0",
          top: "-2px",
          bottom: "-2px",
          zIndex: "1",
          overflow: "hidden",
          borderRadius: "9999px",
          pointerEvents: "none",
        });
        slider.appendChild(layer);
      }

      layer.replaceChildren();
      if (!skipSegments.length) {
        layer.style.display = "none";
        return true;
      }

      layer.style.display = "block";
      skipSegments.forEach((segment) => {
        const marker = document.createElement("span");
        Object.assign(marker.style, {
          position: "absolute",
          left: `${segment.left}%`,
          width: `${segment.width}%`,
          top: "0",
          bottom: "0",
          borderRadius: "9999px",
          border:
            segment.kind === "outro"
              ? "1px solid rgba(253, 164, 175, 0.55)"
              : "1px solid rgba(252, 211, 77, 0.55)",
          background:
            segment.kind === "outro"
              ? "rgba(251, 113, 133, 0.18)"
              : "rgba(251, 191, 36, 0.22)",
        });
        marker.title = getSkipLabel(segment);
        layer.appendChild(marker);
      });

      return true;
    };

    const scheduleRender = (attempt = 0) => {
      if (cancelled) return;
      if (renderSkipMarkers() || attempt >= 14) return;
      retryTimer = window.setTimeout(() => scheduleRender(attempt + 1), 140);
    };

    scheduleRender();

    return () => {
      cancelled = true;
      if (retryTimer) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [currentSource?.streamUrl, scriptReady, skipSegments]);

  return (
    <div
      ref={shellRef}
      className="relative isolate h-full w-full overflow-visible rounded-[8px]"
      onMouseMove={revealControls}
      onTouchStart={revealControls}
    >
      {Boolean(settings?.ambilight) ? (
        <VisualEngine
          pR={shellRef}
          vU={pickAmbientSource(sources, downloads, track)}
          currentTime={currentTime}
          paused={!isPlaying}
        />
      ) : null}
      <div className="relative z-10 h-full w-full overflow-hidden rounded-[8px] bg-black">
        <div id={hostId} className="relative h-full w-full" />
      </div>

      <div
        className={`transition-opacity duration-300 ${
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <SurfaceHeader
          track={track}
          hasSub={hasSub}
          hasDub={hasDub}
          onTrackChange={onTrackChange}
          onToggleMenu={() => {
            revealControls();
            setMenuOpen((open) => !open);
          }}
          currentResolution={currentSource?.resolution || null}
          serverLabel={serverLabel}
        />
      </div>

      {!settings?.autoskip && visibleSkip ? (
        <SkipActionButton
          skip={visibleSkip}
          onClick={() => {
            const player = playerRef.current;
            if (!player || typeof player.seek !== "function") return;

            dismissSkipWindow(visibleSkip);
            const nextTime = Number(visibleSkip.endTime) || currentTime;
            player.seek(nextTime);
            setCurrentTime(nextTime);
          }}
        />
      ) : null}

      <div
        className={`absolute right-3 top-14 z-30 transition-opacity duration-300 ${
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div className="pointer-events-auto">
          <SettingsMenu
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            track={track}
            trackSources={trackSources}
            downloads={trackDownloads}
            currentResolution={currentSource?.resolution || null}
            onResolutionChange={setCurrentResolution}
          />
        </div>
      </div>
    </div>
  );
}

function S2Player({
  title,
  poster,
  track,
  sources,
  downloads,
  subtitles,
  skiptimes,
  serverLabel,
  onTrackChange,
  onReady,
  onEnded,
  onPlaybackError,
}) {
  const settings = useStore(useSettings, (state) => state.settings);
  const shellRef = useRef(null);
  const videoRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [currentResolution, setCurrentResolution] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(settings?.audio ? 0 : 1);
  const [isMuted, setIsMuted] = useState(Boolean(settings?.audio));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dismissedSkipKeys, setDismissedSkipKeys] = useState({});

  const hasSub = sources.some((entry) => entry?.isDub !== true);
  const hasDub = sources.some((entry) => entry?.isDub === true);
  const trackSources = useMemo(() => buildTrackSources(sources, track), [sources, track]);
  const trackDownloads = useMemo(() => buildTrackDownloads(downloads, track), [downloads, track]);
  const subtitleTracks = useMemo(
    () =>
      (subtitles || [])
        .map((entry) => ({
          src: getTrackFile(entry),
          label: entry?.label || entry?.lang || "Subtitle",
          srcLang: entry?.lang || entry?.label || "en",
          default: entry?.default === true,
        }))
        .filter((entry) => entry.src),
    [subtitles],
  );
  const skipStateKey = useMemo(() => getSkipStateKey(title, skiptimes), [skiptimes, title]);
  const currentSource = useMemo(
    () => pickSourceByResolution(trackSources, currentResolution),
    [currentResolution, trackSources],
  );
  const activeSkip = useMemo(
    () => getActiveSkipWindow(skiptimes, currentTime),
    [currentTime, skiptimes],
  );
  const visibleSkip = useMemo(() => {
    const skipKey = getSkipWindowKey(activeSkip);
    if (!skipKey || dismissedSkipKeys[skipKey]) return null;
    return activeSkip;
  }, [activeSkip, dismissedSkipKeys]);
  const skipSegments = useMemo(
    () => getSkipSegments(skiptimes, duration),
    [duration, skiptimes],
  );

  const dismissSkipWindow = useCallback((skip) => {
    const skipKey = getSkipWindowKey(skip);
    if (!skipKey) return null;

    setDismissedSkipKeys((current) => {
      if (current[skipKey]) return current;
      return { ...current, [skipKey]: true };
    });

    return skipKey;
  }, []);

  useEffect(() => {
    if (
      !currentResolution ||
      !trackSources.some((entry) => String(entry?.resolution) === String(currentResolution))
    ) {
      setCurrentResolution(trackSources[0]?.resolution || null);
    }
  }, [currentResolution, trackSources]);

  useEffect(() => {
    setDismissedSkipKeys({});
  }, [skipStateKey]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    window.dispatchEvent(
      new CustomEvent("arise-player-state", {
        detail: {
          source: currentSource?.streamUrl || null,
          track,
          currentTime,
          duration,
          paused: !isPlaying,
          variant: "jw-skin-2",
        },
      }),
    );

    return undefined;
  }, [currentSource?.streamUrl, currentTime, duration, isPlaying, track]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = Boolean(settings?.audio);
    if (settings?.audio) {
      setIsMuted(true);
      setVolume(0);
      return;
    }

    if (video.volume === 0) {
      video.volume = 1;
    }
    setIsMuted(false);
    setVolume(video.volume);
  }, [settings?.audio]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentSource?.streamUrl) return undefined;

    const resumeAt = Number(video.currentTime) || 0;
    const shouldResumePlaying = !video.paused;
    const nextUrl = currentSource.streamUrl;

    const handleCanPlay = () => {
      if (resumeAt > 1) {
        video.currentTime = resumeAt;
      }
      if (shouldResumePlaying || settings?.autoplay) {
        video.play().catch(() => {});
      }
      if (onReady) onReady();
    };

    if (video.src !== nextUrl) {
      video.src = nextUrl;
      video.load();
      video.addEventListener("canplay", handleCanPlay, { once: true });
      return () => video.removeEventListener("canplay", handleCanPlay);
    }

    if (onReady) onReady();
    return undefined;
  }, [currentSource?.streamUrl, onReady, settings?.autoplay]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !visibleSkip || !settings?.autoskip) return;

    dismissSkipWindow(visibleSkip);
    const nextTime = Number(visibleSkip.endTime) || video.currentTime;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
  }, [dismissSkipWindow, settings?.autoskip, visibleSkip]);

  useEffect(() => {
    const handleFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => document.removeEventListener("fullscreenchange", handleFullscreen);
  }, []);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = !video.muted;
    setIsMuted(video.muted);
    setVolume(video.muted ? 0 : video.volume);
  };

  const toggleFullscreen = async () => {
    if (!shellRef.current) return;

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }

    await shellRef.current.requestFullscreen?.().catch(() => {});
  };

  return (
    <div ref={shellRef} className="relative isolate h-full w-full overflow-visible rounded-[8px]">
      {Boolean(settings?.ambilight) ? (
        <VisualEngine
          pR={shellRef}
          vU={pickAmbientSource(sources, downloads, track)}
          currentTime={currentTime}
          paused={!isPlaying}
        />
      ) : null}

      <div className="relative z-10 h-full w-full overflow-hidden rounded-[8px] bg-black">
        <video
          ref={videoRef}
          className="relative z-10 h-full w-full object-contain"
          playsInline
          crossOrigin="anonymous"
          poster={poster || undefined}
          preload="metadata"
          muted={Boolean(settings?.audio)}
          onCanPlay={() => {
            if (onReady) onReady();
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            if (onEnded) onEnded();
          }}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
          onVolumeChange={(event) => {
            setVolume(event.currentTarget.volume);
            setIsMuted(event.currentTarget.muted);
          }}
          onError={() => {
            if (onPlaybackError) onPlaybackError();
          }}
        >
          {subtitleTracks.map((subtitle) => (
            <track
              key={`${subtitle.src}|${subtitle.srcLang}`}
              src={subtitle.src}
              kind="subtitles"
              label={subtitle.label}
              srcLang={subtitle.srcLang}
              default={subtitle.default}
            />
          ))}
        </video>
      </div>

      <SurfaceHeader
        track={track}
        hasSub={hasSub}
        hasDub={hasDub}
        onTrackChange={onTrackChange}
        onToggleMenu={() => setMenuOpen((open) => !open)}
        currentResolution={currentSource?.resolution || null}
        serverLabel={serverLabel}
        compact
      />

      {!settings?.autoskip && visibleSkip ? (
        <SkipActionButton
          skip={visibleSkip}
          onClick={() => {
            if (videoRef.current) {
              dismissSkipWindow(visibleSkip);
              const nextTime = Number(visibleSkip.endTime) || videoRef.current.currentTime;
              videoRef.current.currentTime = nextTime;
              setCurrentTime(nextTime);
            }
          }}
        />
      ) : null}

      {!isPlaying && (
        <button
          type="button"
          aria-label="Play video"
          onClick={togglePlayback}
          className="absolute left-1/2 top-1/2 z-30 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none"
        >
          <Play className="ml-1 h-7 w-7" />
        </button>
      )}

      <div className="absolute bottom-0 left-0 right-0 z-30 p-3">
        <div className="rounded-[28px] border border-white/10 bg-black/28 p-3 backdrop-blur-lg">
          <div className="relative mb-3 h-4">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/15" />
            <SkipRangeMarkers segments={skipSegments} className="h-2.5" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white"
              style={{
                width: `${duration > 0 ? (Math.min(currentTime, duration) / duration) * 100 : 0}%`,
              }}
            />
            <input
              type="range"
              aria-label="Seek video"
              min="0"
              max={duration || 0}
              step="0.1"
              value={Math.min(currentTime, duration || 0)}
              onChange={(event) => {
                const next = Number.parseFloat(event.target.value);
                if (!videoRef.current || !Number.isFinite(next)) return;

                videoRef.current.currentTime = next;
                setCurrentTime(next);
              }}
              className="absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none bg-transparent focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none [&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-thumb]:mt-0 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-track]:bg-transparent [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-white md:flex-nowrap">
            <button
              type="button"
              aria-label={isPlaying ? "Pause video" : "Play video"}
              onClick={togglePlayback}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none"
            >
              {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
            </button>
            <button
              type="button"
              aria-label={isMuted || volume === 0 ? "Unmute video" : "Mute video"}
              onClick={toggleMute}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : volume < 0.5 ? (
                <Volume1 className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={(event) => {
                const next = Number.parseFloat(event.target.value);
                if (!videoRef.current || !Number.isFinite(next)) return;

                videoRef.current.volume = next;
                videoRef.current.muted = next === 0;
                setVolume(next);
                setIsMuted(next === 0);
              }}
              className="hidden h-1.5 min-w-[90px] flex-1 cursor-pointer appearance-none rounded-full bg-white/15 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none md:block [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
            />
            <div className="rounded-full bg-white/8 px-3 py-2 text-[12px] font-semibold text-white/80">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
            <div className="ml-auto flex items-center gap-2">
              {getDirectUrl(trackDownloads[0]) && (
                <button
                  type="button"
                  aria-label="Download video"
                  onClick={() => openDownload(getDirectUrl(trackDownloads[0]))}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none"
                >
                  <Download className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                aria-label="Video settings"
                onClick={() => setMenuOpen((open) => !open)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none"
              >
                <Settings2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                onClick={toggleFullscreen}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/50 focus:outline-none"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute right-3 top-14 z-30">
        <div className="pointer-events-auto">
          <SettingsMenu
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            track={track}
            trackSources={trackSources}
            downloads={trackDownloads}
            currentResolution={currentSource?.resolution || null}
            onResolutionChange={setCurrentResolution}
          />
        </div>
      </div>
    </div>
  );
}

function VidstackSurface({
  id,
  dataInfo,
  poster,
  groupedEp,
  session,
  savedep,
  track,
  sources,
  downloads,
  subtitles,
  thumbnails,
  skiptimes,
  serverLabel,
  onTrackChange,
  onReady,
  onPlaybackError,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [currentResolution, setCurrentResolution] = useState(null);
  const trackSources = useMemo(() => buildTrackSources(sources, track), [sources, track]);
  const trackDownloads = useMemo(() => buildTrackDownloads(downloads, track), [downloads, track]);
  
  const hasSub = sources.some((entry) => entry?.isDub !== true);
  const hasDub = sources.some((entry) => entry?.isDub === true);
  const playableEntries = useMemo(() => {
    const seen = new Set();
    return [...trackSources, ...trackDownloads].filter((entry) => {
      console.log('[DEBUG-ANIMEPAHE] evaluating entry:', entry);
      const directUrl = getDirectUrl(entry);
      console.log('[DEBUG-ANIMEPAHE] entry directUrl:', directUrl);
      if (!directUrl) return false;

      const key = `${directUrl}|${entry?.resolution || ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [trackDownloads, trackSources]);

  useEffect(() => {
    if (
      !currentResolution ||
      !playableEntries.some((entry) => String(entry?.resolution) === String(currentResolution))
    ) {
      setCurrentResolution(playableEntries[0]?.resolution || null);
    }
  }, [currentResolution, playableEntries]);

  const currentSource = useMemo(() => {
    return pickSourceByResolution(playableEntries, currentResolution);
  }, [currentResolution, playableEntries]);
  const directUrl = getDirectUrl(currentSource);
  console.log('[DEBUG-ANIMEPAHE] Selected directUrl:', directUrl, 'from source:', currentSource);
  const ambientSource = useMemo(
    () => pickAmbientSource(sources, downloads, track),
    [downloads, sources, track],
  );
  const vidstackSrc = useMemo(() => {
    if (!directUrl) return null;
    return {
      src: directUrl,
      type: currentSource?.type || guessMediaType(directUrl),
    };
  }, [currentSource?.type, directUrl]);

  return (
    <div className="relative isolate h-full w-full overflow-hidden rounded-[8px] bg-black">
      <SurfaceHeader
        track={track}
        hasSub={hasSub}
        hasDub={hasDub}
        onTrackChange={onTrackChange}
        onToggleMenu={() => setMenuOpen((open) => !open)}
        currentResolution={currentResolution}
        serverLabel={serverLabel}
        compact
      />

      <div className="pointer-events-none absolute right-3 top-14 z-30">
        <div className="pointer-events-auto">
          <SettingsMenu
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            track={track}
            trackSources={trackSources}
            downloads={trackDownloads}
            currentResolution={currentResolution}
            onResolutionChange={setCurrentResolution}
          />
        </div>
      </div>

      {/\/api\/player\/frame\b/i.test(directUrl || '') ? (
        <iframe src={directUrl} className='h-full w-full border-0' allowFullScreen allow='autoplay; fullscreen' />
      ) : (
        <VidstackPlayerSurface
          key={directUrl || "beru-vidstack-empty"}
          dataInfo={dataInfo}
          id={id}
          groupedEp={groupedEp}
          session={session}
          savedep={savedep}
          src={vidstackSrc}
          ambientSrc={ambientSource}
          subtitles={subtitles}
          thumbnails={thumbnails}
          skiptimes={skiptimes}
          poster={poster}
          onReady={onReady}
          onPlaybackError={onPlaybackError}
          loadStrategy="eager"
          crossOrigin={null}
        />
      )}
    </div>
  );
}

export default function BeruPlayer({
  variant = "vidstack",
  id,
  dataInfo,
  title,
  poster,
  groupedEp,
  session,
  savedep,
  track = "sub",
  sources = [],
  downloads = [],
  subtitles = [],
  thumbnails = null,
  skiptimes = [],
  serverLabel = "Beru",
  preferNativePlayback = false,
  forceFramedSkin = false,
  onTrackChange,
  onReady,
  onEnded,
  onPlaybackError,
}) {
  const shouldUseTrackAwareJwSkin =
    !forceFramedSkin &&
    variant === "jwplayer-s1" &&
    ((subtitles || []).length > 0 || Boolean(getThumbnailTrack(thumbnails)));

  if (shouldUseTrackAwareJwSkin) {
    return (
      <JwPlayerS1
        title={title}
        poster={poster}
        track={track}
        sources={sources}
        downloads={downloads}
        subtitles={subtitles}
        thumbnails={thumbnails}
        skiptimes={skiptimes}
        serverLabel={serverLabel}
        onTrackChange={onTrackChange}
        onReady={onReady}
        onEnded={onEnded}
        onPlaybackError={onPlaybackError}
      />
    );
  }

  if (variant === "jwplayer-s1" && !preferNativePlayback) {
    return (
      <BeruFramePlayer
        variant="s1"
        title={title}
        poster={poster}
        track={track}
        sources={sources}
        downloads={downloads}
        skiptimes={skiptimes}
        serverLabel={serverLabel}
        onTrackChange={onTrackChange}
        onReady={onReady}
        onEnded={onEnded}
        onPlaybackError={onPlaybackError}
        fallback={
          <JwPlayerS1
            title={title}
            poster={poster}
            track={track}
            sources={sources}
            downloads={downloads}
            subtitles={subtitles}
            thumbnails={thumbnails}
            skiptimes={skiptimes}
            serverLabel={serverLabel}
            onTrackChange={onTrackChange}
            onReady={onReady}
            onEnded={onEnded}
            onPlaybackError={onPlaybackError}
          />
        }
      />
    );
  }

  if (variant === "jwplayer-s2") {
    if (preferNativePlayback) {
      return (
        <S2Player
          title={title}
          poster={poster}
          track={track}
          sources={sources}
          downloads={downloads}
          subtitles={subtitles}
          skiptimes={skiptimes}
          serverLabel={serverLabel}
          onTrackChange={onTrackChange}
          onReady={onReady}
          onEnded={onEnded}
          onPlaybackError={onPlaybackError}
        />
      );
    }
    return (
      <BeruFramePlayer
        variant="s2"
        title={title}
        poster={poster}
        track={track}
        sources={sources}
        downloads={downloads}
        skiptimes={skiptimes}
        serverLabel={serverLabel}
        onTrackChange={onTrackChange}
        onReady={onReady}
        onEnded={onEnded}
        onPlaybackError={onPlaybackError}
        fallback={
          <S2Player
            title={title}
            poster={poster}
            track={track}
            sources={sources}
            downloads={downloads}
            subtitles={subtitles}
            skiptimes={skiptimes}
            serverLabel={serverLabel}
            onTrackChange={onTrackChange}
            onReady={onReady}
            onEnded={onEnded}
            onPlaybackError={onPlaybackError}
          />
        }
      />
    );
  }

  if (variant === "vidstack") {
    return (
      <VidstackSurface
        id={id}
        dataInfo={dataInfo}
        title={title}
        poster={poster}
        groupedEp={groupedEp}
        session={session}
        savedep={savedep}
        track={track}
        sources={sources}
        downloads={downloads}
        subtitles={subtitles}
        thumbnails={thumbnails}
        skiptimes={skiptimes}
        serverLabel={serverLabel}
        onTrackChange={onTrackChange}
        onReady={onReady}
        onPlaybackError={onPlaybackError}
      />
    );
  }

  return (
    <JwPlayerS1
      title={title}
      poster={poster}
      track={track}
      sources={sources}
      downloads={downloads}
      subtitles={subtitles}
      thumbnails={thumbnails}
      skiptimes={skiptimes}
      serverLabel={serverLabel}
      onTrackChange={onTrackChange}
      onReady={onReady}
      onEnded={onEnded}
      onPlaybackError={onPlaybackError}
    />
  );
}
