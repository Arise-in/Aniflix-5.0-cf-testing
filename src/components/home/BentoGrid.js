"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Info, Play, Star } from 'lucide-react';
import { useStore } from 'zustand';

import { MotionDiv } from '@/utils/MotionDiv';
import { useTitle } from '@/lib/store';
import ImageWithFallback from '@/components/ImageWithFallback';
import SectionHeading from './SectionHeading';
import AnimeRouteLink from '@/components/AnimeRouteLink';

function sanitizeDescription(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAnimeData(anime, animetitle) {
  if (!anime?.id) return null;
  const description = sanitizeDescription(anime.description);
  return {
    id: anime.id,
    title: anime.title?.[animetitle] || anime.title?.romaji || anime.name || 'Untitled',
    image: anime.bannerImage || anime.coverImage?.extraLarge || anime.poster || '/default-banner.svg',
    poster: anime.coverImage?.extraLarge || anime.coverImage?.large || anime.poster || '/default-banner.svg',
    description: description ? `${description.slice(0, 150)}${description.length > 150 ? '...' : ''}` : 'No description available.',
    rating: anime.averageScore ? (anime.averageScore / 10).toFixed(1) : 'N/A',
    year: anime.startDate?.year || 'TBA',
    episodes: anime.episodes || '??',
  };
}

function buildGridItems(trending, popular, seasonal, movies, animetitle) {
  const candidates = [
    { anime: trending?.[0], className: 'md:col-span-2 md:row-span-2 col-span-1 row-span-1 h-[300px] md:h-full', type: 'banner' },
    { anime: popular?.[0], className: 'md:col-span-1 md:row-span-3 col-span-1 row-span-1 h-[400px] md:h-full', type: 'poster' },
    { anime: seasonal?.[0], className: 'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full', type: 'mini' },
    { anime: trending?.[1] || trending?.[0], className: 'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full', type: 'mini' },
    { anime: movies?.[0], className: 'md:col-span-2 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full', type: 'wide' },
    { anime: seasonal?.[1] || seasonal?.[0] || popular?.[1] || trending?.[2], className: 'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full', type: 'mini' },
  ];

  return candidates
    .map(({ anime, className, type }) => {
      const normalized = normalizeAnimeData(anime, animetitle);
      return normalized ? { ...normalized, className, type } : null;
    })
    .filter(Boolean);
}

const BentoGrid = ({ trending, popular, seasonal, movies, hindiIds = [] }) => {
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const [localPopular, setLocalPopular] = useState(popular || []);
  const [localSeasonal, setLocalSeasonal] = useState(seasonal || []);
  const [localMovies, setLocalMovies] = useState(movies || []);
  const [localHindiIds, setLocalHindiIds] = useState([]);
  const popularCount = Array.isArray(popular) ? popular.length : 0;
  const seasonalCount = Array.isArray(seasonal) ? seasonal.length : 0;
  const movieCount = Array.isArray(movies) ? movies.length : 0;

  useEffect(() => {
    setLocalPopular(popular || []);
  }, [popular]);

  useEffect(() => {
    setLocalSeasonal(seasonal || []);
  }, [seasonal]);

  useEffect(() => {
    setLocalMovies(movies || []);
  }, [movies]);

  useEffect(() => {
    const hasAllSupportingData = popularCount > 0 && seasonalCount > 0 && movieCount > 0;
    if (hasAllSupportingData) return undefined;

    const controller = new AbortController();

    async function fetchBentoData() {
      try {
        const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
        const apiUrl = workerUrl ? `${workerUrl}/api/home/section?name=bento` : '/api/home/section?name=bento';
        const response = await fetch(apiUrl, {
          cache: 'force-cache',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const json = await response.json();
        const payload = json?.data || {};
        setLocalPopular(Array.isArray(payload.popular) ? payload.popular : []);
        setLocalSeasonal(Array.isArray(payload.seasonal) ? payload.seasonal : []);
        setLocalMovies(Array.isArray(payload.movies) ? payload.movies : []);
        setLocalHindiIds(Array.isArray(payload.hindiIds) ? payload.hindiIds.map(String) : []);
      } catch (error) {
        if (error?.name !== 'AbortError') {
          console.error('Failed to fetch bento grid data:', error);
        }
      }
    }

    fetchBentoData();
    return () => controller.abort();
  }, [movieCount, popularCount, seasonalCount]);

  const mergedHindiSet = useMemo(
    () => new Set([...(hindiIds || []).map(String), ...localHindiIds.map(String)]),
    [hindiIds, localHindiIds],
  );

  const items = useMemo(
    () => buildGridItems(trending || [], localPopular, localSeasonal, localMovies, animetitle),
    [animetitle, localMovies, localPopular, localSeasonal, trending],
  );

  const candidateClasses = [
    'md:col-span-2 md:row-span-2 col-span-1 row-span-1 h-[300px] md:h-full',
    'md:col-span-1 md:row-span-3 col-span-1 row-span-1 h-[400px] md:h-full',
    'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
    'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
    'md:col-span-2 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
    'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
  ];

  return (
    <div className="w-full px-4 py-6">
      <div className="flex items-center justify-between mb-6">
        <SectionHeading title="Featured" />
        <Link href="/anime/popular" className="group flex items-center gap-2 text-sm font-medium text-white/50 hover:text-[#96daf0] transition-colors">
          View Catalog <ChevronRight size={16} className="group-hover:translate-x-1 transition-transform" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 md:grid-rows-3 gap-4 h-auto md:h-[900px]">
        {items.length === 0 && candidateClasses.map((className, index) => (
          <div key={index} className={`rounded-3xl bg-white/[0.03] skel ${className}`} />
        ))}

        {items.map((item, index) => (
          <MotionDiv
            key={`${item.id}-${index}`}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: index * 0.1 }}
            className={`relative group rounded-3xl overflow-hidden cursor-pointer shadow-2xl ${item.className}`}
          >
            <AnimeRouteLink href={`/anime/info/${item.id}`} anime={item} className="block w-full h-full">
              <ImageWithFallback
                src={item.type === 'poster' ? item.poster : item.image}
                alt={item.title}
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent opacity-80 transition-opacity group-hover:opacity-100" />

              {mergedHindiSet.has(String(item.id)) && (
                <div className="absolute top-4 left-4 z-10 px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-black uppercase tracking-tighter shadow-lg  flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 bg-white rounded-full skel shadow-[0_0_5px_white]" />
                  Hindi
                </div>
              )}

              <div className="absolute inset-0 p-6 flex flex-col justify-end">
                <div className="space-y-3 translate-y-4 group-hover:translate-y-0 transition-transform duration-500">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#96daf0]/20  text-[#96daf0] text-[10px] font-bold uppercase tracking-wider backdrop-blur-md">
                      {item.type === 'banner' ? 'Trending' : item.type === 'poster' ? 'Popular' : 'Pick'}
                    </span>
                    <div className="flex items-center gap-1 text-[#96daf0] text-xs font-bold">
                      <Star size={12} fill="currentColor" />
                      {item.rating}
                    </div>
                  </div>

                  <h3 className={`font-bold text-white line-clamp-2 leading-tight ${item.type === 'banner' ? 'text-4xl' : 'text-xl'}`}>
                    {item.title}
                  </h3>

                  {item.type === 'banner' && (
                    <p className="text-white/60 text-sm line-clamp-2 max-w-xl">
                      {item.description}
                    </p>
                  )}

                  <div className="flex items-center gap-4 pt-2 opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                    <div className="flex items-center gap-2 px-4 py-2 bg-white text-black rounded-full font-bold text-xs transition-transform hover:scale-105 active:scale-95">
                      <Play size={14} fill="currentColor" />
                      Watch Now
                    </div>
                    <div className="p-2 rounded-full bg-white/10  text-white backdrop-blur-md hover:bg-white/20 transition-colors">
                      <Info size={16} />
                    </div>
                  </div>
                  </div>
                </div>
            </AnimeRouteLink>
          </MotionDiv>
        ))}
      </div>
    </div>
  );
};

export default BentoGrid;
