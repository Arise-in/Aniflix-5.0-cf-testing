"use client";

import React, { useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LatestComments } from './LatestComments';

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
const COMMENT_CARD_HEIGHT = 96;
const COMMENT_GAP = 8;

function buildGenreFallback() {
  return DEFAULT_GENRES.map((genre) => ({ genre }));
}

function CommunityGenresSection({ genreData = [] }) {
  const genreItems = useMemo(() => {
    const raw = Array.isArray(genreData) && genreData.length > 0 ? genreData : buildGenreFallback();
    const seen = new Set();
    const unique = [];
    for (const item of raw) {
      const key = item?.id || item?.title?.romaji || item?.title?.english || item?.genre;
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      unique.push(item);
    }
    return unique;
  }, [genreData]);

  const previewHeight = COMMENT_CARD_HEIGHT * 4.5 + COMMENT_GAP * 4;
  const listStyle = {
    maxHeight: `${previewHeight}px`,
    overflow: 'hidden',
    maskImage: 'linear-gradient(180deg, #000 0%, #000 78%, transparent 100%)',
    WebkitMaskImage: 'linear-gradient(180deg, #000 0%, #000 78%, transparent 100%)',
  };

  const bannerItems = genreItems;

  return (
    <section className="mt-10 px-4 xl:px-0">
      <div className="grid gap-6 lg:grid-cols-[0.7fr_0.3fr]">
        <div
          className="relative overflow-hidden rounded-[26px] border border-white/10 p-5 md:p-6"
          style={{
            background: 'radial-gradient(140% 120% at 0% 0%, rgba(120,90,190,0.12) 0%, rgba(10,10,14,0.94) 55%)',
          }}
        >
          <div className="pointer-events-none absolute -top-16 -right-10 h-48 w-48 rounded-full bg-purple-500/10 blur-[70px]" />
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.3em] text-white/35">Community</p>
              <h3 className="text-lg font-bold text-white">Latest Reactions</h3>
            </div>
            <Link href="/comments" className="text-[11px] font-semibold text-purple-300/80 hover:text-purple-200 transition">
              View all
            </Link>
          </div>

          <LatestComments
            initialVisible={5}
            maxVisible={5}
            showControls={false}
            showHeader={false}
            interactive={false}
            className="mt-0 px-0"
            listClassName="relative"
            listStyle={listStyle}
          />

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-b from-transparent to-[#0b0b10]" />
        </div>

        <div
          className="relative overflow-hidden rounded-[26px] border border-white/10 p-5 md:p-6"
          style={{
            background: 'radial-gradient(140% 120% at 100% 0%, rgba(110,231,255,0.12) 0%, rgba(12,12,18,0.96) 56%)',
          }}
        >
          <div className="pointer-events-none absolute -bottom-14 -left-10 h-44 w-44 rounded-full bg-[#6ee7ff]/10 blur-[70px]" />
          <div className="relative z-10 flex items-center justify-between mb-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.3em] text-white/35">Genres</p>
              <h3 className="text-lg font-bold text-white">Browse by Mood</h3>
            </div>
            <Link href="/anime/catalog" className="text-[11px] font-semibold text-white/50 hover:text-white/80 transition">
              Explore
            </Link>
          </div>

          <div className="relative z-20 -mt-1 grid gap-3 sm:grid-cols-2">
            {bannerItems.map((item, index) => {
              const genre = item?.genre || 'Genre';
              const href = `/anime/catalog?genre=${encodeURIComponent(genre)}&sortby=POPULARITY_DESC`;
              const poster = item?.poster || '/default-banner.svg';

              return (
                <Link
                  key={`${genre}-${index}`}
                  href={href}
                  className="group relative h-[94px] overflow-hidden rounded-2xl border border-white/10 bg-[#0f0f14] transition-transform duration-500 hover:-translate-y-2 hover:z-20"
                  style={{ boxShadow: '0 10px 26px rgba(0,0,0,0.32)' }}
                >
                  <Image
                    src={poster}
                    alt={`${genre} banner`}
                    fill
                    sizes="(max-width: 1024px) 92vw, 420px"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span
                    className="absolute inset-0"
                    style={{
                      background: 'linear-gradient(120deg, rgba(15,15,20,0.08) 0%, rgba(8,8,12,0.88) 70%)',
                    }}
                  />
                  <div className="absolute inset-0 flex items-center justify-between px-4">
                    <p className="text-[13px] sm:text-[15px] md:text-[16px] font-extrabold text-white uppercase tracking-[0.18em] drop-shadow-[0_6px_18px_rgba(0,0,0,0.55)] font-varela">
                      {genre}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export default CommunityGenresSection;
