"use client";

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { useSettings } from '@/lib/store';
import { useStore } from 'zustand';
import AnimeRouteLink from '@/components/AnimeRouteLink';

const CACHE_TTL_MS = 1000 * 60 * 3;

function readCache(cacheKey) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.items)) return null;
    if (!parsed?.timestamp || Date.now() - parsed.timestamp > CACHE_TTL_MS) return null;
    return parsed.items;
  } catch {
    return null;
  }
}

function writeCache(cacheKey, items) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      cacheKey,
      JSON.stringify({
        timestamp: Date.now(),
        items,
      }),
    );
  } catch {
    // Ignore storage quota issues.
  }
}

export default function NewOnAniflix() {
  const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
  const cacheKey = `home:new-on-aniflix:v2:${hideAdultContent ? 'safe' : 'all'}`;
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cached = readCache(cacheKey);
    if (cached?.length) {
      setData(cached);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();

    async function fetchData() {
      try {
        const response = await fetch('/api/aniflix/latest?limit=10', {
          cache: 'force-cache',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const json = await response.json();
        const items = Array.isArray(json?.items) ? json.items : [];
        setData(items);
        writeCache(cacheKey, items);
      } catch (error) {
        if (error?.name !== 'AbortError') {
          console.error('Error fetching New On Aniflix:', error);
        }
      } finally {
        setLoading(false);
      }
    }

    fetchData();
    return () => controller.abort();
  }, [cacheKey]);

  if (loading || data.length === 0) return null;

  return (
    <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-8">
      <h2 className="text-white text-2xl font-bold mb-4 ml-2 border-l-4 border-red-500 pl-2">New On Aniflix</h2>
      <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
        {data.map((item) => {
          const infoId = item.anilist_id ? item.anilist_id : `a${item.aid}`;
          const previewAnime = {
            id: infoId,
            anilistId: item.anilist_id || null,
            aid: item.aid || null,
            name: item.name,
            title: {
              english: item.name,
              romaji: item.name,
              native: item.jname || '',
            },
            bannerImage: item.banner || item.poster || null,
            coverImage: item.poster || item.banner || null,
            description: item.synopsis || '',
            genres: item.genre || [],
            status: item.status || null,
            format: item.type || null,
            episodes: item.ep || item.total_episodes || null,
            studios: { nodes: item.studio ? [{ name: item.studio }] : [] },
          };
          return (
            <AnimeRouteLink
              href={`/anime/info/${infoId}`}
              key={`${item.fld_id}-${item.last_updated || item.name}`}
              anime={previewAnime}
              className="flex-none w-[280px] md:w-[320px]"
            >
              <div className="relative group rounded-lg overflow-hidden bg-[#18181b] aspect-video">
                {item.banner || item.poster ? (
                  <Image
                    src={item.banner || item.poster}
                    alt={item.name}
                    fill
                    unoptimized
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-[#27272a]" />
                )}
                <div className="absolute top-0 right-0 bg-black/60 text-white px-2 py-1 rounded-bl-lg text-xs flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-green-500"></span>
                  {item.ep ? `Episode ${item.ep}` : 'New Episode'}
                </div>
                <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black to-transparent">
                  <p className="text-white font-semibold truncate">{item.name}</p>
                  <p className="text-gray-300 text-xs truncate">{(item.genre || []).slice(0, 2).join(' | ')}</p>
                </div>
              </div>
            </AnimeRouteLink>
          );
        })}
      </div>
    </div>
  );
}
