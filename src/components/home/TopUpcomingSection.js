"use client";

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useDraggable } from 'react-use-draggable-scroll';
import { useStore } from 'zustand';
import { useTitle } from '@/lib/store';
import styles from '@/styles/TopUpcoming.module.css';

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
  const containerRef = useRef(null);
  const { events } = useDraggable(containerRef);
  const [showLeftFade, setShowLeftFade] = useState(false);
  const [showRightFade, setShowRightFade] = useState(true);

  const handleScroll = () => {
    const node = containerRef.current;
    if (!node) return;
    const maxScroll = node.scrollWidth - node.clientWidth;
    setShowLeftFade(node.scrollLeft > 24);
    setShowRightFade(node.scrollLeft < maxScroll - 24);
  };

  const scrollByAmount = (amount) => {
    const node = containerRef.current;
    if (!node) return;
    node.scrollBy({ left: amount, behavior: 'smooth' });
  };

  useEffect(() => {
    handleScroll();
  }, [data.length]);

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
          {data.map((anime) => {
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

            return (
              <Link href={`/anime/info/${anime.id}`} key={anime.id} className={styles.card} style={cardStyle}>
                <div className={styles.posterWrap}>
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
              </Link>
            );
          })}

          {!data.length && (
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
