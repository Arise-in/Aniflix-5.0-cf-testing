"use client";
import React from 'react';
import { useSWR } from '@/lib/swrCache';
import Animecards from '../../CardComponent/Animecards';
import styles from '../../../styles/AnimeDetailsBottom.module.css';

export default function Recommendations({ animeId, initialData = [] }) {
  const fetchRecommendations = async () => {
    if (!animeId) return [];
    const parsed = Number.parseInt(String(animeId), 10);
    if (!Number.isFinite(parsed)) return [];
    const resp = await fetch(`/api/anime/recommendations?id=${animeId}`);
    const json = await resp.json();
    return json.data || [];
  };

  const { data: recommendations, isValidating } = useSWR(
    Number.isFinite(Number.parseInt(String(animeId), 10)) ? `recommendations_${animeId}` : null,
    fetchRecommendations,
    {
      fallbackData: initialData,
      revalidateOnFocus: false,
    }
  );

  const items = recommendations || initialData || [];

  if (!isValidating && items.length === 0) {
    return (
      <div className="py-12 text-center text-white/40">
        No recommendations found for this anime.
      </div>
    );
  }

  return (
    <div className="mt-8 mb-6 overflow-hidden">
      <div className="flex items-center gap-2.5 mb-4 px-2 lg:px-1">
        <span className="h-6 w-[4px] rounded-full bg-white/80" />
        <h3 className="text-[20px] text-white font-semibold tracking-wide">Recommended for you</h3>
      </div>
      <Animecards
        data={items}
        cardid="Recommendations"
        show={false}
      />
    </div>
  );
}
