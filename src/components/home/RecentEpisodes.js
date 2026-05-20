"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useStore } from 'zustand';
import { useTitle, usePlaybackCache } from '@/lib/store';
import SectionHeading from './SectionHeading';
import styles from '../../styles/RecentEpisodes.module.css';
import { useRouter } from 'next/navigation';
import { buildWatchUrl, resolvePreferredWatchType } from '@/utils/watchUrl';
import { motion, AnimatePresence } from 'framer-motion';
import { getCacheItem, setCacheItem, CACHE_TTL } from '@/lib/cacheManager';
import { searchDirectAniListByTitle } from '@/lib/browserAnilist';

let youtubeApiPromise;
const DEFAULT_RECENT_PAGE_SIZE = 12;
const LOAD_RETRY_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 450;
const YT_NOCOOKIE_HOST = 'https://www.youtube-nocookie.com';
const YT_MAIN_HOST = 'https://www.youtube.com';
const YT_API_TIMEOUT_MS = 6000;
const trailerResumeTimes = new Map();
const ambientRgbCache = new Map();
const ambientRgbPromiseCache = new Map();
const recentAniListResolutionCache = new Map();

function getPreferredYouTubeHost() {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return YT_MAIN_HOST;
    }
  }
  return YT_NOCOOKIE_HOST;
}

function loadYouTubeApi() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);

  if (!youtubeApiPromise) {
    youtubeApiPromise = new Promise((resolve) => {
      let settled = false;
      let pollTimer = null;
      let timeoutTimer = null;
      let script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');

      const resolveOnce = (value) => {
        if (settled) return;
        settled = true;
        if (pollTimer) clearInterval(pollTimer);
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (script) {
          script.removeEventListener('error', onScriptError);
        }
        resolve(value);
      };

      const onScriptError = () => resolveOnce(null);

      if (!script) {
        script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        document.head.appendChild(script);
      }

      const previousReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof previousReady === 'function') previousReady();
        resolveOnce(window.YT || null);
      };

      const checkReady = () => {
        if (window.YT && window.YT.Player) {
          resolveOnce(window.YT);
          return true;
        }
        return false;
      };

      if (!checkReady()) {
        script.addEventListener('error', onScriptError, { once: true });
        pollTimer = setInterval(checkReady, 120);
        timeoutTimer = setTimeout(() => resolveOnce(null), YT_API_TIMEOUT_MS);
      }
    });
  }

  return youtubeApiPromise;
}

function resolveCandidateTimestamp(value) {
  if (value === null || value === undefined) return null;

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }

  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }

    if (/^\d+$/.test(value)) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return null;
      return numeric < 1e12 ? numeric * 1000 : numeric;
    }
  }

  return null;
}

function getRelativeTimeLabel(value) {
  const target = resolveCandidateTimestamp(value);
  if (!target) return null;

  const diffMs = Math.max(0, Date.now() - target);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;

  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

function formatFuzzyDate(value) {
  const year = Number(value?.year);
  const month = Number(value?.month);
  const day = Number(value?.day);

  if (!Number.isFinite(year) || year <= 0) return null;

  if (Number.isFinite(month) && month > 0 && Number.isFinite(day) && day > 0) {
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  if (Number.isFinite(month) && month > 0) {
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  return `${year}`;
}

function getTimeLabelFromItem(item) {
  const directCandidates = [
    item?.updatedAt,
    item?.airedAt,
    item?.releaseDate,
    item?.time,
    item?.date,
    item?.lastAired,
    item?.createdAt,
  ];

  for (const candidate of directCandidates) {
    const label = getRelativeTimeLabel(candidate);
    if (label) return label;
  }

  const nextAiringAt = Number(item?.anilistExtra?.nextAiringEpisode?.airingAt);
  if (Number.isFinite(nextAiringAt) && nextAiringAt > 0) {
    return `Next ${new Date(nextAiringAt * 1000).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })}`;
  }

  const startDateLabel = formatFuzzyDate(item?.anilistExtra?.startDate || item?.startDate);
  if (startDateLabel) {
    return `Since ${startDateLabel}`;
  }

  if (item?.anilistExtra?.season && item?.anilistExtra?.seasonYear) {
    return `${item.anilistExtra.season} ${item.anilistExtra.seasonYear}`;
  }

  const compactMeta = [item?.type, item?.duration].filter(Boolean).join(' | ');
  if (compactMeta) return compactMeta;

  return 'No date from source';
}

function parseEpisode(item) {
  const ep = item?.currentEpisode || item?.episodes?.sub || item?.episodes?.dub;
  if (ep === null || ep === undefined || ep === '') return '?';
  return ep;
}

function getRecentEpisodeTitleCandidate(item) {
  return (
    item?.title?.english ||
    item?.title?.romaji ||
    item?.title?.userPreferred ||
    item?.name ||
    ''
  ).trim();
}

function normalizeRecentAniListLookup(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function resolveRecentWatchAnimeId(item) {
  const anilistId = Number(item?.anilistId);
  if (Number.isFinite(anilistId) && anilistId > 0) {
    return anilistId;
  }

  if (item?.source === 'animepahe') {
    return null;
  }

  return item?.id || null;
}

function extractYouTubeId(value) {
  if (!value) return null;

  if (typeof value === 'string') {
    const raw = value.trim();
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (url.hostname.includes('youtu.be')) {
        return url.pathname.replace('/', '') || null;
      }
      const vParam = url.searchParams.get('v');
      if (vParam) return vParam;
      if (url.pathname.startsWith('/embed/')) {
        return url.pathname.split('/')[2] || null;
      }
      return null;
    } catch {
      return raw;
    }
  }

  if (typeof value === 'object') {
    const site = value.site || value.platform || '';
    if (site && String(site).toLowerCase() !== 'youtube') return null;
    if (value.id) return String(value.id);
    if (value.url) return extractYouTubeId(value.url);
  }

  return null;
}

function formatEpisodeDuration(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'string' ? Number.parseFloat(value) : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return `${Math.round(parsed)}m`;
}

function normalizeImageSource(value) {
  if (!value) return null;
  if (typeof value === 'string' && (value.startsWith('/') || value.startsWith('data:'))) {
    return value;
  }
  if (typeof value === 'string') {
    try {
      new URL(value);
      return `/api/imgproxy?url=${encodeURIComponent(value)}`;
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) return normalizeImageSource(value[0]);
  if (typeof value === 'object') {
    return (
      value.extraLarge ||
      value.large ||
      value.medium ||
      value.url ||
      value.image ||
      value.img ||
      value.thumbnail ||
      null
    );
  }
  return null;
}

function parseColorToRgbString(value) {
  if (!value || typeof value !== 'string') return null;
  const input = value.trim();
  if (!input) return null;

  const hex = input.match(/^#([\da-f]{3,8})$/i);
  if (hex) {
    const raw = hex[1];
    const normalized = raw.length === 3 || raw.length === 4
      ? raw.slice(0, 3).split('').map((char) => char + char).join('')
      : raw.slice(0, 6);
    const parsed = Number.parseInt(normalized, 16);
    if (Number.isNaN(parsed)) return null;
    return `${(parsed >> 16) & 255}, ${(parsed >> 8) & 255}, ${parsed & 255}`;
  }

  const rgb = input.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const [r, g, b] = rgb[1]
      .split(',')
      .slice(0, 3)
      .map((part) => Number.parseFloat(part.trim()))
      .map((channel) => Math.max(0, Math.min(255, Math.round(channel))));

    if ([r, g, b].every((channel) => Number.isFinite(channel))) {
      return `${r}, ${g}, ${b}`;
    }
  }

  return null;
}

function resolveAmbientSampleSource(candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  for (const candidate of list) {
    const normalized = normalizeImageSource(candidate);
    if (!normalized || normalized === '/default-banner.svg' || normalized === '/default-avatar.svg') continue;
    if (normalized.startsWith('/api/imgproxy?') || normalized.startsWith('/') || normalized.startsWith('data:')) {
      return normalized;
    }
    if (/^https?:\/\//i.test(normalized)) {
      return `/api/imgproxy?url=${encodeURIComponent(normalized)}`;
    }
    return normalized;
  }
  return null;
}

async function extractAmbientRgb(source) {
  if (!source || typeof window === 'undefined') return null;
  if (ambientRgbCache.has(source)) return ambientRgbCache.get(source);
  if (ambientRgbPromiseCache.has(source)) return ambientRgbPromiseCache.get(source);

  const pending = new Promise((resolve) => {
    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';

    const finish = (value) => {
      ambientRgbPromiseCache.delete(source);
      if (value) ambientRgbCache.set(source, value);
      resolve(value);
    };

    image.onload = () => {
      try {
        const width = 24;
        const height = 14;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) {
          finish(null);
          return;
        }

        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        let totalWeight = 0;
        let red = 0;
        let green = 0;
        let blue = 0;

        for (let index = 0; index < pixels.length; index += 4) {
          const r = pixels[index];
          const g = pixels[index + 1];
          const b = pixels[index + 2];
          const alpha = pixels[index + 3] / 255;
          if (alpha < 0.65) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const saturation = max === 0 ? 0 : (max - min) / max;
          const luminance = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
          const balance = 1 - Math.min(1, Math.abs(luminance - 0.5) * 1.6);
          const weight = Math.max(0, saturation * 0.8 + balance * 0.6) * alpha;
          if (weight <= 0.08) continue;

          red += r * weight;
          green += g * weight;
          blue += b * weight;
          totalWeight += weight;
        }

        if (totalWeight <= 0) {
          let count = 0;
          for (let index = 0; index < pixels.length; index += 4) {
            red += pixels[index];
            green += pixels[index + 1];
            blue += pixels[index + 2];
            count += 1;
          }
          totalWeight = count || 1;
        }

        const clamp = (channel) => Math.max(32, Math.min(224, Math.round(channel / totalWeight)));
        finish(`${clamp(red)}, ${clamp(green)}, ${clamp(blue)}`);
      } catch {
        finish(null);
      }
    };

    image.onerror = () => finish(null);
    image.src = source;
  });

  ambientRgbPromiseCache.set(source, pending);
  return pending;
}

function TrailerPreview({ trailerId, posterCandidates, title, isActive }) {
  const mountRef = useRef(null);
  const playerRef = useRef(null);
  const progressTimerRef = useRef(null);
  const progressTrackRef = useRef(null);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [playerHost, setPlayerHost] = useState(getPreferredYouTubeHost);
  const [showVideo, setShowVideo] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [shouldShowTrailer, setShouldShowTrailer] = useState(false);
  const [posterIndex, setPosterIndex] = useState(0);

  const posterList = useMemo(() => {
    const candidates = Array.isArray(posterCandidates) ? posterCandidates : [posterCandidates];
    const normalized = [];
    for (const entry of candidates) {
      const value = normalizeImageSource(entry);
      if (value && !normalized.includes(value)) normalized.push(value);
    }
    if (!normalized.includes('/default-banner.svg')) {
      normalized.push('/default-banner.svg');
    }
    return normalized;
  }, [posterCandidates]);

  const posterKey = useMemo(() => posterList.join('|'), [posterList]);
  const posterSrc = posterList[Math.min(posterIndex, posterList.length - 1)] || '/default-banner.svg';

  useEffect(() => {
    setPosterIndex(0);
  }, [posterKey]);

  const stopProgressTimer = useCallback(() => {
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    let delayTimer;
    if (isActive) {
      delayTimer = setTimeout(() => {
        setShouldShowTrailer(true);
      }, 400);
    } else {
      setShouldShowTrailer(false);
      setShowVideo(false);
    }
    return () => clearTimeout(delayTimer);
  }, [isActive]);

  useEffect(() => {
    setPlayerHost(getPreferredYouTubeHost());
    setShowVideo(false);
    setIsScrubbing(false);
    setProgress(0);
    setIsPlaying(false);
    setIsReady(false);
    setFallbackMode(false);
  }, [trailerId]);

  useEffect(() => {
    return () => {
      stopProgressTimer();
      if (playerRef.current && typeof playerRef.current.destroy === 'function') {
        playerRef.current.destroy();
      }
      playerRef.current = null;
    };
  }, [stopProgressTimer]);

  useEffect(() => {
    if (!shouldShowTrailer || !trailerId || !mountRef.current || fallbackMode) return;

    let mounted = true;
    let hasReady = false;
    let readyTimeout = null;

    const init = async () => {
      const YT = await loadYouTubeApi();
      if (!mounted || !YT || !mountRef.current) {
        if (mounted) {
          setFallbackMode(true);
          setShowVideo(true);
        }
        return;
      }

      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const widgetReferrer = typeof window !== 'undefined' ? window.location.href : '';

      if (!playerRef.current) {
        readyTimeout = setTimeout(() => {
          if (!mounted || hasReady) return;
          try {
            playerRef.current?.destroy?.();
          } catch { }
          playerRef.current = null;
          setIsReady(false);
          setIsPlaying(false);
          setFallbackMode(true);
          setShowVideo(true);
        }, 4500);

        playerRef.current = new YT.Player(mountRef.current, {
          host: playerHost,
          videoId: trailerId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            fs: 0,
            disablekb: 1,
            playsinline: 1,
            mute: 1,
            modestbranding: 1,
            rel: 0,
            iv_load_policy: 3,
            autohide: 1,
          },
          events: {
            onReady: (event) => {
              hasReady = true;
              if (readyTimeout) {
                clearTimeout(readyTimeout);
                readyTimeout = null;
              }
              setIsReady(true);
              try {
                event.target.setPlaybackQuality?.('hd720');
                event.target.mute();
                const resumeAt = Number(trailerResumeTimes.get(trailerId) || 0);
                if (resumeAt > 0.75) {
                  event.target.seekTo(resumeAt, true);
                }
                event.target.playVideo();
              } catch { }
              // Safety fallback to show video after a delay even if PLAYING event is missed
              setTimeout(() => { if (mounted) setShowVideo(true); }, 1500);
            },
            onStateChange: (event) => {
              if (!window.YT) return;
              if (event.data === window.YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setTimeout(() => {
                  if (mounted) setShowVideo(true);
                }, 300);
              }
              if (event.data === window.YT.PlayerState.PAUSED) {
                setIsPlaying(false);
                setShowVideo(true);
              }
              if (event.data === window.YT.PlayerState.ENDED) {
                setIsPlaying(false);
                setShowVideo(false);
                setProgress(0);
                trailerResumeTimes.delete(trailerId);
              }
            },
            onError: (event) => {
              if (event?.data === 153 && playerHost === YT_NOCOOKIE_HOST) {
                try {
                  playerRef.current?.destroy?.();
                } catch { }
                playerRef.current = null;
                setIsReady(false);
                setIsPlaying(false);
                setShowVideo(false);
                setPlayerHost(YT_MAIN_HOST);
                return;
              }
              setFallbackMode(true);
              setShowVideo(true);
            },
          },
        });
      } else {
        try {
          playerRef.current.loadVideoById(trailerId);
          const resumeAt = Number(trailerResumeTimes.get(trailerId) || 0);
          if (resumeAt > 0.75) {
            playerRef.current.seekTo(resumeAt, true);
          }
          playerRef.current.playVideo();
        } catch {
          setFallbackMode(true);
          setShowVideo(true);
        }
      }
    };

    init();

    return () => {
      mounted = false;
      if (readyTimeout) {
        clearTimeout(readyTimeout);
      }
    };
  }, [shouldShowTrailer, trailerId, playerHost, fallbackMode]);

  useEffect(() => {
    if (!playerRef.current || !isReady) return;
    try {
      if (isMuted) playerRef.current.mute();
      else playerRef.current.unMute();
    } catch { }
  }, [isMuted, isReady]);

  useEffect(() => {
    if (!isActive && playerRef.current) {
      let currentTime = 0;
      try {
        currentTime = playerRef.current.getCurrentTime?.() || 0;
      } catch { }
      if (trailerId && currentTime > 0.75) {
        trailerResumeTimes.set(trailerId, currentTime);
      }
      try {
        playerRef.current.stopVideo?.();
        playerRef.current.destroy?.();
      } catch { }
      playerRef.current = null;
      setIsReady(false);
      setIsPlaying(false);
      setShowVideo(false);
      setProgress(0);
      stopProgressTimer();
    }
  }, [isActive, stopProgressTimer, trailerId]);

  useEffect(() => {
    if (!shouldShowTrailer || !isPlaying || !playerRef.current || isScrubbing) {
      stopProgressTimer();
      return;
    }

    progressTimerRef.current = setInterval(() => {
      try {
        const duration = playerRef.current.getDuration?.() || 0;
        const current = playerRef.current.getCurrentTime?.() || 0;
        if (duration > 0) {
          setProgress(Math.min(100, Math.max(0, (current / duration) * 100)));
        }
      } catch { }
    }, 180);

    return () => stopProgressTimer();
  }, [shouldShowTrailer, isPlaying, stopProgressTimer, isScrubbing]);

  const seekToProgressRatio = useCallback((ratio) => {
    if (!playerRef.current) return;
    const clamped = Math.max(0, Math.min(1, ratio));

    try {
      const duration = playerRef.current.getDuration?.() || 0;
      if (!duration) return;
      const target = duration * clamped;
      playerRef.current.seekTo(target, true);
      setProgress(clamped * 100);
      if (trailerId) {
        trailerResumeTimes.set(trailerId, target);
      }
    } catch { }
  }, [trailerId]);

  const seekFromClientX = useCallback((clientX) => {
    if (!progressTrackRef.current) return;
    const rect = progressTrackRef.current.getBoundingClientRect();
    const ratio = (clientX - rect.left) / rect.width;
    seekToProgressRatio(ratio);
  }, [seekToProgressRatio]);

  const onTrackPointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsScrubbing(true);
    seekFromClientX(e.clientX);
  };

  useEffect(() => {
    if (!isScrubbing) return;

    const onMove = (e) => {
      seekFromClientX(e.clientX);
    };

    const onUp = (e) => {
      seekFromClientX(e.clientX);
      setIsScrubbing(false);
      try {
        if (playerRef.current && isActive && isPlaying) {
          playerRef.current.playVideo();
        }
      } catch { }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isActive, isPlaying, isScrubbing, seekFromClientX]);

  const togglePlay = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!playerRef.current) return;

    try {
      if (isPlaying) {
        playerRef.current.pauseVideo();
        setIsPlaying(false);
        setShowVideo(true);
      } else {
        playerRef.current.playVideo();
        setIsPlaying(true);
        setShowVideo(true);
      }
    } catch { }
  };

  const toggleMute = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsMuted((v) => !v);
  };

  const openYoutubeTrailer = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!trailerId) return;
    window.open(`https://www.youtube.com/watch?v=${trailerId}`, '_blank', 'noopener,noreferrer');
  };

  const fallbackSrc = trailerId
    ? `${YT_MAIN_HOST}/embed/${trailerId}?autoplay=1&mute=${isMuted ? 1 : 0}&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&autohide=1`
    : '';
  const handlePosterError = () => {
    setPosterIndex((idx) => {
      const next = idx + 1;
      if (next < posterList.length) return next;
      return idx;
    });
  };

  return (
    <div className={styles.mediaWrap}>
      <AnimatePresence>
        {(!isActive || !showVideo) && (
          <motion.div
            key="poster"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className={styles.posterWrapper}
          >
            <Image
              src={posterSrc}
              alt={title}
              width={420}
              height={236}
              className={styles.poster}
              onError={handlePosterError}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {trailerId && !fallbackMode && shouldShowTrailer && (
          <motion.div
            key="trailer"
            initial={{ opacity: 0 }}
            animate={{ opacity: showVideo ? 1 : 0 }}
            transition={{ duration: 0.8 }}
            className={`${styles.trailerLayer} ${showVideo ? styles.trailerVisible : ''}`}
          >
            <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
          </motion.div>
        )}
      </AnimatePresence>

      {trailerId && fallbackMode && isActive && (
        <div className={`${styles.trailerLayer} ${styles.trailerVisible} ${styles.fallbackEmbedLayer}`}>
          <iframe
            src={fallbackSrc}
            title={`${title} trailer`}
            loading="lazy"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      )}

      {trailerId && isActive && !fallbackMode && showVideo && (
        <>
          <span className={styles.brandingMaskTop} />
          <span className={styles.brandingMaskBottom} />
        </>
      )}

      {trailerId && isActive && !fallbackMode && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className={styles.controlsOverlay}
        >
          <button className={styles.controlLeft} onClick={togglePlay} aria-label={isPlaying ? 'Pause preview' : 'Play preview'}>
            {isPlaying ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M10 5v14M14 5v14" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            )}
          </button>

          <button className={styles.controlRight} onClick={toggleMute} aria-label={isMuted ? 'Unmute preview' : 'Mute preview'}>
            {isMuted ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m23 9-6 6" /><path d="m17 9 6 6" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></svg>
            )}
          </button>

          <div
            ref={progressTrackRef}
            className={styles.progressTrack}
            role="slider"
            tabIndex={0}
            aria-label="Seek trailer"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            onPointerDown={onTrackPointerDown}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <span className={styles.progressFill} style={{ width: `${progress}%` }} />
            <span className={styles.progressThumb} style={{ left: `${progress}%` }} />
          </div>
        </motion.div>
      )}

      {trailerId && isActive && fallbackMode && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-40 backdrop-blur-sm">
          <button
            type="button"
            className={styles.openYoutubeButton}
            onClick={openYoutubeTrailer}
            aria-label="Open trailer on YouTube"
          >
            Open on YouTube
          </button>
        </div>
      )}
    </div>
  );
}


function RecentEpisodes({ cardid, data: propData, hindiIds = [] }) {
  const hindiSet = useMemo(() => new Set((hindiIds || []).map((id) => String(id))), [hindiIds]);
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const [items, setItems] = useState([]);
  const [ambientColors, setAmbientColors] = useState({});
  const [activePreviewId, setActivePreviewId] = useState(null);
  const [nextPage, setNextPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const setPrefetchCache = usePlaybackCache(state => state.setPrefetchCache);
  const router = useRouter();
  const hoverHashesRef = useRef({});
  const [loadError, setLoadError] = useState('');
  const [pageSize, setPageSize] = useState(DEFAULT_RECENT_PAGE_SIZE);

  const holdTimerRef = useRef(null);
  const hoverTimerRef = useRef(null);
  const longPressedIdRef = useRef(null);
  const loadMoreRef = useRef(null);
  const loadMoreInFlightRef = useRef(false);
  const refreshShouldRunRef = useRef(false);
  const initialRefreshDoneRef = useRef(false);
  const getRecentCacheKey = useCallback((page) => `recently_updated_${page}`, []);

  const dedupeEpisodes = useCallback((list = []) => {
    const seen = new Set();
    const result = [];
    for (const entry of list) {
      const key = `${entry?.id}-${entry?.currentEpisode || entry?.episodes?.sub || entry?.episodes?.dub || ''}`;
      if (!entry?.id || seen.has(key)) continue;
      seen.add(key);
      result.push(entry);
    }
    return result;
  }, []);

  useEffect(() => {
    const seeded = dedupeEpisodes(Array.isArray(propData) ? propData : []);
    refreshShouldRunRef.current = seeded.length > 0;
    initialRefreshDoneRef.current = false;
    setItems(seeded);
    setLoadError('');

    if (seeded.length === 0) {
      setNextPage(1);
      setHasMore(true);
      return;
    }

    setCacheItem(getRecentCacheKey(1), seeded, CACHE_TTL.HOME_PAGE, 'home').catch(() => {});

    const detectedPageSize = seeded.length >= 30 ? 40 : DEFAULT_RECENT_PAGE_SIZE;
    setPageSize(detectedPageSize);

    // Estimate next page from currently seeded content (AnimePahe = 12, Zoro fallback = 40).
    const estimatedLoadedPages = Math.max(1, Math.ceil(seeded.length / detectedPageSize));
    setNextPage(estimatedLoadedPages + 1);
    setHasMore(true);
  }, [propData, dedupeEpisodes, getRecentCacheKey]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!refreshShouldRunRef.current || initialRefreshDoneRef.current || items.length === 0) return undefined;

    let cancelled = false;

    const refreshLatestPage = async () => {
      try {
        const response = await fetch('/api/recently-updated?page=1', {
          cache: 'no-store',
        });
        if (!response.ok) return;

        const json = await response.json();
        const fresh = dedupeEpisodes(Array.isArray(json?.data) ? json.data : []);
        if (cancelled) return;

        if (fresh.length > 0) {
          setItems((prev) => dedupeEpisodes([...fresh, ...prev]));
          await setCacheItem(getRecentCacheKey(1), fresh, CACHE_TTL.HOME_PAGE, 'home').catch(() => {});
        }
      } catch {
        // Ignore refresh errors; the cached view is still usable.
      } finally {
        if (!cancelled) {
          initialRefreshDoneRef.current = true;
        }
      }
    };

    refreshLatestPage();

    return () => {
      cancelled = true;
    };
  }, [dedupeEpisodes, getRecentCacheKey, items.length]);

  useEffect(() => {
    if (typeof window === 'undefined' || items.length === 0) return undefined;

    const cachedResolutions = new Map();
    const pendingByLookup = new Map();

    for (const item of items) {
      if (!item || Number(item?.anilistId) > 0 || item?.source !== 'animepahe') continue;
      const title = getRecentEpisodeTitleCandidate(item);
      const lookupKey = normalizeRecentAniListLookup(title);
      if (!lookupKey) continue;

      if (recentAniListResolutionCache.has(lookupKey)) {
        const cached = recentAniListResolutionCache.get(lookupKey);
        if (cached?.id) {
          cachedResolutions.set(lookupKey, cached);
        }
        continue;
      }

      if (!pendingByLookup.has(lookupKey)) {
        pendingByLookup.set(lookupKey, title);
      }
    }

    const applyResolutions = (resolvedMediaByLookup) => {
      if (!resolvedMediaByLookup || resolvedMediaByLookup.size === 0) return;

      setItems((prev) => {
        let changed = false;
        const next = prev.map((entry) => {
          if (!entry || Number(entry?.anilistId) > 0 || entry?.source !== 'animepahe') return entry;
          const lookupKey = normalizeRecentAniListLookup(getRecentEpisodeTitleCandidate(entry));
          const media = resolvedMediaByLookup.get(lookupKey);
          if (!media?.id) return entry;

          changed = true;
          return {
            ...entry,
            anilistId: media.id,
            anilistExtra: entry?.anilistExtra || media,
            coverImageColor: entry?.coverImageColor || media?.coverImage?.color || null,
          };
        });

        return changed ? next : prev;
      });
    };

    if (cachedResolutions.size > 0) {
      applyResolutions(cachedResolutions);
    }

    if (pendingByLookup.size === 0) return undefined;

    let cancelled = false;

    const resolveInBrowser = async () => {
      const resolvedEntries = await Promise.all(
        Array.from(pendingByLookup.entries()).map(async ([lookupKey, title]) => {
          const media = await searchDirectAniListByTitle(title);
          recentAniListResolutionCache.set(lookupKey, media || null);
          return [lookupKey, media];
        }),
      );

      if (cancelled) return;

      const resolvedMediaByLookup = new Map(
        resolvedEntries.filter(([, media]) => media?.id),
      );
      applyResolutions(resolvedMediaByLookup);
    };

    resolveInBrowser();

    return () => {
      cancelled = true;
    };
  }, [items]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || loadMoreInFlightRef.current) return;
    loadMoreInFlightRef.current = true;
    setLoadingMore(true);
    setLoadError('');

    try {
      let incoming = null;
      const cacheKey = getRecentCacheKey(nextPage);
      const cached = await getCacheItem(cacheKey);
      if (cached) {
        incoming = Array.isArray(cached) ? cached : [];
        if (nextPage === 1) {
          refreshShouldRunRef.current = true;
        }
      }

      if (!cached) {
        for (let attempt = 1; attempt <= LOAD_RETRY_ATTEMPTS; attempt += 1) {
          try {
            const resp = await fetch(`/api/recently-updated?page=${nextPage}`, {
              cache: 'no-store',
            });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

            const json = await resp.json();
            if (!json?.success) throw new Error('Request failed');
            incoming = Array.isArray(json?.data) ? json.data : [];
            await setCacheItem(cacheKey, incoming, CACHE_TTL.HOME_PAGE, 'home');
            break;
          } catch {
            if (attempt === LOAD_RETRY_ATTEMPTS) {
              incoming = null;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, RETRY_BACKOFF_MS * attempt));
          }
        }
      }

      if (incoming === null) {
        setLoadError('Failed to load recently updated anime.');
        setHasMore(false);
        return;
      }

      if (!incoming.length) {
        setHasMore(false);
        return;
      }

      setItems((prev) => dedupeEpisodes([...prev, ...incoming]));
      setNextPage((p) => p + 1);
      if (incoming.length < pageSize) {
        setHasMore(false);
      }
    } catch {
      setLoadError('Failed to load recently updated anime.');
      setHasMore(false);
    } finally {
      setLoadingMore(false);
      loadMoreInFlightRef.current = false;
    }
  }, [dedupeEpisodes, getRecentCacheKey, hasMore, loadingMore, nextPage, pageSize]);

  useEffect(() => {
    if (items.length === 0 && !loadingMore && hasMore && !loadError) {
      loadMore();
    }
  }, [items.length, loadingMore, hasMore, loadMore, loadError]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { root: null, rootMargin: '420px 0px', threshold: 0.01 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  const preparedItems = useMemo(() => {
    return (items || []).map((item) => {
      const animeId = resolveRecentWatchAnimeId(item);
      const currentEpisode = parseEpisode(item);
      const watchType = resolvePreferredWatchType({
        hasHindi: hindiSet.has(String(animeId)),
        hasEnglish: Number(item?.episodes?.dub) > 0,
        hasJapanese: Number(item?.episodes?.sub) > 0,
      });
      const watchUrl = animeId
        ? buildWatchUrl({
            animeId,
            episodeNumber: currentEpisode,
            type: watchType,
            server: watchType === 'hindi' ? 'filemoon' : null,
          })
        : null;
      const trailerCandidate =
        item?.episodeTrailer || item?.anizipEpisodeTrailer || item?.trailer || item?.anilistExtra?.trailer || null;
      const trailerId = extractYouTubeId(trailerCandidate);
      const bannerFallback =
        normalizeImageSource(item?.bannerImage) ||
        normalizeImageSource(item?.anilistExtra?.bannerImage) ||
        normalizeImageSource(item?.coverImage) ||
        normalizeImageSource(item?.anilistExtra?.coverImage) ||
        normalizeImageSource(item?.poster) ||
        null;
      const displayPoster =
        normalizeImageSource(item?.animePaheEpisodeImage) ||
        normalizeImageSource(item?.anizipEpisodeImage) ||
        bannerFallback ||
        '/default-banner.svg';

      const posterCandidates = [
        item?.animePaheEpisodeImage,
        item?.anizipEpisodeImage,
        item?.bannerImage,
        item?.anilistExtra?.bannerImage,
        item?.coverImage,
        item?.anilistExtra?.coverImage,
        item?.poster,
        '/default-banner.svg',
      ];
      const episodeTitle = item?.anizipEpisodeTitle ? String(item.anizipEpisodeTitle) : '';
      const durationLabel = formatEpisodeDuration(item?.anizipEpisodeDuration);
      const baseTint = item?.coverImageColor || item?.anilistExtra?.coverImage?.color || '#6ee06c';

      return {
        ...item,
        animeId,
        previewId: `${item?.id || animeId}-${currentEpisode}`,
        watchUrl,
        linkDisabled: !animeId,
        currentEpisode,
        trailerId,
        relativeTime: getTimeLabelFromItem(item),
        displayTitle:
          item?.anilistExtra?.title?.[animetitle] ||
          item?.title?.[animetitle] ||
          item?.title?.english ||
          item?.title?.romaji ||
          item?.name ||
          'Untitled',
        episodeTitle,
        avatar:
          normalizeImageSource(item?.characterAvatar) ||
          normalizeImageSource(item?.anilistExtra?.characters?.nodes?.[0]?.image?.large) ||
          normalizeImageSource(item?.coverImage) ||
          normalizeImageSource(item?.poster) ||
          '/default-avatar.svg',
        poster: displayPoster,
        posterCandidates,
        durationLabel,
        tint: baseTint,
        tintRgb: parseColorToRgbString(baseTint) || '110, 224, 108',
        ambientSource: resolveAmbientSampleSource([
          displayPoster,
          ...posterCandidates,
        ]),
      };
    });
  }, [items, animetitle, hindiSet]);

  useEffect(() => {
    if (typeof window === 'undefined' || preparedItems.length === 0) return undefined;

    const pendingItems = preparedItems.filter(
      (item) => item.ambientSource && !ambientColors[item.previewId]
    );
    if (!pendingItems.length) return undefined;

    let cancelled = false;
    const scheduleIdle = window.requestIdleCallback
      ? (callback) => window.requestIdleCallback(callback, { timeout: 500 })
      : (callback) => window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 0 }), 80);
    const cancelIdle = window.cancelIdleCallback || window.clearTimeout;

    const handle = scheduleIdle(async () => {
      const resolved = await Promise.all(
        pendingItems.map(async (item) => [item.previewId, await extractAmbientRgb(item.ambientSource)])
      );

      if (cancelled) return;

      setAmbientColors((current) => {
        let changed = false;
        const next = { ...current };
        for (const [previewId, rgb] of resolved) {
          if (rgb && next[previewId] !== rgb) {
            next[previewId] = rgb;
            changed = true;
          }
        }
        return changed ? next : current;
      });
    });

    return () => {
      cancelled = true;
      cancelIdle(handle);
    };
  }, [ambientColors, preparedItems]);

  const startHoldPreview = (previewId) => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      longPressedIdRef.current = previewId;
      setActivePreviewId(previewId);
      holdTimerRef.current = null;
    }, 360);
  };

  const clearHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (longPressedIdRef.current) {
      setActivePreviewId(null);
    }
    longPressedIdRef.current = null;
  };

  const startHoverPreview = (previewId, item) => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setActivePreviewId(previewId);
      hoverTimerRef.current = null;
    }, 240);

    // Animetsu Protocol: Instant hover prefetch
    if (!hoverHashesRef.current[previewId] && item?.animeId) {
        const hash = Array.from(crypto.getRandomValues(new Uint8Array(8)))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');

        hoverHashesRef.current[previewId] = hash;

        const epNum = item.currentEpisode || 1;
        const titlesQuery = [
            item.displayTitle,
            item.title?.english,
            item.title?.romaji,
            item.title?.native,
            item.name
        ].filter(Boolean).map(t => `titles[]=${encodeURIComponent(t)}`).join('&');

        const isHindi = hindiSet.has(String(item.animeId));

        fetch(`/api/aniflix/prefetch?aid=${item.animeId}&anilistId=${item.animeId}&ep=${epNum}&${titlesQuery}`)
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data) {
                    setPrefetchCache(hash, {
                        animeId: item.animeId,
                        ep: epNum,
                        prefetchData: data,
                        timestamp: Date.now(),
                        audio: isHindi ? 'hindi' : 'sub', // fallback assumption
                        server: data.firstAvailable || 'beru'
                    });
                }
            })
            .catch(err => console.error('Prefetch hover failed', err));
    }
  };

  const clearHoverPreview = (previewId) => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setActivePreviewId((prev) => (prev === previewId ? null : prev));
  };

  const preventLongPressNavigation = (e, previewId) => {
    if (longPressedIdRef.current === previewId) {
      e.preventDefault();
      e.stopPropagation();
      longPressedIdRef.current = null;
      return true;
    }
    return false;
  };

  return (
    <section className={styles.section}>
      <SectionHeading title={cardid} />

      <div className={styles.grid}>
        {preparedItems.map((item) => (
          <motion.div
            key={item.previewId}
            whileHover={{ y: -8, transition: { duration: 0.2 } }}
            whileTap={{ scale: 0.96 }}
            className={styles.tileWrapper}
          >
            <div
              className={styles.tile}
              onMouseEnter={() => startHoverPreview(item.previewId, item)}
              onMouseLeave={() => clearHoverPreview(item.previewId)}
              onTouchStart={() => {
                startHoldPreview(item.previewId);
                startHoverPreview(item.previewId, item);
              }}
              onTouchMove={clearHold}
              onTouchEnd={clearHold}
              onTouchCancel={clearHold}
              style={{ '--tile-rgb': ambientColors[item.previewId] || item.tintRgb || '110, 224, 108' }}
            >
              <span className={styles.ambientGlow} aria-hidden="true" />
              <div className={styles.mediaBox}>
                {hindiSet.has(String(item.animeId)) && (
                  <div className="absolute top-2 right-2 z-[20] bg-rose-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full shadow-lg flex items-center gap-1 uppercase tracking-tighter">
                    <span className="w-1 h-1 bg-white rounded-full animate-pulse shadow-[0_0_4px_white]" />
                    Hindi
                  </div>
                )}
                <TrailerPreview
                  trailerId={item.trailerId}
                  posterCandidates={item.posterCandidates}
                  title={item.displayTitle}
                  isActive={activePreviewId === item.previewId}
                />
                {item.linkDisabled ? (
                  <span
                    className={styles.mediaLink}
                    aria-label={`Resolving ${item.displayTitle}`}
                    aria-disabled="true"
                  />
                ) : (
                  <Link
                      href={hoverHashesRef.current[item.previewId] ? `/anime/watch/direct/${hoverHashesRef.current[item.previewId]}` : item.watchUrl}
                    className={styles.mediaLink}
                    aria-label={`Watch ${item.displayTitle} episode ${item.currentEpisode}`}
                    onClick={(e) => {
                        if (preventLongPressNavigation(e, item.previewId)) return;
                    }}
                  />
                )}

                <span className={styles.epBadge}>Ep {item.currentEpisode}</span>
                {item.durationLabel && <span className={styles.durationBadge}>{item.durationLabel}</span>}
              </div>

              <div className={styles.metaRow}>
                <span className={styles.avatarRing}>
                  <Image src={item.avatar} alt="Character" width={40} height={40} className={styles.avatar} />
                </span>

                <div className={styles.infoCol}>
                  <p className={styles.episodeLine}>EP {item.currentEpisode}</p>
                  {item.episodeTitle ? (
                    <p className={styles.episodeTitleLine}>{item.episodeTitle}</p>
                  ) : null}
                  {item.linkDisabled ? (
                    <span className={styles.titleLink}>{item.displayTitle}</span>
                  ) : (
                    <Link
                      href={hoverHashesRef.current[item.previewId] ? `/anime/watch/direct/${hoverHashesRef.current[item.previewId]}` : item.watchUrl}
                      className={styles.titleLink}
                      onClick={(e) => {
                        if (preventLongPressNavigation(e, item.previewId)) return;
                      }}
                    >
                      {item.displayTitle}
                    </Link>
                  )}
                  <p className={styles.timeLine}>{item.type ? `${item.type} | ` : ''}{item.relativeTime}</p>
                </div>
              </div>
            </div>
          </motion.div>
        ))}

        {!preparedItems.length && !loadError &&
          Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className={`${styles.tile} ${styles.skeletonTile}`}>
              <div className={styles.skeletonPoster} />
              <div className={styles.skeletonMeta} />
            </div>
          ))}

        {loadingMore && preparedItems.length > 0 &&
          Array.from({ length: 4 }).map((_, index) => (
            <div key={`loading-more-${index}`} className={`${styles.tile} ${styles.skeletonTile}`}>
              <div className={styles.skeletonPoster} />
              <div className={styles.skeletonMeta} />
            </div>
          ))}
      </div>

      {!preparedItems.length && loadError && (
        <div className={styles.errorState}>
          <p className={styles.errorText}>{loadError}</p>
          <button
            type="button"
            className={styles.retryButton}
            onClick={() => {
              setLoadError('');
              setHasMore(true);
            }}
          >
            Retry
          </button>
        </div>
      )}

      <div ref={loadMoreRef} className={styles.loadSentinel} />
    </section>
  );
}

export default RecentEpisodes;
