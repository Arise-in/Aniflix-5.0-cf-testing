"use client";

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import SectionHeading from './SectionHeading';
import styles from '../../styles/BrowseGenresStrip.module.css';

const DEFAULT_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Mystery',
  'Horror',
  'Sci-Fi',
  'Romance',
  'Slice of Life',
];

function BrowseGenresStrip({ data = [] }) {
  const stripData = (Array.isArray(data) && data.length > 0
    ? data
    : DEFAULT_GENRES.map((genre) => ({ genre })));

  return (
    <section className={styles.section}>
      <SectionHeading title="Browse by Genres" />

      <div className={styles.row}>
        {stripData.map((item) => {
          const genre = item?.genre || 'Genre';
          const href = `/anime/catalog?genre=${encodeURIComponent(genre)}&sortby=POPULARITY_DESC`;
          const poster = item?.poster || '/default-banner.svg';
          const title = item?.title?.english || item?.title?.romaji || item?.title?.userPreferred || genre;

          return (
            <Link key={genre} href={href} className={styles.card} style={{ '--genre-color': item?.color || '#5f5f66' }}>
              <Image
                src={poster}
                alt={title}
                fill
                sizes="(max-width: 768px) 72vw, 260px"
                className={styles.poster}
              />
              <span className={styles.overlay} />
              <span className={styles.label}>{genre}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default BrowseGenresStrip;
