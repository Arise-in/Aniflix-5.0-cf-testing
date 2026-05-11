"use client"
import React, { useState } from 'react';
import Image from 'next/image'
import styles from '../../styles/Animecard.module.css'
import HindiBadge from '@/components/HindiBadge';
import { useIsHindiAnime } from '@/components/providers/HindiAvailabilityProvider';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';

function UpcomingCard({ anime }) {
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const isHindi = useIsHindiAnime(anime);
    const [imageLoaded, setImageLoaded] = useState(false);

    // Extract color from AniList data if available, default to primary
    const dynamicColor = anime.coverImage?.color || 'rgb(var(--primary-color))';

    const getDaysLeft = (airingAt) => {
        const now = Math.floor(Date.now() / 1000);
        const diff = airingAt - now;
        if (diff <= 0) return null;
        const days = Math.floor(diff / (24 * 3600));
        const hours = Math.floor((diff % (24 * 3600)) / 3600);
        
        if (days > 0) return `${days}d left`;
        return `${hours}h left`;
    };

    const daysLeft = anime?.nextAiringEpisode ? getDaysLeft(anime.nextAiringEpisode.airingAt) : null;

    return (
        <div className={styles.upcomingCardWrapper}>
            <div 
                className={styles.upcomingCard}
                style={{ '--glow-color': dynamicColor }}
            >
                {isHindi && <HindiBadge className="right-3 left-auto top-3 bottom-auto px-3 py-1 text-[10px]" />}
                <div className={styles.upcomingGlow} style={{ backgroundColor: dynamicColor }} />
                
                <Image
                    src={anime.coverImage?.extraLarge || anime.coverImage || anime.image}
                    alt={anime.title[animetitle] || anime.title?.romaji}
                    width={220}
                    height={320}
                    className={`${styles.upcomingPoster} ${imageLoaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500`}
                    onLoad={() => setImageLoaded(true)}
                />

                <div className={styles.upcomingOverlay}>
                    <div className={styles.upcomingTag}>
                        {daysLeft ? daysLeft : (anime.status || 'UPCOMING')}
                    </div>
                    
                    <h3 className={styles.upcomingTitle}>
                        {anime.title[animetitle] || anime.title?.romaji}
                    </h3>
                    
                    <div className={styles.upcomingInfo}>
                        {anime.format} • {anime.seasonYear || '2025'}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default UpcomingCard;
