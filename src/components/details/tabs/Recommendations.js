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
    <div className={styles.relations}>
      <h3 className={styles.relationsheading}>Recommended for you</h3>
      <Animecards
        data={items}
        cardid="Recommendations"
        show={false}
      />
    </div>
  );
}
