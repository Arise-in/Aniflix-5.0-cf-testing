'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import SectionHeading from './SectionHeading';
import styles from '@/styles/NewOnAniflix.module.css';

function AniflixTile({ item }) {
  const [hovered, setHovered] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const videoRef = useRef(null);
  const timerRef = useRef(null);

  const handleMouseEnter = useCallback(() => {
    timerRef.current = setTimeout(() => setHovered(true), 300);
  }, []);

  const handleMouseLeave = useCallback(() => {
    clearTimeout(timerRef.current);
    setHovered(false);
    setVideoReady(false);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, []);

  useEffect(() => {
    if (hovered && item.trailer && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [hovered, item.trailer]);

  // Extract YouTube video ID from trailer URL
  const getYouTubeId = (url) => {
    if (!url) return null;
    const match = url.match(
      /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([^?&/#\s]{11})/
    );
    return match?.[1] || null;
  };

  const ytId = getYouTubeId(item.trailer);
  const hasTrailer = !!ytId;

  // Thumbnail for youtube: high quality
  const ytThumb = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;
  const bannerSrc = item.banner || item.poster || ytThumb;

  return (
    <Link href={`/anime/${encodeURIComponent(item.name)}`} className={styles.tile}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Static thumbnail */}
      <div className={`${styles.imgWrap} ${hovered && hasTrailer ? styles.imgHidden : ''}`}>
        {bannerSrc ? (
          <Image
            src={bannerSrc}
            alt={item.name}
            fill
            sizes="(max-width: 768px) 280px, 340px"
            className={styles.img}
            unoptimized
          />
        ) : (
          <div className={styles.placeholder} />
        )}
        <div className={styles.gradient} />
      </div>

      {/* Trailer video (iframe inside tile, hidden until hover) */}
      {hasTrailer && (
        <div className={`${styles.videoWrap} ${hovered ? styles.videoVisible : ''}`}>
          <iframe
            src={
              hovered
                ? `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&mute=1&controls=0&modestbranding=1&loop=1&playlist=${ytId}&rel=0&showinfo=0`
                : ''
            }
            allow="autoplay; encrypted-media"
            allowFullScreen={false}
            title={item.name}
            className={styles.iframe}
          />
        </div>
      )}

      {/* Info overlay */}
      <div className={styles.info}>
        <p className={styles.title}>{item.name}</p>
        {item.genre?.length > 0 && (
          <p className={styles.genres}>{item.genre.slice(0, 2).join(' · ')}</p>
        )}
        <div className={styles.meta}>
          {item.type && <span className={styles.badge}>{item.type}</span>}
          {item.total_episodes > 0 && (
            <span className={styles.eps}>{item.total_episodes} eps</span>
          )}
        </div>
      </div>

      {/* "New on Aniflix" badge */}
      <div className={styles.newBadge}>NEW</div>
    </Link>
  );
}

export default function NewOnAniflix() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const rowRef = useRef(null);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const scrollLeft = useRef(0);

  useEffect(() => {
    fetch('/api/aniflix/new?limit=24')
      .then((r) => r.json())
      .then((d) => {
        setItems(d.items || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // Drag-to-scroll
  const onMouseDown = (e) => {
    isDragging.current = true;
    startX.current = e.pageX - rowRef.current.offsetLeft;
    scrollLeft.current = rowRef.current.scrollLeft;
    rowRef.current.style.cursor = 'grabbing';
  };
  const onMouseLeave = () => {
    isDragging.current = false;
    if (rowRef.current) rowRef.current.style.cursor = 'grab';
  };
  const onMouseUp = () => {
    isDragging.current = false;
    if (rowRef.current) rowRef.current.style.cursor = 'grab';
  };
  const onMouseMove = (e) => {
    if (!isDragging.current) return;
    e.preventDefault();
    const x = e.pageX - rowRef.current.offsetLeft;
    const walk = (x - startX.current) * 1.5;
    rowRef.current.scrollLeft = scrollLeft.current - walk;
  };

  if (!loading && items.length === 0) return null;

  return (
    <section className={styles.section}>
      <SectionHeading title="New on Aniflix" />
      <div
        ref={rowRef}
        className={styles.row}
        onMouseDown={onMouseDown}
        onMouseLeave={onMouseLeave}
        onMouseUp={onMouseUp}
        onMouseMove={onMouseMove}
      >
        {loading
          ? Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className={styles.skeleton} />
            ))
          : items.map((item) => <AniflixTile key={item.aid} item={item} />)}
      </div>
    </section>
  );
}
