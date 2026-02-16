"use client"
import React, { useState } from 'react';
import Image from 'next/image'
import styles from '../../styles/Animecard.module.css'
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';

function ItemContent({ anime, cardid, landscape }) {
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const [imageLoaded, setImageLoaded] = useState(false);

    function containsEngChar(text) {
        const englishRegex = /[a-zA-Z!@#$%^&*()_+{}\[\]:;<>,.?~\\/-] /;
        return englishRegex.test(text);
    }

    const currentEp = anime?.currentEpisode || anime?.latestEpisode?.replace('Episode ', '') || '?';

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
        <div className={`${styles.carditem} ${landscape ? styles.landscape : ''} group`}>
            <div className={`${styles.cardimgcontainer}`}>
                {daysLeft && (
                    <div className={styles.daysLeftBadge}>
                        {daysLeft}
                    </div>
                )}
                {landscape && (
                    <>
                        <div className={styles.episodeBadge}>
                            <span className={styles.badgeDot}></span>
                            <span className="font-bold">EPISODE {currentEp}</span>
                        </div>
                        <div className={styles.bottomOverlay}>
                            <span className={styles.landscapeTitle}>
                                {containsEngChar(anime.title[animetitle]) ? anime.title[animetitle] : anime.title.romaji}
                            </span>
                            <div className={styles.genreList}>
                                {anime.genres?.slice(0, 3).map((genre, index) => (
                                    <span key={index} className={styles.genreItem}>
                                        {genre}{index < Math.min(anime.genres.length, 3) - 1 ? ' \u2022 ' : ''}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </>
                )}
                {!landscape && cardid === 'Recent Episodes' && (
                    <div className={`${styles.episodeBadge} !top-0 !right-0 !rounded-none !rounded-bl-xl !bg-black/70`}>
                        <span className={styles.badgeDot}></span>
                        <span className='font-bold text-[10px]'>EP {currentEp}</span>
                    </div>
                )}
                {!landscape && cardid === 'Related Anime' && (
                    <div className={`${styles.episodeBadge} !top-0 !right-0 !rounded-none !rounded-bl-xl !bg-black/70 !border-none`}>
                         <span className='font-bold text-[10px] uppercase'>{anime?.relationType}</span>
                    </div>
                )}
                <Image
                    src={(landscape && anime?.bannerImage) ? anime?.bannerImage : (anime?.coverImage || anime?.image)}
                    alt={anime?.title[animetitle] || anime?.title?.romaji}
                    width={landscape ? 280 : 155}
                    height={landscape ? 155 : 230}
                    placeholder="blur"
                    loading='eager'
                    blurDataURL={'https://wallpapercave.com/wp/wp11913677.jpg' || anime.coverImage || anime.image}
                    className={`${styles.cardimage} opacity-0 transition-all duration-500`}
                    onLoad={(e) => e.target.classList.remove('opacity-0')}
                />
                
                {/* Futuristic Hover Overlay */}
                {!landscape && (
                   <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-3 pointer-events-none">
                       <div className="flex items-center gap-2 mb-1">
                           <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center shadow-lg shadow-primary/20">
                               <svg className="w-3 h-3 text-white fill-current" viewBox="0 0 24 24">
                                   <path d="M8 5v14l11-7z" />
                               </svg>
                           </div>
                           <span className="text-[10px] font-bold text-white uppercase tracking-wider">{anime.format || "ANIME"}</span>
                       </div>
                       <div className="flex items-center gap-2">
                           <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${anime.status === 'RELEASING' ? 'text-green-400 border-green-500/30' : 'text-white/60 border-white/10'}`}>
                               {anime.status}
                           </span>
                           <span className="text-[9px] font-bold text-white/50 uppercase">
                               {cardid === 'Recent Episodes' ? (
                                   `Total: ${anime?.totalEpisodes || '?'}`
                               ) : (
                                   `EPISODES: ${anime?.episodes || '?'}`
                               )}
                           </span>
                       </div>
                   </div>
                )}
            </div>
            {!landscape && (
                <span className={styles.cardtitle}>
                    <span className={`aspect-square w-1.5 h-1.5 inline-block mr-1.5 rounded-full ${anime.status === "NOT_YET_RELEASED" ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]' : anime.status === 'RELEASING' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]' : 'hidden'}`}>
                    </span>
                    {containsEngChar(anime.title[animetitle]) ? anime.title[animetitle] : anime.title.romaji}
                </span>
            )}
        </div>
    )
}

export default ItemContent
