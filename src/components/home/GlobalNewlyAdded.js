'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import SectionHeading from './SectionHeading';
import styles from '@/styles/GlobalNewlyAdded.module.css';
import { useStore } from 'zustand';
import { useSettings } from '@/lib/store';
import { fetchDirectRecentlyAddedPage, isFallbackAniListCollection } from '@/lib/browserAnilist';

/* ─────────────────────────────────────────────
   Single landscape tile with hover-trailer
───────────────────────────────────────────── */
function GlobalTile({ item }) {
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef(null);

  const title =
    item.title?.english || item.title?.romaji || item.title?.userPreferred || 'Unknown';

  const slug = encodeURIComponent(item.title?.romaji || title);

  // Trailer YouTube ID
  const ytId =
    item.trailer?.site === 'youtube' ? item.trailer.id : null;

  // Banner: prefer AniList bannerImage, fallback to coverImage extraLarge
  const banner =
    item.bannerImage ||
    item.coverImage?.extraLarge ||
    item.coverImage?.large ||
    null;

  const accentColor = item.coverImage?.color || '#e50914';

  const handleEnter = useCallback(() => {
    timerRef.current = setTimeout(() => setHovered(true), 350);
  }, []);

  const handleLeave = useCallback(() => {
    clearTimeout(timerRef.current);
    setHovered(false);
  }, []);

  return (
    <Link
      href={`/anime/${slug}`}
      className={styles.tile}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      style={{ '--accent': accentColor }}
    >
      {/* Banner image */}
      <div className={`${styles.imgWrap} ${hovered && ytId ? styles.imgHidden : ''}`}>
        {banner ? (
          <Image
            src={banner}
            alt={title}
            fill
            sizes="(max-width: 600px) 240px, (max-width: 1200px) 300px, 340px"
            className={styles.img}
            unoptimized
          />
        ) : (
          <div className={styles.placeholder} />
        )}
        <div className={styles.gradient} />
      </div>

      {/* YouTube embed: loads only when hovered */}
      {ytId && (
        <div className={`${styles.videoWrap} ${hovered ? styles.videoVisible : ''}`}>
          <iframe
            src={
              hovered
                ? `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&mute=1&controls=0&modestbranding=1&loop=1&playlist=${ytId}&rel=0&showinfo=0&iv_load_policy=3&disablekb=1&fs=0&autohide=1`
                : ''
            }
            allow="autoplay; encrypted-media"
            allowFullScreen={false}
            title={title}
            className={styles.iframe}
          />
        </div>
      )}

      {/* Info */}
      <div className={styles.info}>
        <p className={styles.title}>{title}</p>
        <div className={styles.meta}>
          {item.format && <span className={styles.badge}>{item.format.replace('_', ' ')}</span>}
          {item.averageScore && (
            <span className={styles.score}>★ {(item.averageScore / 10).toFixed(1)}</span>
          )}
          {item.seasonYear && (
            <span className={styles.year}>{item.seasonYear}</span>
          )}
        </div>
        {item.genres?.length > 0 && (
          <p className={styles.genres}>{item.genres.slice(0, 2).join(' · ')}</p>
        )}
      </div>
    </Link>
  );
}

/* ─────────────────────────────────────────────
   Skeleton
───────────────────────────────────────────── */
function Skeleton() {
  return <div className={styles.skeleton} />;
}

/* ─────────────────────────────────────────────
   Main section
───────────────────────────────────────────── */
export default function GlobalNewlyAdded() {
  const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [initialDone, setInitialDone] = useState(false);
  const sentinelRef = useRef(null);
  const fetchingRef = useRef(false);

  const loadMore = useCallback(async (pageNum) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setLoading(true);

    try {
      let data = null;
      const res = await fetch(
        `/api/anilist/recently-added?page=${pageNum}&perPage=50`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        data = await res.json();
      }

      if (!data?.media?.length || data?.fallbackUsed === true || isFallbackAniListCollection(data.media)) {
        const directPage = await fetchDirectRecentlyAddedPage({
          page: pageNum,
          perPage: 50,
          hideAdultContent,
        });
        if (directPage?.media?.length) {
          data = directPage;
        } else if (!data?.media?.length) {
          throw new Error('fetch failed');
        }
      }

      setItems((prev) => {
        // Dedupe by id
        const ids = new Set(prev.map((i) => i.id));
        const fresh = (data.media || []).filter((m) => !ids.has(m.id));
        return [...prev, ...fresh];
      });

      const info = data.pageInfo;
      setHasMore(info?.hasNextPage ?? false);
      setPage(pageNum + 1);
    } catch (e) {
      console.error('[GlobalNewlyAdded]', e);
    } finally {
      setLoading(false);
      fetchingRef.current = false;
      setInitialDone(true);
    }
  }, [hideAdultContent]);

  // Initial load
  useEffect(() => {
    loadMore(1);
  }, [loadMore]);

  // Intersection Observer for infinite scroll
  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !fetchingRef.current && initialDone) {
          loadMore(page);
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, page, loadMore, initialDone]);

  return (
    <section className={styles.section}>
      <SectionHeading title="Newly Added Globally" />

      <div className={styles.grid}>
        {items.map((item) => (
          <GlobalTile key={item.id} item={item} />
        ))}
        {loading &&
          Array.from({ length: 10 }).map((_, i) => <Skeleton key={`sk-${i}`} />)}
      </div>

      {/* Sentinel for infinite scroll */}
      <div ref={sentinelRef} className={styles.sentinel} />

      {!hasMore && initialDone && items.length > 0 && (
        <p className={styles.end}>You have reached the end</p>
      )}
    </section>
  );
}
