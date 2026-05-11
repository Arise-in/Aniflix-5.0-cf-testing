"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useDraggable } from 'react-use-draggable-scroll';
import { useStore } from 'zustand';
import { useSettings, useTitle } from '@/lib/store';
import HindiBadge from '@/components/HindiBadge';
import styles from '@/styles/TopUpcoming.module.css';
import { getCacheItem, setCacheItem, CACHE_TTL } from '@/lib/cacheManager';
import AnimeRouteLink from '@/components/AnimeRouteLink';
import { useHindiIdSet } from '@/components/providers/HindiAvailabilityProvider';
import { fetchDirectUpcomingPage, isFallbackAniListCollection } from '@/lib/browserAnilist';

const UPCOMING_PAGE_SIZE = 50;

function stripHtml(value = '') {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatSource(source) {
  return (source || 'UNKNOWN').replace(/_/g, ' ');
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return null;
  const raw = hex.trim().replace('#', '');
  const normalized = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return null;

  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return { r, g, b };
}

function getContrastText(r, g, b) {
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.56 ? '#101314' : '#f6f8fb';
}

function formatAiringValue(anime) {
  const airingAt = anime?.nextAiringEpisode?.airingAt;
  if (airingAt) {
    const targetMs = airingAt * 1000;
    const diffMs = targetMs - Date.now();

    if (diffMs > 0) {
      const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
      if (days >= 28 && days < 60) {
        return '1 month';
      }
      if (days >= 1 && days < 28) {
        return `${days} day${days === 1 ? '' : 's'}`;
      }
      const hours = Math.ceil(diffMs / (60 * 60 * 1000));
      if (hours > 0) {
        return `${hours} hour${hours === 1 ? '' : 's'}`;
      }
    }

    const date = new Date(targetMs);
    return date.toLocaleString('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  const year = anime?.startDate?.year;
  const month = anime?.startDate?.month;
  if (year && month) {
    const date = new Date(Date.UTC(year, month - 1, 1));
    return date.toLocaleString('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  return 'TBA';
}

function TopUpcomingSection({ data = [] }) {
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
  const containerRef = useRef(null);
  const { events } = useDraggable(containerRef);
  const [showLeftFade, setShowLeftFade] = useState(false);
  const [showRightFade, setShowRightFade] = useState(true);
  const [items, setItems] = useState(data || []);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState((data || []).length >= UPCOMING_PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const getUpcomingCacheKey = useCallback((p) => `upcoming_${p}_${UPCOMING_PAGE_SIZE}`, []);
  const hindiSet = useHindiIdSet(items);

  useEffect(() => {
    setItems(data || []);
    setPage(1);
    setHasMore((data || []).length >= UPCOMING_PAGE_SIZE);
    if ((data || []).length) {
      setCacheItem(getUpcomingCacheKey(1), data, CACHE_TTL.HOME_PAGE, 'upcoming').catch(() => {});
    }
  }, [data, getUpcomingCacheKey]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);

    const nextPage = page + 1;
    try {
      const cacheKey = getUpcomingCacheKey(nextPage);
      const cached = await getCacheItem(cacheKey);
      let incoming = Array.isArray(cached) ? cached : null;
      if (incoming && isFallbackAniListCollection(incoming)) {
        incoming = null;
      }
      if (!incoming) {
        const resp = await fetch(`/api/anilist/upcoming?page=${nextPage}&perPage=${UPCOMING_PAGE_SIZE}`);
        const json = resp.ok ? await resp.json() : null;
        incoming = Array.isArray(json?.data) ? json.data : [];
        if (incoming.length === 0 || isFallbackAniListCollection(incoming)) {
          const directPage = await fetchDirectUpcomingPage({
            page: nextPage,
            perPage: UPCOMING_PAGE_SIZE,
            hideAdultContent,
          });
          if (directPage?.media?.length) {
            incoming = directPage.media;
          }
        }
        await setCacheItem(cacheKey, incoming, CACHE_TTL.HOME_PAGE, 'upcoming');
      }

      setItems((prev) => {
        const existing = new Set(prev.map((entry) => entry.id));
        const deduped = incoming.filter((entry) => !existing.has(entry.id));
        return [...prev, ...deduped];
      });
      setPage(nextPage);
      if (incoming.length < UPCOMING_PAGE_SIZE) {
        setHasMore(false);
      }
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [getUpcomingCacheKey, hasMore, hideAdultContent, loadingMore, page]);

  const handleScroll = useCallback(() => {
    const node = containerRef.current;
    if (!node) return;
    const maxScroll = node.scrollWidth - node.clientWidth;
    setShowLeftFade(node.scrollLeft > 24);
    setShowRightFade(node.scrollLeft < maxScroll - 24);

    if (hasMore && !loadingMore && node.scrollLeft + node.clientWidth >= node.scrollWidth - 220) {
      loadMore();
    }
  }, [hasMore, loadingMore, loadMore]);

  const scrollByAmount = (amount) => {
    const node = containerRef.current;
    if (!node) return;
    node.scrollBy({ left: amount, behavior: 'smooth' });
  };

  useEffect(() => {
    handleScroll();
  }, [items.length, handleScroll]);

  const getTitle = (anime) =>
    anime?.title?.[animetitle] || anime?.title?.english || anime?.title?.romaji || anime?.title?.userPreferred || 'Untitled';

  return (
    <section className={styles.section}>
      <div className={styles.headingRow}>
        <h2 className={styles.heading}>Top Upcoming</h2>
        <button
          aria-label="Scroll upcoming list"
          className={styles.headingArrow}
          onClick={() => scrollByAmount(560)}
          type="button"
        >
          &rarr;
        </button>
      </div>

      <div className={styles.carouselWrap}>
        <span className={`${styles.leftFade} ${showLeftFade ? styles.fadeActive : ''}`} onClick={() => scrollByAmount(-560)} />
        <span className={`${styles.rightFade} ${showRightFade ? styles.fadeActive : ''}`} onClick={() => scrollByAmount(560)} />

        <div className={styles.carousel} ref={containerRef} onScroll={handleScroll} {...events}>
          {items.map((anime) => {
            const cleanDescription = stripHtml(anime?.description || '');
            const displayDescription = cleanDescription.length > 360
              ? `${cleanDescription.slice(0, 360)}...`
              : cleanDescription;
            const studio = anime?.studios?.nodes?.[0]?.name || 'UNKNOWN';
            const episode = anime?.nextAiringEpisode?.episode || 1;
            const rgb = hexToRgb(anime?.coverImage?.color);
            const tint = rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : '120, 199, 65';
            const chipText = rgb ? getContrastText(rgb.r, rgb.g, rgb.b) : '#101314';
            const cardStyle = {
              '--tint-rgb': tint,
              '--chip-text': chipText,
            };
            const isHindi = hindiSet.has(String(anime.id));

            return (
              <AnimeRouteLink href={`/anime/info/${anime.id}`} anime={anime} key={anime.id} className={styles.card} style={cardStyle}>
                <div className={styles.posterWrap}>
                  {isHindi && <HindiBadge className="right-3 left-auto top-3 bottom-auto px-3 py-1 text-[10px]" />}
                  <Image
                    src={anime?.coverImage?.extraLarge || anime?.coverImage?.large || '/default-banner.svg'}
                    alt={getTitle(anime)}
                    width={280}
                    height={360}
                    className={styles.poster}
                  />

                  <div className={styles.posterOverlay}>
                    <div className={styles.posterGlass}>
                      <h3 className={styles.posterTitle}>{getTitle(anime)}</h3>
                      <p className={styles.posterStudio}>{studio}</p>
                    </div>
                  </div>
                </div>

                <div className={styles.content}>
                  <div className={styles.topMeta}>
                    <p className={styles.airingLabel}>Ep {episode} airing in</p>
                    <p className={styles.airingValue} suppressHydrationWarning>{formatAiringValue(anime)}</p>
                    <p className={styles.source}>Source : {formatSource(anime?.source)}</p>
                  </div>

                  <div className={styles.synopsisWrap}>
                    <p className={styles.description}>{displayDescription}</p>
                  </div>

                  <div className={styles.genreRow}>
                    {(anime?.genres || []).slice(0, 3).map((genre) => (
                      <span key={genre} className={styles.genrePill}>{genre}</span>
                    ))}
                  </div>
                </div>
              </AnimeRouteLink>
            );
          })}

          {loadingMore && (
            Array.from({ length: 2 }).map((_, index) => (
              <div key={`more-${index}`} className={`${styles.card} ${styles.skeletonCard}`}>
                <div className={styles.skeletonPoster} />
                <div className={styles.skeletonBody} />
              </div>
            ))
          )}

          {!items.length && (
            Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className={`${styles.card} ${styles.skeletonCard}`}>
                <div className={styles.skeletonPoster} />
                <div className={styles.skeletonBody} />
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export default TopUpcomingSection;
