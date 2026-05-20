"use client";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image'
import styles from '../../styles/Animecard.module.css'
import HindiBadge from '@/components/HindiBadge';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { useThemeStore } from '@/utils/themeStore';
import { createBrandedMediaPlaceholder } from '@/lib/themeBrand';
import BrandSpinner from '@/components/BrandSpinner';
import { usePlaybackCache } from '@/lib/store';
import { useRouter } from 'next/navigation';
import Hls from 'hls.js';

let youtubeApiPromise;
const YT_MAIN_HOST = 'https://www.youtube.com';
const YT_NOCOOKIE_HOST = 'https://www.youtube-nocookie.com';

function loadYouTubeApi() {
    if (typeof window === 'undefined') return Promise.resolve(null);
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (youtubeApiPromise) return youtubeApiPromise;

    youtubeApiPromise = new Promise((resolve) => {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        if (firstScriptTag) {
            firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
        } else {
            document.head.appendChild(tag);
        }

        const previousReady = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
            if (typeof previousReady === 'function') previousReady();
            resolve(window.YT);
        };
    });
    return youtubeApiPromise;
}

function getPreferredYouTubeHost() {
    if (typeof window === 'undefined') return YT_NOCOOKIE_HOST;
    try {
        return localStorage.getItem('yt_use_main_host') === 'true'
            ? YT_MAIN_HOST
            : YT_NOCOOKIE_HOST;
    } catch {
        return YT_NOCOOKIE_HOST;
    }
}

const trailerResumeTimes = new Map();

function ItemContent({ anime, cardid, landscape, isHindi }) {
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const currentTheme = useThemeStore((state) => state.theme);
    const { user } = useAuth();
    const [imageLoaded, setImageLoaded] = useState(false);
    const [isHovered, setIsHovered] = useState(false);
    const [showVideo, setShowVideo] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [panelPosition, setPanelPosition] = useState('right');
    const [inWatchlist, setInWatchlist] = useState(false);
    const [loadingWatchlist, setLoadingWatchlist] = useState(false);

    const [isPlaying, setIsPlaying] = useState(false);
    const [isReady, setIsReady] = useState(false);
    const [progress, setProgress] = useState(0);
    const [shouldShowTrailer, setShouldShowTrailer] = useState(false);
    const [playerHost, setPlayerHost] = useState(getPreferredYouTubeHost);
    const [isScrubbing, setIsScrubbing] = useState(false);
    const [fallbackMode, setFallbackMode] = useState(false);

    // Animetsu Protocol: Inline Hover Playback
    const [directStreamUrl, setDirectStreamUrl] = useState(null);
    const [isHoverPlaying, setIsHoverPlaying] = useState(false);
    const miniPlayerRef = useRef(null);
    const hlsRef = useRef(null);

    const playerRef = useRef(null);
    const mountRef = useRef(null);
    const progressTimerRef = useRef(null);
    const progressTrackRef = useRef(null);
    const timerRef = useRef(null);
    const cardRef = useRef(null);
    const setPrefetchCache = usePlaybackCache(state => state.setPrefetchCache);
    const router = useRouter();
    const [hoverHash, setHoverHash] = useState(null);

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
                const watchTitle =
                    typeof anime?.title === 'object'
                        ? (anime.title?.[animetitle] || anime.title?.romaji || anime.title?.english || anime.title?.native)
                        : (anime?.title || anime?.name || 'Untitled');
                const watchCover =
                    typeof anime?.coverImage === 'string'
                        ? anime.coverImage
                        : (anime?.coverImage?.extraLarge || anime?.coverImage?.large || anime?.coverImage?.medium) || anime?.image || posterFallback;
                await firestoreService.addToWatchlist(user.uid, anime.id, {
                    title: watchTitle,
                    coverImage: watchCover,
                    genres: anime?.genres || [],
                    isAdult: Boolean(anime?.isAdult),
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
        const englishRegex = /[a-zA-Z]/;
        return englishRegex.test(text);
    }

    const currentEp = anime?.currentEpisode || anime?.latestEpisode?.replace('Episode ', '') || '?';
    const titleRaw = anime?.title;
    const titleByLang =
        titleRaw && typeof titleRaw === 'object'
            ? (titleRaw?.[animetitle] || titleRaw?.romaji || titleRaw?.english || titleRaw?.native)
            : null;
    const titleValue =
        titleByLang ||
        (typeof titleRaw === 'string' ? titleRaw : null) ||
        anime?.name ||
        'Untitled';
    const romajiFallback =
        titleRaw && typeof titleRaw === 'object'
            ? (titleRaw?.romaji || titleRaw?.english || titleRaw?.native)
            : null;
    const displayTitle = containsEngChar(titleValue) ? titleValue : (romajiFallback || titleValue);
    const panelFormat = anime?.format ? String(anime.format).replace(/_/g, ' ') : null;
    const panelYear = anime?.seasonYear || anime?.startDate?.year || null;
    const panelEpisodes = anime?.episodes || anime?.totalEpisodes || null;
    const scoreValue = Number(anime?.averageScore);
    const panelScore = Number.isFinite(scoreValue) && scoreValue > 0 ? `${Math.round(scoreValue)}%` : 'N/A';
    const statusLabel = anime?.status ? String(anime.status).replace(/_/g, ' ') : null;
    const rawSynopsis = anime?.description ? anime.description.replace(/<[^>]*>?/gm, '').trim() : '';
    const synopsis = rawSynopsis ? `${rawSynopsis.slice(0, 120)}...` : 'No description available.';
    const posterFallback = React.useMemo(
        () => createBrandedMediaPlaceholder({ theme: currentTheme, variant: 'poster', subtitle: 'CURATED . BRANDED . FAST' }),
        [currentTheme]
    );
    const bannerFallback = React.useMemo(
        () => createBrandedMediaPlaceholder({ theme: currentTheme, variant: 'landscape', subtitle: 'WATCH . TRACK . SHARE' }),
        [currentTheme]
    );
    const fallbackImage = landscape ? bannerFallback : posterFallback;
    const coverImageValue = anime?.coverImage;
    const coverImageSrc = typeof coverImageValue === 'string'
        ? coverImageValue
        : (coverImageValue?.extraLarge || coverImageValue?.large || coverImageValue?.medium);
    const bannerSrc = anime?.bannerImage || coverImageSrc || anime?.image || bannerFallback;
    const posterSrc = coverImageSrc || anime?.image || anime?.bannerImage || posterFallback;
    const useGlassHindiBadge = cardid === 'Recommendations' || cardid === 'Related Anime';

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

    const stopProgressTimer = useCallback(() => {
        if (progressTimerRef.current) {
            clearInterval(progressTimerRef.current);
            progressTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        const checkStatus = async () => {
            if (user && anime?.id && isHovered) {
                const status = await firestoreService.isInWatchlist(user.uid, anime.id);
                setInWatchlist(status);
            }
        };
        checkStatus();
    }, [user, anime?.id, isHovered]);

    const handleMouseEnter = () => {
        if (landscape) return;
        setIsHovered(true);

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
            setShouldShowTrailer(true);
        }, 400);

        // Animetsu Protocol: Instant hover prefetch
        if (!hoverHash && anime?.id) {
            const hash = Array.from(crypto.getRandomValues(new Uint8Array(8)))
              .map(b => b.toString(16).padStart(2, '0'))
              .join('');

            setHoverHash(hash);

            const epNum = anime?.currentEpisode || anime?.episodes || 1;
            const titlesQuery = [
                anime?.title?.english,
                anime?.title?.romaji,
                anime?.title?.native,
                anime?.name
            ].filter(Boolean).map(t => `titles[]=${encodeURIComponent(t)}`).join('&');

            // Prefetch stream data
            fetch(`/api/aniflix/prefetch?aid=${anime.id}&anilistId=${anime.id}&ep=${epNum}&${titlesQuery}`)
                .then(res => res.ok ? res.json() : null)
                .then(data => {
                    if (data) {
                        const targetServer = data.firstAvailable || 'beru';
                        setPrefetchCache(hash, {
                            animeId: anime.id,
                            ep: epNum,
                            prefetchData: data,
                            timestamp: Date.now(),
                            audio: isHindi ? 'hindi' : 'sub', // fallback assumption
                            server: targetServer
                        });

                        // Phase 6: Set direct stream URL to mount mini player
                        if (data.results && data.results[targetServer] && data.results[targetServer].embedUrl) {
                            const embedUrl = data.results[targetServer].embedUrl;

                            if (embedUrl.includes('.m3u8')) {
                                setDirectStreamUrl(embedUrl);
                            } else {
                                // Hit our Extractor API
                                fetch(`/api/extract?server=${targetServer}&url=${encodeURIComponent(embedUrl)}`)
                                    .then(res => res.ok ? res.json() : null)
                                    .then(extData => {
                                        if (extData && extData.streamUrl) {
                                            setDirectStreamUrl(extData.streamUrl);
                                        }
                                    }).catch(console.error);
                            }
                        }
                    }
                })
                .catch(err => console.error('Prefetch hover failed', err));
        }
    };

    const handleMouseLeave = () => {
        setIsHovered(false);
        setShouldShowTrailer(false);
        setShowVideo(false);
        setDirectStreamUrl(null);
        setIsHoverPlaying(false);
        if (hlsRef.current) {
            hlsRef.current.destroy();
            hlsRef.current = null;
        }
        if (timerRef.current) {
            clearTimeout(timerRef.current);
        }
    };

    // Handle mini player mounting for Phase 6
    useEffect(() => {
        if (!isHovered || !directStreamUrl || !miniPlayerRef.current) return;

        const video = miniPlayerRef.current;
        let hls = null;

        if (Hls.isSupported() && directStreamUrl.includes('.m3u8')) {
            hls = new Hls({
                startLevel: 0, // Auto-start at lowest quality for faster background load
                capLevelToPlayerSize: true, // Optimise for small card size
                autoStartLoad: true
            });
            hlsRef.current = hls;
            hls.loadSource(directStreamUrl);
            hls.attachMedia(video);
            hls.on(Hls.Events.MANIFEST_PARSED, () => {
                video.play().then(() => setIsHoverPlaying(true)).catch(() => {});
            });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
            // Safari native HLS support
            video.src = directStreamUrl;
            video.addEventListener('loadedmetadata', () => {
                video.play().then(() => setIsHoverPlaying(true)).catch(() => {});
            });
        }

        return () => {
            if (hls) hls.destroy();
            hlsRef.current = null;
        };
    }, [isHovered, directStreamUrl]);

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
            stopProgressTimer();
            if (hlsRef.current) {
                hlsRef.current.destroy();
            }
            if (playerRef.current && typeof playerRef.current.destroy === 'function') {
                playerRef.current.destroy();
            }
            playerRef.current = null;
        };
    }, [stopProgressTimer]);

    const site = anime?.trailer?.site?.toLowerCase();
    const trailerId = site === 'youtube' ? anime.trailer.id : null;

    useEffect(() => {
        if (!shouldShowTrailer || !trailerId || fallbackMode || !isHovered) return;

        let mounted = true;
        let hasReady = false;
        let readyTimeout = null;

        const init = async () => {
            const YT = await loadYouTubeApi();
            if (!mounted || !YT) return;

            const origin = typeof window !== 'undefined' ? window.location.origin : '';
            const widgetReferrer = typeof window !== 'undefined' ? window.location.href : '';

            if (!playerRef.current && mountRef.current) {
                readyTimeout = setTimeout(() => {
                    if (!mounted || hasReady) return;
                    setFallbackMode(true);
                    setShowVideo(true);
                }, 4500);

                playerRef.current = new YT.Player(mountRef.current, {
                    host: playerHost,
                    videoId: trailerId,
                    playerVars: {
                        autoplay: 1,
                        controls: 0,
                        fs: 0,
                        disablekb: 1,
                        playsinline: 1,
                        mute: 1,
                    },
                    events: {
                        onReady: (event) => {
                            hasReady = true;
                            if (readyTimeout) clearTimeout(readyTimeout);
                            setIsReady(true);
                            try {
                                event.target.mute();
                                const resumeAt = Number(trailerResumeTimes.get(trailerId) || 0);
                                if (resumeAt > 0.75) event.target.seekTo(resumeAt, true);
                                event.target.playVideo();
                            } catch { }
                            // Safety fallback to show video after a delay even if PLAYING event is missed
                            setTimeout(() => { if (mounted) setShowVideo(true); }, 1500);
                        },
                        onStateChange: (event) => {
                            if (!window.YT) return;
                            if (event.data === window.YT.PlayerState.PLAYING) {
                                setIsPlaying(true);
                                setTimeout(() => { if (mounted) setShowVideo(true); }, 150);
                            }
                            if (event.data === window.YT.PlayerState.PAUSED) {
                                setIsPlaying(false);
                                setShowVideo(true);
                            }
                            if (event.data === window.YT.PlayerState.ENDED) {
                                setIsPlaying(false);
                                setShowVideo(false);
                                setProgress(0);
                                trailerResumeTimes.delete(trailerId);
                            }
                        },
                        onError: () => {
                            setFallbackMode(true);
                            setShowVideo(true);
                        }
                    }
                });
            }
        };

        init();
        return () => {
            mounted = false;
            if (readyTimeout) clearTimeout(readyTimeout);
        };
    }, [shouldShowTrailer, trailerId, playerHost, fallbackMode, isHovered]);

    useEffect(() => {
        if (!shouldShowTrailer && playerRef.current) {
            let currentTime = 0;
            try { currentTime = playerRef.current.getCurrentTime?.() || 0; } catch { }
            if (trailerId && currentTime > 0.75) trailerResumeTimes.set(trailerId, currentTime);
            try {
                playerRef.current.stopVideo?.();
                playerRef.current.destroy?.();
            } catch { }
            playerRef.current = null;
            setIsReady(false);
            setIsPlaying(false);
            setShowVideo(false);
            setProgress(0);
            stopProgressTimer();
        }
    }, [shouldShowTrailer, stopProgressTimer, trailerId]);

    useEffect(() => {
        if (!shouldShowTrailer || !isPlaying || !playerRef.current || isScrubbing) {
            stopProgressTimer();
            return;
        }
        progressTimerRef.current = setInterval(() => {
            try {
                const duration = playerRef.current.getDuration?.() || 0;
                const current = playerRef.current.getCurrentTime?.() || 0;
                if (duration > 0) setProgress(Math.min(100, (current / duration) * 100));
            } catch { }
        }, 200);
        return () => stopProgressTimer();
    }, [shouldShowTrailer, isPlaying, stopProgressTimer, isScrubbing]);

    const togglePlay = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!playerRef.current) return;
        if (isPlaying) playerRef.current.pauseVideo();
        else playerRef.current.playVideo();
    };

    const toggleMute = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!playerRef.current) { setIsMuted(!isMuted); return; }
        if (isMuted) playerRef.current.unMute();
        else playerRef.current.mute();
        setIsMuted(!isMuted);
    };

    const seekToProgressRatio = useCallback((ratio) => {
        if (!playerRef.current) return;
        const clamped = Math.max(0, Math.min(1, ratio));
        try {
            const duration = playerRef.current.getDuration?.() || 0;
            if (!duration) return;
            const target = duration * clamped;
            playerRef.current.seekTo(target, true);
            setProgress(clamped * 100);
            if (trailerId) trailerResumeTimes.set(trailerId, target);
        } catch { }
    }, [trailerId]);

    const seekFromClientX = useCallback((clientX) => {
        if (!progressTrackRef.current) return;
        const rect = progressTrackRef.current.getBoundingClientRect();
        const ratio = (clientX - rect.left) / rect.width;
        seekToProgressRatio(ratio);
    }, [seekToProgressRatio]);

    const onTrackPointerDown = (e) => {
        e.preventDefault(); e.stopPropagation();
        setIsScrubbing(true);
        seekFromClientX(e.clientX);
    };

    useEffect(() => {
        if (!isScrubbing) return;
        const onMove = (e) => seekFromClientX(e.clientX);
        const onUp = (e) => {
            seekFromClientX(e.clientX);
            setIsScrubbing(false);
            if (playerRef.current && isPlaying) playerRef.current.playVideo();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }, [isScrubbing, isPlaying, seekFromClientX]);

    return (
        <motion.div
            ref={cardRef}
            className={`${styles.carditem} ${landscape ? styles.landscape : ''} group relative`}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onTouchStart={handleMouseEnter}
            whileHover={{ y: -5, transition: { duration: 0.2 } }}
            whileTap={{ scale: 0.97 }}
            onClick={(e) => {
                if (hoverHash && cardid === 'Recent Episodes') {
                    e.preventDefault();
                    e.stopPropagation();
                    router.push(`/anime/watch/direct/${hoverHash}`);
                }
            }}
        >
            <div className={`${styles.cardimgcontainer}`}>
                {isHindi && (
                    <HindiBadge variant="glass" className="bottom-2 right-2 tracking-wide" />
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
                                {displayTitle}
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
                    src={(landscape ? bannerSrc : posterSrc) || bannerSrc || posterSrc}
                    alt={displayTitle}
                    width={landscape ? 280 : 155}
                    height={landscape ? 155 : 230}
                    placeholder="blur"
                    loading={landscape ? 'eager' : 'lazy'}
                    fetchPriority={landscape ? 'high' : 'auto'}
                    blurDataURL={fallbackImage}
                    className={`${styles.cardimage} opacity-0 transition-all duration-500`}
                    onLoad={(e) => e.target.classList.remove('opacity-0')}
                />

                {/* Mini Player for Phase 6 */}
                {!landscape && isHovered && directStreamUrl && (
                    <div className="absolute inset-0 z-[2] overflow-hidden bg-black transition-opacity duration-500 rounded-xl" style={{ opacity: isHoverPlaying ? 1 : 0 }}>
                        <video
                            ref={miniPlayerRef}
                            className="w-full h-full object-cover pointer-events-none"
                            muted
                            autoPlay
                            playsInline
                            loop
                        />
                    </div>
                )}

                {/* Futuristic Hover Overlay */}
                {!landscape && (
                    <div className="absolute inset-0 z-[3] bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-3 pointer-events-none">
                        <div className="flex items-center gap-2 mb-1">
                            <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center shadow-lg shadow-primary/20">
                                <svg className="w-3 h-3 text-white fill-current" viewBox="0 0 24 24">
                                    <path d="M8 5v14l11-7z" />
                                </svg>
                            </div>
                            <span className="text-[10px] font-bold text-white uppercase tracking-wider">{panelFormat || "ANIME"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${anime.status === 'RELEASING' ? 'text-green-400 border-green-500/30' : 'text-white/60 border-white/10'}`}>
                                {statusLabel || 'N/A'}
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
                    {displayTitle}
                </span>
            )}

            {/* Hover Panel */}
            {isHovered && !landscape && (
                <div className={`${styles.hoverPanel} ${styles[panelPosition]}`} onClick={(e) => e.stopPropagation()}>
                    <div className={styles.panelContent}>
                        <div className={styles.mediaContainer}>
                            <AnimatePresence>
                                {(!showVideo || !shouldShowTrailer) && (
                                    <motion.div
                                        key="banner"
                                        initial={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.4 }}
                                        className="absolute inset-0 z-[1]"
                                    >
                                        <Image
                                            src={bannerSrc || posterSrc}
                                            alt="Banner"
                                            width={350}
                                            height={200}
                                            className={styles.panelBanner}
                                        />
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {trailerId && (
                                <AnimatePresence>
                                    {shouldShowTrailer && !fallbackMode && (
                                        <motion.div
                                            key="trailer"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: showVideo ? 1 : 0 }}
                                            transition={{ duration: 0.6 }}
                                            className={`${styles.videoWrapper} ${showVideo ? styles.videoVisible : ''}`}
                                        >
                                            <div ref={mountRef} className={styles.iframeVideo} />
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            )}

                            {trailerId && fallbackMode && shouldShowTrailer && (
                                <div className={`${styles.videoWrapper} ${styles.videoVisible} ${styles.fallbackMode}`}>
                                    <iframe
                                        src={`https://www.youtube.com/embed/${trailerId}?autoplay=1&mute=${isMuted ? 1 : 0}&controls=0&playsinline=1&modestbranding=1&rel=0&disablekb=1&fs=0&iv_load_policy=3&autohide=1`}
                                        title="Trailer Fallback"
                                        className={styles.iframeVideo}
                                    />
                                </div>
                            )}

                            {trailerId && shouldShowTrailer && !fallbackMode && showVideo && (
                                <>
                                    <div className={styles.brandingMaskTop} />
                                    <div className={styles.brandingMaskBottom} />

                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        className={styles.controlsOverlay}
                                    >
                                        <button className={styles.controlLeft} onClick={togglePlay}>
                                            {isPlaying ? (
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M10 5v14M14 5v14" /></svg>
                                            ) : (
                                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                                            )}
                                        </button>

                                        <button className={styles.controlRight} onClick={toggleMute}>
                                            {isMuted ? (
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m23 9-6 6" /><path d="m17 9 6 6" /></svg>
                                            ) : (
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></svg>
                                            )}
                                        </button>

                                        <div
                                            ref={progressTrackRef}
                                            className={styles.progressTrack}
                                            onPointerDown={onTrackPointerDown}
                                        >
                                            <span className={styles.progressFill} style={{ width: `${progress}%` }} />
                                            <span className={styles.progressThumb} style={{ left: `${progress}%` }} />
                                        </div>
                                    </motion.div>
                                </>
                            )}
                            <div className={styles.panelOverlay} />
                        </div>

                        <div className={styles.panelDetails}>
                            <h3 className={styles.panelTitle}>
                                {displayTitle}
                            </h3>

                            <div className={styles.panelMeta}>
                                <span className={styles.panelScore}>
                                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="text-yellow-400"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"></path></svg>
                                    {panelScore}
                                </span>
                                <span className={styles.panelYear}>{panelYear || 'N/A'}</span>
                                <span className={styles.panelFormat}>{panelFormat || 'N/A'}</span>
                                <span className={styles.panelEpisodes}>{panelEpisodes || '?'} EPS</span>
                            </div>

                            <p className={styles.panelSynopsis}>
                                {synopsis}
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
                                        <BrandSpinner size={16} className="mx-auto" />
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
