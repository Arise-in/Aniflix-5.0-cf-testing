"use client"
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "@vidstack/react/player/styles/base.css";
import styles from "./player.module.css";
import {
  MediaPlayer,
  MediaProvider,
  Poster,
  useMediaStore,
  useMediaRemote,
  Track,
  TextTrack,
} from "@vidstack/react";
import useVideoProgressSave from '../../../utils/VideoProgressSave';
import { VideoLayout } from "./components/layouts/video-layout";
import { DefaultKeyboardDisplay } from '@vidstack/react/player/layouts/default';
import '@vidstack/react/player/styles/default/keyboard.css';
import { updateEp, createWatchEp, getEpisode } from "@/lib/EpHistoryfunctions";
import { saveProgress } from "@/lib/AnilistUser";
import { FastForwardIcon, FastBackwardIcon } from '@vidstack/react/icons';
import { useSettings, useTitle, useNowPlaying, useServerConfig, useWatchRoute } from '@/lib/store';
import { useStore } from "zustand";
import { toast } from 'sonner';
import { getServers } from '@/utils/serverConfig';
import { buildWatchUrl, isHindiServerName, normalizeWatchType } from '@/utils/watchUrl';
import { VisualEngine } from './components/AmbientCanvas';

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

function normalizeMediaSources(value) {
  if (!value) return null;

  const normalizeType = (type, url) => {
    let t = type || guessMediaType(url);
    if (t === "hls" || t === "m3u8") return "application/x-mpegurl";
    if (t === "mp4") return "video/mp4";
    return t;
  };

  if (Array.isArray(value)) {
    const normalized = value
      .map((entry) => {
        if (!entry) return null;
        if (typeof entry === "string") {
          return { src: entry, type: normalizeType(null, entry) };
        }

        const src =
          entry.src ||
          entry.streamUrl ||
          entry.url ||
          entry.file ||
          entry.mp4 ||
          entry.download ||
          entry.link ||
          null;
        if (!src) return null;

        return {
          ...entry,
          src,
          type: normalizeType(entry.type, src),
        };
      })
      .filter(Boolean);

    return normalized.length > 0 ? normalized : null;
  }

  if (typeof value === "object") {
    const src =
      value.src ||
      value.streamUrl ||
      value.url ||
      value.file ||
      value.mp4 ||
      value.download ||
      value.link ||
      null;
    if (!src) return null;
    return {
      ...value,
      src,
      type: normalizeType(value.type, src),
    };
  }

  if (typeof value === "string") {
    return {
      src: value,
      type: normalizeType(null, value),
    };
  }

  return null;
}

function resolveThumbnailTrackUrl(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const resolved = resolveThumbnailTrackUrl(entry);
      if (resolved) return resolved;
    }
    return "";
  }
  if (typeof value === "object") {
    return (
      value.src ||
      value.file ||
      value.url ||
      value.vtt ||
      ""
    );
  }
  return "";
}

function resolveEpisodeTitle(title) {
  if (!title) return null;
  if (typeof title === "string") return title;
  if (typeof title === "number") return String(title);
  if (Array.isArray(title)) {
    for (const entry of title) {
      const resolved = resolveEpisodeTitle(entry);
      if (resolved) return resolved;
    }
    return null;
  }
  if (typeof title === "object") {
    const candidate =
      title.en ||
      title["x-jat"] ||
      title.english ||
      title.romaji ||
      title.ja ||
      title.jp ||
      title.native ||
      title.userPreferred ||
      title.title ||
      title.name ||
      null;
    const resolved = resolveEpisodeTitle(candidate);
    if (resolved) return resolved;
    for (const value of Object.values(title)) {
      const next = resolveEpisodeTitle(value);
      if (next) return next;
    }
  }
  return null;
}

function Player({
  dataInfo,
  id,
  groupedEp,
  src,
  ambientSrc = null,
  session,
  savedep,
  subtitles,
  thumbnails,
  skiptimes,
  poster,
  onReady,
  onPlaybackError,
  loadStrategy = null,
  crossOrigin = "anonymous",
  referrerPolicy = null,
}) {
  const settings = useStore(useSettings, (state) => state.settings);
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const nowPlaying = useStore(useNowPlaying, (state) => state.nowPlaying);
  const { selectedServer } = useServerConfig();
  const setWatchRoute = useWatchRoute((state) => state.setRoute);
  const { epId, provider, epNum, subtype } = nowPlaying;
  const { previousep, currentep, nextep } = groupedEp || {};
  const [getVideoProgress, UpdateVideoProgress] = useVideoProgressSave();

  const playerRef = useRef(null);
  const startupErrorTimerRef = useRef(null);
  const sourceChangedAtRef = useRef(0);
  const sourceReadyRef = useRef(false);
  const { duration, fullscreen } = useMediaStore(playerRef);
  const remote = useMediaRemote(playerRef);
  const normalizedSources = useMemo(() => normalizeMediaSources(src), [src]);
  const ambientSource = useMemo(() => {
    if (ambientSrc) return ambientSrc;
    if (!normalizedSources) return null;
    if (Array.isArray(normalizedSources)) return normalizedSources[0]?.src || null;
    return normalizedSources.src || null;
  }, [ambientSrc, normalizedSources]);
  const mediaKey = useMemo(() => {
    if (!normalizedSources) return "empty";
    if (Array.isArray(normalizedSources)) {
      return normalizedSources.map((entry) => `${entry.src}|${entry.type || ""}`).join("::");
    }
    return `${normalizedSources.src}|${normalizedSources.type || ""}`;
  }, [normalizedSources]);
  const thumbnailTrackSrc = useMemo(() => resolveThumbnailTrackUrl(thumbnails), [thumbnails]);
  const requiresGlobalNoReferrer = referrerPolicy === "no-referrer";

  const [opbutton, setopbutton] = useState(false);
  const [edbutton, setedbutton] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [progressSaved, setprogressSaved] = useState(false);
  const [globalReferrerReady, setGlobalReferrerReady] = useState(!requiresGlobalNoReferrer);

  const [localSavedEp, setLocalSavedEp] = useState(null);

  function emitPlaybackState(paused) {
    if (typeof window === "undefined") return;

    window.dispatchEvent(
      new CustomEvent("arise-player-state", {
        detail: {
          source: ambientSource || null,
          track: subtype || null,
          currentTime: Number(playerRef.current?.currentTime) || 0,
          duration: Number(playerRef.current?.duration) || Number(duration) || 0,
          paused,
          variant: "vidstack",
        },
      }),
    );
  }

  useLayoutEffect(() => {
    if (!requiresGlobalNoReferrer || typeof document === "undefined") {
      setGlobalReferrerReady(true);
      return undefined;
    }

    setGlobalReferrerReady(false);

    const selector = 'meta[name="referrer"]';
    let meta = document.head.querySelector(selector);
    const created = !meta;
    const previousContent = meta?.getAttribute("content") ?? null;

    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "referrer");
      document.head.appendChild(meta);
    }

    meta.setAttribute("content", "no-referrer");
    setGlobalReferrerReady(true);

    return () => {
      if (!meta) return;
      if (created) {
        meta.remove();
      } else if (previousContent) {
        meta.setAttribute("content", previousContent);
      } else {
        meta.removeAttribute("content");
      }
    };
  }, [requiresGlobalNoReferrer]);

  // Initialize watch episode tracking from localStorage
  useEffect(() => {
    const initEpTracking = async () => {
      const username = session?.user?.name || session?.user?.email;
      const aniId = String(dataInfo?.id) || String(id);
      const ep = Number(epNum) || Number(currentep?.number);
      if (username && aniId && ep) {
        await createWatchEp(aniId, ep, username);
        const ep_data = await getEpisode(aniId, ep, username);
        if (ep_data && ep_data[0]) {
          setLocalSavedEp(ep_data);
        }
      }
    };
    initEpTracking();
  }, [session, dataInfo?.id, id, epNum, currentep?.number]);

  useEffect(() => {
    setStarted(false);
    setprogressSaved(false);
    sourceChangedAtRef.current = Date.now();
    sourceReadyRef.current = false;
    if (startupErrorTimerRef.current) {
      clearTimeout(startupErrorTimerRef.current);
      startupErrorTimerRef.current = null;
    }
  }, [src]);

  useEffect(() => {
    return () => {
      if (startupErrorTimerRef.current) {
        clearTimeout(startupErrorTimerRef.current);
        startupErrorTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (playerRef.current) {
      // Check for video element after a short delay
      setTimeout(() => {
        const video = playerRef.current?.querySelector?.('video') ||
          playerRef.current?.el?.querySelector?.('video') ||
          document.querySelector('.player video');
      }, 1000);
    }
  }, []);

  useEffect(() => {
    return playerRef.current?.subscribe(({ currentTime, duration }) => {

      if (skiptimes && skiptimes.length > 0) {
        const opStart = skiptimes[0]?.startTime ?? 0;
        const opEnd = skiptimes[0]?.endTime ?? 0;

        const epStart = skiptimes[1]?.startTime ?? 0;
        const epEnd = skiptimes[1]?.endTime ?? 0;

        const opButtonText = skiptimes[0]?.text || "";
        const edButtonText = skiptimes[1]?.text || "";

        setopbutton(opButtonText === "Opening" && (currentTime > opStart && currentTime < opEnd));
        setedbutton(edButtonText === "Ending" && (currentTime > epStart && currentTime < epEnd));

        if (settings?.autoskip) {
          if (opButtonText === "Opening" && currentTime > opStart && currentTime < opEnd) {
            Object.assign(playerRef.current ?? {}, { currentTime: opEnd });
            return null;
          }
          if (edButtonText === "Ending" && currentTime > epStart && currentTime < epEnd) {
            Object.assign(playerRef.current ?? {}, { currentTime: epEnd });
            return null;
          }
        }
      }
    });
  }, [settings, skiptimes]);

  function onCanPlay() {
    sourceReadyRef.current = true;
    if (startupErrorTimerRef.current) {
      clearTimeout(startupErrorTimerRef.current);
      startupErrorTimerRef.current = null;
    }
    if (onReady) onReady();
    if (skiptimes && skiptimes.length > 0) {
      const track = new TextTrack({
        kind: 'chapters',
        default: true,
        label: 'English',
        language: 'en-US',
        type: 'json'
      });
      for (const cue of skiptimes) {
        track.addCue(new window.VTTCue(Number(cue.startTime), Number(cue.endTime), cue.text))
      }
      playerRef.current.textTracks.add(track);
    }
  }

  function onEnd() {
    setIsPlaying(false);
    emitPlaybackState(true);
  }

  function onEnded() {
    if (!nextep?.id && !nextep?.episodeId) return;
    if (settings?.autonext) {
      const watchType = normalizeWatchType(subtype || 'sub');
      const routeServerValue = watchType === 'hindi'
        ? (isHindiServerName(provider) ? provider : null)
        : provider || null;
      const nextUrl = buildWatchUrl({
        animeId: dataInfo?.id || id,
        episodeNumber: nextep?.number,
        type: watchType,
        server: routeServerValue,
        episode: nextep,
      });
      setWatchRoute({
        animeId: dataInfo?.id || id,
        epNum: String(nextep?.number || 1),
        epId: null,
        type: watchType,
        server: routeServerValue,
      });
      if (typeof window !== 'undefined') {
        window.history.pushState({ watch: true }, '', nextUrl);
      }
    }
  }

  function onPlay() {
    setIsPlaying(true);
    emitPlaybackState(false);
  }

  function onPause() {
    setIsPlaying(false);
    emitPlaybackState(true);
  }

  function onPlayerError() {
    if (!onPlaybackError) return;
    const currentTime = Number(playerRef.current?.currentTime) || 0;
    if (started || isPlaying || currentTime > 3) return;
    if (sourceReadyRef.current) return;

    const elapsedSinceChange = Date.now() - sourceChangedAtRef.current;
    const remainingGrace = Math.max(0, 1800 - elapsedSinceChange);

    if (startupErrorTimerRef.current) return;

    startupErrorTimerRef.current = setTimeout(() => {
      startupErrorTimerRef.current = null;
      const latestTime = Number(playerRef.current?.currentTime) || 0;
      if (sourceReadyRef.current || started || isPlaying || latestTime > 3) return;
      onPlaybackError();
    }, remainingGrace);
  }

  useEffect(() => {
    let interval;
    if (isPlaying) {
      interval = setInterval(async () => {
        const currentTime = playerRef.current?.currentTime
          ? Math.round(playerRef.current?.currentTime)
          : 0;

        await updateEp({
          aniId: String(dataInfo?.id) || String(id),
          aniTitle: dataInfo?.title?.[animetitle] || dataInfo?.title?.romaji,
          epTitle: safeEpisodeTitle,
          image: currentep?.img || currentep?.image ||
            dataInfo?.bannerImage || dataInfo?.coverImage?.extraLarge || '',
          epId: epId,
          epNum: Number(epNum) || Number(currentep?.number),
          timeWatched: currentTime,
          duration: duration,
          provider: provider,
          nextepId: nextep?.id || null,
          nextepNum: nextep?.number || null,
          subtype: subtype,
          genres: dataInfo?.genres || [],
          isAdult: Boolean(dataInfo?.isAdult || dataInfo?._aniflixData?.isAdult),
        }, session?.user?.name || session?.user?.email)

        UpdateVideoProgress(dataInfo?.id || id, {
          aniId: String(dataInfo?.id) || String(id),
          aniTitle: dataInfo?.title?.[animetitle] || dataInfo?.title?.romaji,
          epTitle: safeEpisodeTitle,
          image: currentep?.img || currentep?.image ||
            dataInfo?.bannerImage || dataInfo?.coverImage?.extraLarge || '',
          epId: epId,
          epNum: Number(epNum) || Number(currentep?.number),
          timeWatched: currentTime,
          duration: duration,
          provider: provider,
          nextepId: nextep?.id || nextep?.episodeId || null,
          nextepNum: nextep?.number || null,
          subtype: subtype,
          genres: dataInfo?.genres || [],
          isAdult: Boolean(dataInfo?.isAdult || dataInfo?._aniflixData?.isAdult),
          createdAt: new Date().toISOString(),
        });
      }, 5000);
    } else {
      clearInterval(interval);
    }

    return () => {
      clearInterval(interval);
    };
  }, [isPlaying, duration, UpdateVideoProgress, animetitle, currentep, dataInfo, epId, epNum, id, nextep, provider, safeEpisodeTitle, session, subtype]);

  function onLoadedMetadata() {
    const effectiveSavedEp = savedep || localSavedEp;
    if (effectiveSavedEp && effectiveSavedEp[0]) {
      const seekTime = effectiveSavedEp[0]?.timeWatched;
      if (seekTime) {
        remote.seek(seekTime - 3);
      }
    }
    else {
      const seek = getVideoProgress(dataInfo?.id);
      if (seek?.epNum === Number(epNum)) {
        const seekTime = seek?.timeWatched;
        const percentage = duration !== 0 ? seekTime / Math.round(duration) : 0;

        if (percentage >= 0.95) {
          remote.seek(0);
        } else {
          remote.seek(seekTime - 3);
        }
      }
    }
  }

  function onTimeUpdate() {
    const currentTime = playerRef.current?.currentTime;
    const timeToShowButton = duration - 8;
    const percentage = currentTime / duration;

    if (session && !progressSaved && percentage >= 0.9) {
      try {
        setprogressSaved(true);
        // Removed AniList progress save as per user request
      } catch (error) {
        console.error("Error updating progress status:", error);
      }
    }

    const nextButton = document.querySelector(".nextbtn");

    if (nextButton) {
      if (duration !== 0 && (currentTime > timeToShowButton && (nextep?.id || nextep?.episodeId))) {
        nextButton.classList.remove("hidden");
      } else {
        nextButton.classList.add("hidden");
      }
    }
  }

  function onSourceChange() {
    sourceChangedAtRef.current = Date.now();
    sourceReadyRef.current = false;
    if (startupErrorTimerRef.current) {
      clearTimeout(startupErrorTimerRef.current);
      startupErrorTimerRef.current = null;
    }
  }

  function handleop() {
    Object.assign(playerRef.current ?? {}, { currentTime: skiptimes[0]?.endTime ?? 0 });
  }

  function handleed() {
    Object.assign(playerRef.current ?? {}, { currentTime: skiptimes[1]?.endTime ?? 0 });
  }

  const servers = getServers();
  const serverTheme = selectedServer?.theme || servers.find(s => s.name === 'igris')?.theme || '#ff0000';
  const safeEpisodeTitle = resolveEpisodeTitle(currentep?.title) || `EP ${epNum}`;

  return (
    <div className="relative w-full overflow-visible" style={{ '--server-theme': serverTheme }}>
      {/* Ambient Glow Layer — rendered BEHIND the player so the glow bleeds below */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          overflow: 'visible',
        }}
      >
        <VisualEngine pR={playerRef} vU={ambientSource} />
      </div>

      {/* Player Layer */}
      <div className="relative" style={{ zIndex: 10 }}>
        {requiresGlobalNoReferrer && !globalReferrerReady ? null : (
        <MediaPlayer
          key={mediaKey}
          ref={playerRef}
          playsInline
          aspectRatio={16 / 9}
          load={loadStrategy || settings?.load || 'idle'}
          muted={settings?.audio || false}
          autoPlay={settings?.autoplay || false}
          title=""
          className={`${styles.player} player relative`}
          style={{ '--media-brand': serverTheme }}
          crossOrigin={crossOrigin || undefined}
          referrerPolicy={referrerPolicy || undefined}
          streamType="on-demand"
          keyTarget={playerRef}
          onEnd={onEnd}
          onEnded={onEnded}
          onCanPlay={onCanPlay}
          onError={onPlayerError}
          src={normalizedSources}
          onPlay={onPlay}
          onStarted={() => setStarted(true)}
          onPause={onPause}
          onLoadedMetadata={onLoadedMetadata}
          onTimeUpdate={onTimeUpdate}
          onSourceChange={onSourceChange}
        >
          <MediaProvider>
            {subtitles && subtitles?.map((track) => (
              <Track {...track} key={track.src} />
            ))}
          </MediaProvider>
          <Poster
            src={poster}
            alt={currentep?.description || "Episode thumbnail"}
            className={`vds-poster pointer-events-none absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${started ? 'opacity-0' : 'opacity-100'}`}
            hidden={started}
            fetchpriority="high"
            loading="eager"
          />
          {opbutton && <button onClick={handleop} className='absolute bottom-[70px] sm:bottom-[83px] right-4 z-[40] bg-white text-black py-2 px-3 rounded-[6px] font-medium text-[15px]'>Skip Opening</button>}
          {edbutton && <button onClick={handleed} className='absolute bottom-[70px] sm:bottom-[83px] right-4 z-[40] bg-white text-black py-2 px-3 rounded-[6px] font-medium text-[15px]'>Skip Ending</button>}
          <VideoLayout
            subtitles={subtitles}
            thumbnails={thumbnailTrackSrc}
            groupedEp={groupedEp}
            poster={poster}
          />
          <DefaultKeyboardDisplay
            icons={{
              Play: null,
              Pause: null,
              Mute: null,
              VolumeUp: null,
              VolumeDown: null,
              EnterFullscreen: null,
              ExitFullscreen: null,
              EnterPiP: null,
              ExitPiP: null,
              CaptionsOn: null,
              CaptionsOff: null,
              SeekForward: FastForwardIcon,
              SeekBackward: FastBackwardIcon,
            }}
          />
        </MediaPlayer>
        )}
      </div>
    </div>
  )
}

export default Player
