'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { buildWatchUrl } from '@/utils/watchUrl';
import styles from '@/styles/AniflixExclusivesCarousel.module.css';
import { usePerf } from '@/lib/store';
import AnimeRouteLink from '@/components/AnimeRouteLink';

const AUTO_SCROLL_MS = 10000;
const LOCAL_CACHE_KEY = 'aniflix_exclusives_cache_v1';
const LOCAL_CACHE_TTL = 1000 * 60 * 5;

const FALLBACK_EXCLUSIVES = [
  {
    aid: 237,
    name: 'Lost In Starlight',
    jname: '',
    poster: 'https://iili.io/3y6tqg4.webp',
    banner: 'https://iili.io/3yP0ilI.webp',
    trailer: 'https://www.youtube.com/embed/VvMbyw_vIcA?enablejsapi=1&wmode=opaque&autoplay=1&loop=1',
    genre: ['Romance', 'Sci-Fi'],
    type: 'Movie',
    status: 'Finished',
    total_episodes: 1,
    synopsis:
      'Nan-young, whose astronaut mom failed to return to Earth after a Mars probe accident, follows her dream to reach Mars and uncover what happened.',
    imdb_rating: 7.2,
    producers: ['Aniflix'],
    anilist_id: '192002',
    studio: 'Climax Studio',
  },
  {
    aid: 999001,
    name: 'Neon Orbit',
    jname: '',
    poster: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=900&q=80',
    banner: 'https://images.unsplash.com/photo-1506318137071-a8e063b4bec0?auto=format&fit=crop&w=1200&q=80',
    trailer: '',
    genre: ['Sci-Fi', 'Adventure'],
    type: 'TV',
    status: 'Releasing',
    total_episodes: 12,
    synopsis:
      'A drifting crew chases a failing star map while a forgotten station starts broadcasting memories from a future timeline.',
    imdb_rating: 8.1,
    producers: ['Aniflix'],
    anilist_id: null,
    studio: 'Aniflix Studio',
  },
];

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function wrapIndex(value, total) {
  if (!total) return 0;
  return ((value % total) + total) % total;
}

function shortestDelta(from, to, total) {
  let delta = to - from;
  if (delta > total / 2) delta -= total;
  if (delta < -total / 2) delta += total;
  return delta;
}

function diffIndex(index, center, total) {
  let diff = index - center;
  if (diff > total / 2) diff -= total;
  if (diff < -total / 2) diff += total;
  return diff;
}

function toNumeric(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function stripHtml(value = '') {
  return String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseList(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (!value) return [];
  return String(value)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function readLocalCache() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return null;
    if (!parsed.timestamp || Date.now() - parsed.timestamp > LOCAL_CACHE_TTL) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalCache(payload) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors.
  }
}

function firstStudioName(studioValue) {
  if (!studioValue) return '';
  const raw = Array.isArray(studioValue) ? studioValue.join(',') : String(studioValue);
  return raw.split(',').map((s) => s.trim()).filter(Boolean)[0] || '';
}

function isAniflixProducer(item) {
  const producers = Array.isArray(item?.producers) ? item.producers : parseList(item?.producers);
  return producers.some((producer) => String(producer).toLowerCase().includes('aniflix'));
}

function getInfoId(item) {
  if (isAniflixProducer(item)) return `a${item?.aid}`;
  const anilistId = item?.anilist_id ? String(item.anilist_id).trim() : '';
  if (anilistId) return anilistId;
  return `a${item?.aid}`;
}

function getWatchUrl(item) {
  const animeId = getInfoId(item);
  return buildWatchUrl({ animeId, episodeNumber: 1 });
}

function hexToRgb(hex) {
  const defaultRgb = '5, 8, 16';
  if (!hex || typeof hex !== 'string') return defaultRgb;
  let cleanHex = hex.replace('#', '');
  if (cleanHex.length === 3) {
    cleanHex = cleanHex.split('').map(char => char + char).join('');
  }
  if (cleanHex.length !== 6) return defaultRgb;
  const result = /^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(cleanHex);
  return result
    ? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`
    : defaultRgb;
}

function mergeItems(base, incoming) {
  const seen = new Set(base.map((entry) => entry.aid));
  const merged = [...base];
  for (const entry of incoming) {
    if (seen.has(entry.aid)) continue;
    seen.add(entry.aid);
    merged.push(entry);
  }
  return merged;
}

export default function AniflixExclusivesCarousel() {
  const sectionRef = useRef(null);
  const frameRef = useRef(null);
  const animationRef = useRef(0);
  const motionIndexRef = useRef(0);
  const dragStateRef = useRef(null);
  const wheelStateRef = useRef({ accumulator: 0, lastTs: 0 });
  const autoPausedRef = useRef(false);
  const activeIndexRef = useRef(0);
  const perf = usePerf((state) => ({
    tier: state.tier,
    allowCarouselMotion: state.allowCarouselMotion,
    motionDurationFactor: state.motionDurationFactor,
    motionIntensity: state.motionIntensity,
  }));

  const [items, setItems] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [motionIndex, setMotionIndex] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [cursor, setCursor] = useState(0);
  const [fetchError, setFetchError] = useState(null);
  const [infoHoverId, setInfoHoverId] = useState(null);

  const total = items.length;
  const skeletonCount = viewportWidth < 768 ? 3 : 5;
  const skeletonItems = useMemo(
    () =>
      Array.from({ length: skeletonCount }, (_, index) => ({
        aid: `skeleton-${index}`,
        _skeleton: true,
      })),
    [skeletonCount]
  );
  const renderItems = total ? items : loading ? skeletonItems : [];
  const renderTotal = renderItems.length;
  const normalizedMotion = wrapIndex(motionIndex, renderTotal);
  const activeItem = items[activeIndex] || null;
  const sliderMax = Math.max(total || renderTotal || 1, 1);
  const cardSpread = useMemo(() => {
    if (viewportWidth >= 1400) return 300;
    if (viewportWidth >= 1200) return 280;
    if (viewportWidth >= 1024) return 240;
    if (viewportWidth >= 768) return 200;
    return 170;
  }, [viewportWidth]);
  const swipeDistance = Math.max(cardSpread * 0.8, 180);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  const stopAnimation = useCallback(() => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = 0;
    }
  }, []);

  const animateToIndex = useCallback(
    (targetIndex, options = {}) => {
      if (!total) return;
      if (!perf.allowCarouselMotion) {
        const normalizedTarget = wrapIndex(targetIndex, total);
        motionIndexRef.current = normalizedTarget;
        setMotionIndex(normalizedTarget);
        return;
      }
      const { duration = 420 } = options;
      const normalizedTarget = wrapIndex(targetIndex, total);
      stopAnimation();

      const from = motionIndexRef.current;
      const fromNormalized = wrapIndex(from, total);
      const delta = shortestDelta(fromNormalized, normalizedTarget, total);
      const destination = from + delta;
      if (Math.abs(delta) < 0.001) {
        motionIndexRef.current = destination;
        setMotionIndex(destination);
        return;
      }

      const start = performance.now();
      const durationMs = Math.max(120, duration * (perf.motionDurationFactor || 1));
      const tick = (now) => {
        const progress = clamp((now - start) / durationMs, 0, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const value = from + delta * eased;
        motionIndexRef.current = value;
        setMotionIndex(value);
        if (progress < 1) {
          animationRef.current = requestAnimationFrame(tick);
          return;
        }
        motionIndexRef.current = destination;
        setMotionIndex(destination);
      };

      animationRef.current = requestAnimationFrame(tick);
    },
    [perf.allowCarouselMotion, perf.motionDurationFactor, stopAnimation, total]
  );

  const normalizeItem = useCallback((item) => {
    const producers = parseList(item?.producers);
    const genres = parseList(item?.genre).slice(0, 3);
    const posterList = parseList(item?.poster);
    const bannerList = parseList(item?.banner);
    const posterImage = posterList[0] || bannerList[0] || '';
    const bannerImage = bannerList[0] || posterList[0] || '';
    const synopsis = stripHtml(item?.synopsis || '');
    const imdbRating = toNumeric(item?.imdb_rating, 0);
    const totalEpisodes = toNumeric(item?.total_episodes, 0);
    return {
      aid: item?.aid,
      name: item?.name || 'Untitled',
      jname: item?.jname || '',
      poster: posterImage,
      banner: bannerImage,
      trailer: item?.trailer || '',
      genre: genres,
      producers,
      type: item?.type || '',
      status: item?.status || '',
      total_episodes: totalEpisodes,
      synopsis,
      imdb_rating: imdbRating,
      studio: item?.studio || '',
      anilist_id: item?.anilist_id ? String(item.anilist_id) : null,
      color: item?.color || '',
    };
  }, []);

  const fetchBatch = useCallback(
    async (offset, append, perPage) => {
      const response = await fetch(
        `/api/exclusives?limit=${perPage}&offset=${offset}&filter=producers:Aniflix&sort=imdb_rating`,
        { cache: 'force-cache' }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();

      const incoming = (json?.items || []).map(normalizeItem);
      const nextHasMore = Boolean(json?.hasMore);
      const nextCursor = offset + incoming.length;
      let mergedSnapshot = [];

      setItems((previous) => {
        const base = append ? previous : [];
        const merged = mergeItems(base, incoming);
        mergedSnapshot = merged;
        return merged;
      });

      setHasMore(nextHasMore);
      setCursor(nextCursor);
      if (mergedSnapshot.length) {
        writeLocalCache({
          timestamp: Date.now(),
          items: mergedSnapshot,
          hasMore: nextHasMore,
          cursor: nextCursor,
        });
      }
      return incoming;
    },
    [normalizeItem]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const perPage = typeof window !== 'undefined' && window.innerWidth < 768 ? 3 : 5;
    const cached = readLocalCache();
    if (cached?.items?.length) {
      setItems(cached.items);
      setHasMore(Boolean(cached.hasMore));
      setCursor(typeof cached.cursor === 'number' ? cached.cursor : cached.items.length);
      setLoading(false);
    }

    fetchBatch(0, false, perPage)
      .then((incoming) => {
        if (cancelled) return;
        if (!incoming.length) {
          setItems(FALLBACK_EXCLUSIVES.map(normalizeItem));
          setHasMore(false);
          setCursor(FALLBACK_EXCLUSIVES.length);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setItems(FALLBACK_EXCLUSIVES.map(normalizeItem));
        setHasMore(false);
        setCursor(FALLBACK_EXCLUSIVES.length);
        setFetchError('Unable to fetch exclusives right now. Showing fallback picks.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      stopAnimation();
    };
  }, [fetchBatch, normalizeItem, stopAnimation]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const perPage = viewportWidth < 768 ? 3 : 5;
      const incoming = await fetchBatch(cursor, true, perPage);
      if (!incoming.length) setHasMore(false);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, fetchBatch, hasMore, loadingMore, viewportWidth]);

  useEffect(() => {
    if (!items.length) return;
    if (hasMore && !loadingMore && activeIndex >= items.length - 2) {
      loadMore();
    }
  }, [activeIndex, hasMore, items.length, loadMore, loadingMore]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      setViewportWidth(window.innerWidth);
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  const navigateTo = useCallback(
    (target, reason = 'button') => {
      if (!total) return;
      const bounded = wrapIndex(target, total);
      setActiveIndex(bounded);
      animateToIndex(bounded, { duration: reason === 'auto' ? 520 : 420 });
    },
    [animateToIndex, total]
  );

  useEffect(() => {
    if (!total) return;
    if (!perf.allowCarouselMotion) return;
    const timer = setInterval(() => {
      if (autoPausedRef.current) return;
      navigateTo(activeIndexRef.current + 1, 'auto');
    }, perf.tier === 'high' ? 8000 : AUTO_SCROLL_MS);
    return () => clearInterval(timer);
  }, [navigateTo, perf.allowCarouselMotion, perf.tier, total]);

  const handleWheel = useCallback(
    (event) => {
      if (!perf.allowCarouselMotion) return;
      if (total <= 1) return;
      const deltaX = event.deltaX;
      const deltaY = event.deltaY;
      const isHorizontal = Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 2;
      if (!isHorizontal) return;

      event.preventDefault();
      event.stopPropagation();
      const axisDelta = deltaX;
      const now = performance.now();
      const wheel = wheelStateRef.current;
      if (now - wheel.lastTs > 240) {
        wheel.accumulator = 0;
      }

      wheel.accumulator += axisDelta;
      wheel.lastTs = now;

      if (Math.abs(wheel.accumulator) < 80) return;

      const direction = wheel.accumulator > 0 ? 1 : -1;
      wheel.accumulator = 0;
      navigateTo(activeIndex + direction, 'wheel');
    },
    [activeIndex, navigateTo, perf.allowCarouselMotion, total]
  );

  const finishSwipe = useCallback(
    (pointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      if (pointerEvent && pointerEvent.pointerId !== drag.pointerId) return;

      const finalX = pointerEvent?.clientX ?? drag.startX;
      const deltaX = finalX - drag.startX;
      const elapsedMs = Math.max(16, performance.now() - drag.startTs);
      const velocity = deltaX / elapsedMs;
      const momentum = clamp(velocity * 1.6, -3, 3);
      const projected = drag.startIndex - deltaX / swipeDistance - momentum;
      const target = wrapIndex(Math.round(projected), total);

      dragStateRef.current = null;
      autoPausedRef.current = false;
      navigateTo(target, 'swipe');
    },
    [navigateTo, swipeDistance, total]
  );

  const handlePointerDown = useCallback(
    (event) => {
      if (!perf.allowCarouselMotion) return;
      if (event.pointerType !== 'touch') return;
      if (event.target.closest('button, a, input, textarea')) return;
      if (total <= 1) return;

      autoPausedRef.current = true;
      stopAnimation();
      const now = performance.now();
      dragStateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startTs: now,
        startIndex: activeIndex,
        lastX: event.clientX,
        lastTs: now,
        velocityX: 0,
        deltaX: 0,
        isVerticalScroll: false,
        isHorizontalScroll: false,
      };
    },
    [activeIndex, perf.allowCarouselMotion, stopAnimation, total]
  );

  const handlePointerMove = useCallback(
    (event) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      const deltaX = event.clientX - drag.startX;
      const deltaY = event.clientY - drag.startY;

      // Determine the primary axis if it hasn't been set yet and movement > 5px
      if (!drag.isHorizontalScroll && !drag.isVerticalScroll) {
        if (Math.abs(deltaY) > 5 && Math.abs(deltaY) > Math.abs(deltaX)) {
          drag.isVerticalScroll = true;
        } else if (Math.abs(deltaX) > 5 && Math.abs(deltaX) > Math.abs(deltaY)) {
          drag.isHorizontalScroll = true;
          if (event.currentTarget.setPointerCapture) {
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch (e) { }
          }
        }
      }

      // If it's a vertical scroll, ignore horizontal carousel movement
      // If we haven't determined the axis yet, also wait
      if (drag.isVerticalScroll || !drag.isHorizontalScroll) {
        return;
      }

      const now = performance.now();
      const dt = Math.max(16, now - drag.lastTs);
      drag.velocityX = (event.clientX - drag.lastX) / dt;
      drag.lastX = event.clientX;
      drag.lastTs = now;
      drag.deltaX = deltaX;

      const floating = drag.startIndex - deltaX / swipeDistance;
      motionIndexRef.current = floating;
      setMotionIndex(floating);
    },
    [swipeDistance]
  );

  const handlePointerUp = useCallback(
    (event) => {
      finishSwipe(event);
    },
    [finishSwipe]
  );

  const handlePointerCancel = useCallback(() => {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    autoPausedRef.current = false;
    navigateTo(drag.startIndex, 'swipe');
  }, [navigateTo]);

  const handleKeyDown = useCallback(
    (event) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigateTo(activeIndex + 1, 'keyboard');
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigateTo(activeIndex - 1, 'keyboard');
        return;
      }
    },
    [activeIndex, navigateTo]
  );

  const pauseAuto = useCallback(() => {
    autoPausedRef.current = true;
  }, []);

  const resumeAuto = useCallback(() => {
    autoPausedRef.current = false;
  }, []);

  return (
    <section
      className={styles.section}
      aria-label="Aniflix Exclusives section"
      ref={sectionRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <div className={styles.inner}>
        <div className={styles.header}>
          <div>
            <h2 className={styles.title}>Aniflix Exclusives</h2>
            <p className={styles.subtitle}>Only-on-Aniflix picks, updated continuously.</p>
          </div>
        </div>

        <div
          ref={frameRef}
          className={styles.frame}
          role="slider"
          aria-valuemin={1}
          aria-valuemax={sliderMax}
          aria-valuenow={Math.min(activeIndex + 1, sliderMax)}
          aria-valuetext={
            activeItem
              ? `Exclusive: ${activeItem.name}${activeItem.genre?.length ? `, ${activeItem.genre.join(', ')}` : ''}`
              : 'Loading exclusives'
          }
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onMouseEnter={pauseAuto}
          onMouseLeave={resumeAuto}
        >
          <div className={styles.deck}>
            {renderItems.map((item, index) => {
              const isSkeleton = item._skeleton === true;
              const offset = diffIndex(index, normalizedMotion, renderTotal);
              const distance = Math.abs(offset);
              const isActive = Math.round(normalizedMotion) === index;
              const inWindow = distance <= 2.8;
              const translateX = offset * cardSpread;
              const intensity = perf.motionIntensity || 1;
              const translateZ = perf.allowCarouselMotion ? -Math.min(distance * 60 * intensity, 160 * intensity) : 0;
              const dragState = dragStateRef.current;
              const swipeTilt = dragState ? clamp(dragState.velocityX * 120, -12, 12) : 0;
              const dragTilt = dragState ? clamp((dragState.deltaX || 0) / swipeDistance, -1.2, 1.2) * 4 : 0;
              const rotateY = perf.allowCarouselMotion
                ? clamp(
                  (-offset * 5 * intensity) + (swipeTilt + dragTilt) * (isActive ? 0.75 : 0.35) * intensity,
                  -18 * intensity,
                  18 * intensity
                )
                : 0;
              const scale = perf.allowCarouselMotion
                ? clamp(1 - distance * 0.06 * intensity, 0.84, 1.04 * intensity)
                : 1;
              const opacity = inWindow ? 1 : perf.allowCarouselMotion ? 0 : 1;
              const isHindiDub = !isSkeleton && isAniflixProducer(item);
              const studioName = !isSkeleton ? firstStudioName(item.studio) : '';
              const infoId = !isSkeleton ? getInfoId(item) : null;
              const isDesktopView = viewportWidth >= 768;
              const isInfoHover = !isSkeleton && infoHoverId === item.aid;
              const imageSrc = !isSkeleton
                ? isDesktopView
                  ? item.banner || item.poster
                  : item.poster || item.banner
                : '';
              const genres = Array.isArray(item.genre) ? item.genre : [];
              const rgbColor = !isSkeleton ? hexToRgb(item.color) : '5, 8, 16';

              return (
                <article
                  key={`${item.aid}-${index}`}
                  className={`${styles.card} ${isActive ? styles.cardActive : ''} ${isSkeleton ? styles.cardSkeleton + ' skel' : ''
                    }`}
                  style={{
                    transform: `translate3d(${translateX}px, 0, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                    opacity,
                    pointerEvents: !isSkeleton && inWindow ? 'auto' : 'none',
                    filter: !isSkeleton && distance > 0.2 && perf.allowCarouselMotion ? 'saturate(0.85) brightness(0.9)' : 'none',
                    transition: perf.allowCarouselMotion ? undefined : 'none',
                  }}
                  role={isSkeleton ? 'presentation' : 'group'}
                  aria-label={isSkeleton ? undefined : `Exclusive: ${item.name}`}
                >
                  <div className={styles.posterWrap}>
                    {imageSrc ? (
                      <Image
                        src={imageSrc}
                        alt={item.name}
                        fill
                        sizes="(max-width: 768px) 210px, (max-width: 1200px) 480px, 640px"
                        className={styles.poster}
                        unoptimized
                        priority={perf.allowCarouselMotion && distance <= 1}
                      />
                    ) : (
                      <div className={styles.posterSkeleton} />
                    )}
                  </div>
                  {!isSkeleton && (
                    <>
                      <div className={styles.brandMark} aria-hidden="true">
                        <Image
                          src="/branding/aniflix.svg"
                          alt=""
                          width={120}
                          height={28}
                          className={styles.brandImg}
                          unoptimized
                        />
                      </div>

                      <div
                        className={styles.cardOverlay}
                        style={{
                          background: `linear-gradient(to top, rgba(${rgbColor}, 0.95) 0%, rgba(${rgbColor}, 0.8) 35%, rgba(${rgbColor}, 0.2) 75%, rgba(${rgbColor}, 0) 100%)`
                        }}
                      >
                        <span className={styles.badge}>
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="m12 2 2.6 5.5 6.1.7-4.5 4.3 1.2 6.2L12 16.7 6.6 18.7l1.2-6.2L3.4 8.2l6.1-.7L12 2Z" />
                          </svg>
                          Aniflix Exclusive
                        </span>
                        <h3 className={styles.cardTitle}>{item.name}</h3>
                        {item.jname ? <p className={styles.cardJName}>{item.jname}</p> : null}
                        <div className={styles.studioRow}>
                          {studioName ? <p className={styles.studioLine}>{studioName}</p> : <span />}
                          <span className={styles.metaSpacer} />
                          {isHindiDub ? <span className={styles.hindiPill}>Hindi Dub</span> : null}
                        </div>
                        <div className={styles.metaRow}>
                          {genres.slice(0, 3).map((genre) => (
                            <span key={`${item.aid}-${genre}`} className={styles.genrePill}>
                              {genre}
                            </span>
                          ))}
                          <span className={styles.metaSpacer} />
                          <span className={styles.metaText}>{item.total_episodes || 0} eps</span>
                        </div>
                        <div className={styles.actions}>
                          <AnimeRouteLink
                            href={`/anime/info/${getInfoId(item)}`}
                            anime={item}
                            className={styles.infoIcon}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                              className={styles.infoIconLucide}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <circle cx="12" cy="12" r="9" />
                              <path d="M12 10v6" />
                              <path d="M12 7h.01" />
                            </svg>
                            <span className={styles.infoLabel}>Details</span>
                          </AnimeRouteLink>
                          <AnimeRouteLink href={getWatchUrl(item)} anime={item} className={styles.watchButton}>
                            <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.watchIcon}>
                              <path d="M5 4.8c0-1.6 1.7-2.6 3.1-1.8l10.9 6.1c1.4.8 1.4 2.9 0 3.7l-10.9 6.1C6.7 19.7 5 18.7 5 17.2V4.8Z" />
                            </svg>
                            <span className={styles.watchLabel}>Watch Now</span>
                          </AnimeRouteLink>
                        </div>
                      </div>
                    </>
                  )}
                </article>
              );
            })}

            {!loading && !items.length ? (
              <div className={styles.emptyState}>No Aniflix exclusives found right now.</div>
            ) : null}
          </div>
        </div>

        <div className={styles.progressRow}>
          {items.slice(0, 10).map((item, index) => {
            const isActive = Math.round(normalizedMotion) === index;
            // Key changing forces a re-render of the DOM node so the CSS animation restarts from 0%
            return (
              <button
                key={`dot-${item.aid}-${index}`}
                type="button"
                aria-label={`Go to ${item.name}`}
                className={`${styles.dot} ${isActive ? styles.dotActive : ''}`}
                onClick={() => navigateTo(index, 'button')}
              >
                {isActive && (
                  <div
                    key={`fill-${index}-${Date.now()}`} // Force reflow on index arrival
                    className={styles.progressFill}
                    style={{ animationPlayState: autoPausedRef.current ? 'paused' : 'running' }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {loading || loadingMore ? <p className={styles.loadingText}>Loading exclusives...</p> : null}
        {fetchError ? <p className={styles.fetchError}>{fetchError}</p> : null}
        <p className={styles.liveRegion} aria-live="polite">
          {activeItem ? `Exclusive: ${activeItem.name}` : 'Loading Aniflix exclusives'}
        </p>
      </div>
    </section>
  );
}
