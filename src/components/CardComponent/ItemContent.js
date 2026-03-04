"use client"
import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image'
import styles from '../../styles/Animecard.module.css'
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { toast } from 'sonner';

import { motion } from 'framer-motion';

function ItemContent({ anime, cardid, landscape, isHindi }) {
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const { user } = useAuth();
    const [imageLoaded, setImageLoaded] = useState(false);
    const [isHovered, setIsHovered] = useState(false);
    const [showVideo, setShowVideo] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [panelPosition, setPanelPosition] = useState('right');
    const [inWatchlist, setInWatchlist] = useState(false);
    const [loadingWatchlist, setLoadingWatchlist] = useState(false);
    const timerRef = useRef(null);
    const cardRef = useRef(null);

    useEffect(() => {
        const checkStatus = async () => {
            if (user && anime?.id && isHovered) {
                const status = await firestoreService.isInWatchlist(user.uid, anime.id);
                setInWatchlist(status);
            }
        };
        checkStatus();
    }, [user, anime?.id, isHovered]);

    const handleWatchlistToggle = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!user) {
            toast.error('Please sign in to add to watchlist');
            return;
        }

        setLoadingWatchlist(true);
        try {
            if (inWatchlist) {
                await firestoreService.removeFromWatchlist(user.uid, anime.id);
                setInWatchlist(false);
                toast.success('Removed from watchlist');
            } else {
                await firestoreService.addToWatchlist(user.uid, anime.id, {
                    title: anime.title[animetitle] || anime.title.romaji,
                    coverImage: anime.coverImage || anime.image
                });
                setInWatchlist(true);
                toast.success('Added to watchlist');
            }
        } catch (error) {
            toast.error('Failed to update watchlist');
        } finally {
            setLoadingWatchlist(false);
        }
    };

    function containsEngChar(text) {
        if (!text) return false;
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

    const handleMouseEnter = () => {
        if (landscape) return;
        setIsHovered(true);
        
        // Calculate position
        if (cardRef.current) {
            const rect = cardRef.current.getBoundingClientRect();
            const spaceRight = window.innerWidth - rect.right;
            const spaceLeft = rect.left;
            
            if (spaceRight < 320 && spaceLeft > 320) {
                setPanelPosition('left');
            } else {
                setPanelPosition('right');
            }
        }

        timerRef.current = setTimeout(() => {
            setShowVideo(true);
        }, 2000);
    };

    const handleMouseLeave = () => {
        setIsHovered(false);
        setShowVideo(false);
        if (timerRef.current) {
            clearTimeout(timerRef.current);
        }
    };

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    const trailerId = anime?.trailer?.site === 'youtube' ? anime.trailer.id : null;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const widgetReferrer = typeof window !== 'undefined' ? window.location.href : '';

    return (
        <motion.div 
            ref={cardRef}
            className={`${styles.carditem} ${landscape ? styles.landscape : ''} group relative`}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            whileHover={{ y: -5, transition: { duration: 0.2 } }}
            whileTap={{ scale: 0.97 }}
        >
            <div className={`${styles.cardimgcontainer}`}>
                {isHindi && (
                    <div className={`${styles.hindiBadge} ${(!landscape && (cardid === 'Recent Episodes' || cardid === 'Related Anime')) ? '!top-[30px]' : ''}`}>
                        Hindi
                    </div>
                )}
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

            {/* Hover Panel */}
            {isHovered && !landscape && (
                <div className={`${styles.hoverPanel} ${styles[panelPosition]}`} onClick={(e) => e.stopPropagation()}>
                    <div className={styles.panelContent}>
                        <div className={styles.mediaContainer}>
                            {showVideo && trailerId ? (
                                <div className={styles.videoWrapper}>
                                        <iframe
                                            src={`https://www.youtube.com/embed/${trailerId}?autoplay=1&mute=${isMuted ? 1 : 0}&controls=0&playsinline=1&fs=0&iv_load_policy=3&cc_load_policy=0&disablekb=1&modestbranding=1&rel=0&loop=1&playlist=${trailerId}&origin=${origin}&widget_referrer=${widgetReferrer}`}
                                            title="Trailer"
                                            frameBorder="0"
                                            allow="autoplay; encrypted-media; picture-in-picture"
                                            allowFullScreen={false}
                                            className={styles.iframeVideo}
                                            style={{ transform: 'scale(1.25)', width: '100%', height: '100%' }}
                                        />
                                    
                                    {/* Branding Masks to hide remaining YT elements */}
                                    <div className="absolute top-0 left-0 w-full h-[20%] bg-gradient-to-b from-black/80 to-transparent pointer-events-none z-10" />
                                    <div className="absolute bottom-0 left-0 w-full h-[20%] bg-gradient-to-t from-black/80 to-transparent pointer-events-none z-10" />

                                    <button 
                                        className={styles.muteButton}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setIsMuted(!isMuted);
                                        }}
                                    >
                                        {isMuted ? (
                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
                                        ) : (
                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                                        )}
                                    </button>
                                </div>
                            ) : (
                                <Image
                                    src={anime.bannerImage || anime.coverImage}
                                    alt="Banner"
                                    width={350}
                                    height={200}
                                    className={styles.panelBanner}
                                />
                            )}
                            <div className={styles.panelOverlay} />
                        </div>
                        
                        <div className={styles.panelDetails}>
                            <h3 className={styles.panelTitle}>
                                {containsEngChar(anime.title[animetitle]) ? anime.title[animetitle] : anime.title.romaji}
                            </h3>
                            
                            <div className={styles.panelMeta}>
                                <span className={styles.panelScore}>
                                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="text-yellow-400"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"></path></svg>
                                    {anime.averageScore ? `${anime.averageScore}%` : 'N/A'}
                                </span>
                                <span className={styles.panelYear}>{anime.seasonYear || 'N/A'}</span>
                                <span className={styles.panelFormat}>{anime.format}</span>
                                <span className={styles.panelEpisodes}>{anime.episodes || '?'} EPS</span>
                            </div>

                            <p className={styles.panelSynopsis}>
                                {anime.description?.replace(/<[^>]*>?/gm, '').slice(0, 120)}...
                            </p>

                            <div className={styles.panelGenres}>
                                {anime.genres?.slice(0, 3).map((genre, i) => (
                                    <span key={i} className={styles.genreTag}>{genre}</span>
                                ))}
                            </div>

                            <div className={styles.actionButtons}>
                                <button className={styles.watchNowButton}>
                                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                                    Watch Now
                                </button>
                                <button 
                                    className={`${styles.saveButton} ${inWatchlist ? styles.active : ''}`}
                                    onClick={handleWatchlistToggle}
                                    disabled={loadingWatchlist}
                                >
                                    {loadingWatchlist ? (
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill={inWatchlist ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                                        </svg>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </motion.div>
    )
}

export default ItemContent

