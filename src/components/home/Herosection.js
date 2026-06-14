"use client"
import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import styles from '../../styles/Herosection.module.css';
import Image from 'next/image';
import { useSettings, useTitle, useAccentColor, usePerf } from '@/lib/store';
import { useStore } from 'zustand';
import { buildWatchUrl } from '@/utils/watchUrl';
import AnimeRouteLink from '@/components/AnimeRouteLink';
import { useHindiIdSet } from '@/components/providers/HindiAvailabilityProvider';

const SLIDE_INTERVAL = 45000;
const HERO_LOGO_CACHE_PREFIX = 'hero-logo:v2:';
const heroLogoMemoryCache = new Map();

function getHeroTitle(item, titlePreference) {
    return (
        item?.title?.[titlePreference] ||
        item?.title?.english ||
        item?.title?.romaji ||
        item?.title?.userPreferred ||
        'Untitled'
    );
}

function getHeroVisual(item) {
    if (!item) return null;
    return (
        item?.bannerImage ||
        item?.coverImage?.extraLarge ||
        item?.coverImage?.large ||
        '/default-banner.svg'
    );
}

function buildHeroLogoTitleCandidates(item, titlePreference) {
    if (!item) return [];

    const collected = [
        item?.title?.[titlePreference],
        item?.title?.english,
        item?.title?.romaji,
        item?.title?.native,
        item?.title?.userPreferred,
        ...(Array.isArray(item?.synonyms) ? item.synonyms : []),
    ].filter(Boolean);

    const candidates = new Set();

    for (const entry of collected) {
        const title = String(entry).trim();
        if (!title) continue;
        candidates.add(title);

        const noSeason = title
            .replace(/\b(\d+)(st|nd|rd|th)\s+season\b/gi, '')
            .replace(/\bseason\s*\d+\b/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim();
        if (noSeason && noSeason !== title) {
            candidates.add(noSeason);
        }

        if (title.includes(':')) {
            const beforeColon = title.split(':')[0]?.trim();
            if (beforeColon) candidates.add(beforeColon);
        }

        if (title.includes(' - ')) {
            const beforeDash = title.split(' - ')[0]?.trim();
            if (beforeDash) candidates.add(beforeDash);
        }
    }

    return Array.from(candidates);
}

function readHeroLogoCache(id) {
    if (!id) return undefined;
    if (heroLogoMemoryCache.has(id)) return heroLogoMemoryCache.get(id);
    if (typeof window === 'undefined') return undefined;

    try {
        const raw = window.sessionStorage.getItem(`${HERO_LOGO_CACHE_PREFIX}${id}`);
        if (raw === null) return undefined;
        const parsed = JSON.parse(raw);
        const nextValue = parsed?.logo || '';
        heroLogoMemoryCache.set(id, nextValue);
        return nextValue;
    } catch {
        return undefined;
    }
}

function writeHeroLogoCache(id, logo) {
    if (!id) return;
    const nextValue = logo || '';
    heroLogoMemoryCache.set(id, nextValue);
    if (typeof window === 'undefined') return;

    try {
        window.sessionStorage.setItem(
            `${HERO_LOGO_CACHE_PREFIX}${id}`,
            JSON.stringify({ logo: nextValue }),
        );
    } catch {
        // Ignore storage failures.
    }
}

function Herosection({ data, hindiIds = [] }) {
    const hindiSet = useHindiIdSet(Array.isArray(data) ? data : [], hindiIds);
    const settings = useStore(useSettings, (state) => state.settings);
    const setAccentColor = useAccentColor((state) => state.setAccentColor);
    const [isMuted, setIsMuted] = useState(true);
    const playerRef = useRef(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [filteredData, setFilteredData] = useState([]);
    const [isVisible, setIsVisible] = useState(true);
    const herosectionRef = useRef(null);
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const perf = usePerf((state) => ({
        saveData: state.saveData,
        allowHeroTrailer: state.allowHeroTrailer,
        allowAutoSlide: state.allowAutoSlide,
        heroProgressMs: state.heroProgressMs,
    }));
    const touchStartX = useRef(0);
    const touchEndX = useRef(0);
    const slideTimerRef = useRef(null);
    const playerInitialized = useRef(false);
    const [isVideoReady, setIsVideoReady] = useState(false);
    const readyTimeoutRef = useRef(null);
    const [heroLogo, setHeroLogo] = useState('');

    const populardata = filteredData[currentIndex] || null;
    const displayTitle = getHeroTitle(populardata, animetitle);
    const heroVisual = getHeroVisual(populardata);
    const heroLogoCandidates = useMemo(
        () => buildHeroLogoTitleCandidates(populardata, animetitle),
        [animetitle, populardata],
    );

    useEffect(() => {
        if (populardata?.color) {
            setAccentColor(populardata.color);
        } else {
            setAccentColor('rgb(var(--primary-color))'); // Reset to default if no color
        }
    }, [populardata, setAccentColor]);

    useEffect(() => {
        const allowHeroTrailer = settings.herotrailer !== false && perf.allowHeroTrailer && !perf.saveData;
        if (!isVisible || !allowHeroTrailer) return;
        if (!window.YT) {
            const tag = document.createElement('script');
            tag.src = "https://www.youtube.com/iframe_api";
            const firstScriptTag = document.getElementsByTagName('script')[0];
            firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
        }
    }, [perf.allowHeroTrailer, perf.saveData, settings.herotrailer, isVisible]);

    useEffect(() => {
        if (data && Array.isArray(data) && data.length > 0) {
            const filtered = data.filter(item =>
                item && 
                getHeroVisual(item) &&
                item.status !== 'NOT_YET_RELEASED'
            );

            const source = filtered.length > 0 ? filtered : data;
            const nextData = [...source]
                .sort((left, right) => {
                    const leftHindi = hindiSet.has(String(left?.id || ''));
                    const rightHindi = hindiSet.has(String(right?.id || ''));
                    if (leftHindi === rightHindi) return 0;
                    return leftHindi ? -1 : 1;
                })
                .slice(0, 10);

            setFilteredData(nextData);
            setCurrentIndex((current) => {
                if (nextData.length === 0) return 0;
                return Math.min(current, nextData.length - 1);
            });
        } else {
            setFilteredData([]);
            setCurrentIndex(0);
        }
    }, [data, hindiSet]);

    const goToSlide = useCallback((index) => {
        if (filteredData.length === 0) return;
        const newIndex = ((index % filteredData.length) + filteredData.length) % filteredData.length;
        setCurrentIndex(newIndex);
    }, [filteredData.length]);

    const nextSlide = useCallback(() => {
        goToSlide(currentIndex + 1);
    }, [currentIndex, goToSlide]);

    const prevSlide = useCallback(() => {
        goToSlide(currentIndex - 1);
    }, [currentIndex, goToSlide]);

    useEffect(() => {
        if (filteredData.length <= 1 || !isVisible || !perf.allowAutoSlide) return;

        if (slideTimerRef.current) {
            clearInterval(slideTimerRef.current);
        }

        slideTimerRef.current = setInterval(() => {
            nextSlide();
        }, perf.heroProgressMs || SLIDE_INTERVAL);

        return () => {
            if (slideTimerRef.current) {
                clearInterval(slideTimerRef.current);
            }
        };
    }, [filteredData.length, isVisible, nextSlide, perf.allowAutoSlide, perf.heroProgressMs]);

    useEffect(() => {
        const allowHeroTrailer = settings.herotrailer !== false && perf.allowHeroTrailer;
        if (!populardata?.trailer?.id || !allowHeroTrailer || !isVisible) {
            return;
        }

        const initPlayer = () => {
            if (!window.YT || !window.YT.Player) return;

            const container = document.getElementById('youtube-player');
            if (!container) return;

            if (playerRef.current && playerInitialized.current) {
                try {
                    playerRef.current.loadVideoById(populardata.trailer.id);
                } catch (e) {
                    playerInitialized.current = false;
                }
                return;
            }

            playerRef.current = new window.YT.Player('youtube-player', {
                videoId: populardata.trailer.id,
                playerVars: {
                    autoplay: 1,
                    controls: 0,
                    showinfo: 0,
                    rel: 0,
                    modestbranding: 1,
                    iv_load_policy: 3,
                    cc_load_policy: 0,
                    mute: 1,
                    playsinline: 1,
                    enablejsapi: 1,
                    disablekb: 1,
                    fs: 0,
                    autohide: 1,
                    loop: 1,
                    playlist: populardata.trailer.id,
                    origin: typeof window !== 'undefined' ? window.location.origin : '',
                    widget_referrer: typeof window !== 'undefined' ? window.location.href : '',
                },
                events: {
                    onReady: (event) => {
                        playerInitialized.current = true;
                        event.target.playVideo();
                        if (isMuted) {
                            event.target.mute();
                        } else {
                            event.target.unMute();
                        }
                    },
                    onStateChange: (event) => {
                        if (event.data === window.YT.PlayerState.PLAYING) {
                            if (readyTimeoutRef.current) {
                                clearTimeout(readyTimeoutRef.current);
                            }
                            readyTimeoutRef.current = setTimeout(() => {
                                setIsVideoReady(true);
                            }, 800);
                        }
                        if (event.data === window.YT.PlayerState.BUFFERING) {
                            setIsVideoReady(false);
                        }
                        // If video ends, loop it
                        if (event.data === window.YT.PlayerState.ENDED) {
                            event.target.playVideo();
                        }
                    },
                    onError: (event) => {
                        console.error("YouTube Player Error:", event.data);
                        setIsVideoReady(false);
                    }
                }
            });
        };

        if (window.YT && window.YT.Player) {
            initPlayer();
        } else {
            window.onYouTubeIframeAPIReady = initPlayer;
        }
        return () => {
            if (readyTimeoutRef.current) {
                clearTimeout(readyTimeoutRef.current);
                readyTimeoutRef.current = null;
            }
        };
    }, [populardata?.trailer?.id, settings.herotrailer, perf.allowHeroTrailer, isVisible, isMuted]);

    useEffect(() => {
        const id = String(populardata?.id || '');
        if (!id || heroLogoCandidates.length === 0) {
            setHeroLogo('');
            return undefined;
        }

        const cached = readHeroLogoCache(id);
        if (cached !== undefined) {
            setHeroLogo(cached);
            return undefined;
        }

        const controller = new AbortController();

        async function fetchHeroLogo() {
            try {
                const query = new URLSearchParams();
                query.set('title', heroLogoCandidates[0]);
                query.set('format', String(populardata?.format || ''));
                if (populardata?.startDate?.year) {
                    query.set('year', String(populardata.startDate.year));
                }
                for (const title of heroLogoCandidates.slice(1, 6)) {
                    query.append('alt', title);
                }

                const response = await fetch(`/api/anime/logo?${query.toString()}`, {
                    signal: controller.signal,
                    cache: 'force-cache',
                }).catch(() => null);
                
                if (!response || !response.ok) {
                    throw new Error(`HTTP ${response?.status || 'failed'}`);
                }
                const result = await response.json();
                const nextLogo = result?.logo || '';
                writeHeroLogoCache(id, nextLogo);
                setHeroLogo(nextLogo);
            } catch (error) {
                if (error?.name !== 'AbortError') {
                    writeHeroLogoCache(id, '');
                    setHeroLogo('');
                }
            }
        }

        fetchHeroLogo();
        return () => controller.abort();
    }, [heroLogoCandidates, populardata?.format, populardata?.id, populardata?.startDate?.year]);

    useEffect(() => {
        if (playerRef.current && typeof playerRef.current.mute === 'function') {
            try {
                if (isMuted) {
                    playerRef.current.mute();
                } else {
                    playerRef.current.unMute();
                }
            } catch (e) { }
        }
    }, [isMuted]);

    const toggleMute = () => {
        setIsMuted(!isMuted);
    };

    useEffect(() => {
        const observer = new IntersectionObserver(
            ([entry]) => {
                setIsVisible(entry.isIntersecting);
            },
            { threshold: 0.1 }
        );

        const el = herosectionRef.current;
        if (el) {
            observer.observe(el);
        }

        return () => {
            if (el) {
                observer.unobserve(el);
            }
        };
    }, []);

    const handleTouchStart = (e) => {
        touchStartX.current = e.touches[0].clientX;
    };

    const handleTouchMove = (e) => {
        touchEndX.current = e.touches[0].clientX;
    };

    const handleTouchEnd = () => {
        const diff = touchStartX.current - touchEndX.current;
        const minSwipeDistance = 50;

        if (Math.abs(diff) > minSwipeDistance) {
            if (diff > 0) {
                nextSlide();
            } else {
                prevSlide();
            }
        }
    };

    const Month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "July", "Aug", "Sep", "Oct", "Nov", "Dec"];

    return (
        <div
            className={`${styles.herosection}`}
            ref={herosectionRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
        >
            <div className={styles.herogradient}></div>
            <span className={`${styles.heroimgcon} ${!populardata ? 'skel' : ''}`}>
                {heroVisual && (
                    <Image
                        src={heroVisual}
                        alt={displayTitle || "Banner"}
                        loading='eager'
                        priority={true}
                        width={1280}
                        height={720}
                        className={`${styles.heroimg} ${populardata?.trailer?.id && settings.herotrailer !== false && perf.allowHeroTrailer && isVideoReady ? styles.fadeOut : ''}`}
                        unoptimized
                    />
                )}

                {populardata?.trailer?.id && settings.herotrailer !== false && perf.allowHeroTrailer && (
                    <>
                        <div className={`${styles.trailerWrapper} ${isVideoReady ? styles.videoVisible : styles.videoHidden}`}>
                            <div id="youtube-player" className={styles.herovideo}></div>
                        </div>
                        <button
                            className={styles.unmutebutton}
                            onClick={toggleMute}
                            aria-label={isMuted ? "Unmute" : "Mute"}
                            style={{ opacity: isVideoReady ? 1 : 0 }}
                        >
                            {isMuted ? (
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
                            ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                            )}
                        </button>
                    </>
                )}
            </span>
            {populardata ? (
                <div className={styles.heroinfo}>
                    {heroLogo ? (
                        <div className={styles.logoWrapper}>
                            <span className="sr-only">{displayTitle}</span>
                            <Image
                                src={heroLogo}
                                alt={displayTitle}
                                className={styles.heroLogo}
                                loading="eager"
                                decoding="async"
                                unoptimized
                                width={450}
                                height={160}
                                draggable="false"
                            />
                        </div>
                    ) : null}
                    <h1 className={heroLogo ? styles.herotitleSecondary : styles.herotitle}>{displayTitle}</h1>

                    <div className={styles.herocontent}>
                        <span className='flex items-center'>
                            <svg xmlns="http://www.w3.org/2000/svg" className='w-4 h-4 mr-1' viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14.72a1 1 0 0 0 1.5.86l11-7.36a1 1 0 0 0 0-1.72l-11-7.36A1 1 0 0 0 8 5.14Z" /></svg>
                            {populardata?.format}
                        </span>
                        <span className={`${populardata?.status === 'RELEASING' || populardata?.status === 'Currently Airing' ? styles.activestatus : styles.notactive}`}>{populardata?.status}</span>
                        <span className='flex items-center'>
                            <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                            {populardata?.startDate?.month ? Month[populardata.startDate.month - 1] : ''} {populardata?.startDate?.day}, {populardata?.startDate?.year}
                        </span>
                        <span className="flex items-center">
                            <svg viewBox="0 0 32 32" className="w-4 h-4 mr-1" fill="currentColor"><path d="M4.6661 6.66699C4.29791 6.66699 3.99943 6.96547 3.99943 7.33366V24.667C3.99943 25.0352 4.29791 25.3337 4.6661 25.3337H27.3328C27.701 25.3337 27.9994 25.0352 27.9994 24.667V7.33366C27.9994 6.96547 27.701 6.66699 27.3328 6.66699H4.6661ZM8.66667 21.3333C8.29848 21.3333 8 21.0349 8 20.6667V11.3333C8 10.9651 8.29848 10.6667 8.66667 10.6667H14C14.3682 10.6667 14.6667 10.9651 14.6667 11.3333V12.6667C14.6667 13.0349 14.3682 13.3333 14 13.3333H10.8C10.7264 13.3333 10.6667 13.393 10.6667 13.4667V18.5333C10.6667 18.607 10.7264 18.6667 10.8 18.6667H14C14.3682 18.6667 14.6667 18.9651 14.6667 19.3333V20.6667C14.6667 21.0349 14.3682 21.3333 14 21.3333H8.66667ZM18 21.3333C17.6318 21.3333 17.3333 21.0349 17.3333 20.6667V11.3333C17.3333 10.9651 17.6318 10.6667 18 10.6667H23.3333C23.7015 10.6667 24 10.9651 24 11.3333V12.6667C24 13.0349 23.7015 13.3333 23.3333 13.3333H20.1333C20.0597 13.3333 20 13.393 20 13.4667V18.5333C20 18.607 20.0597 18.6667 20.1333 18.6667H23.3333C23.7015 18.6667 24 18.9651 24 19.3333V20.6667C24 21.0349 23.7015 21.3333 23.3333 21.3333H18Z"></path></svg>
                             {populardata?.episodes} Episodes</span>
                    </div>
                    <p className={styles.herodescription}>{populardata?.description?.replace(/<.*?>/g, '')}</p>
                    <div className={styles.herobuttons}>
                        <AnimeRouteLink href={`/anime/info/${populardata.id}`} anime={populardata}>
                            <button className={styles.detailsbuttonSecondary}>
                                <svg xmlns="http://www.w3.org/2000/svg" className='w-5 h-5' viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
                            </button>
                        </AnimeRouteLink>
                        <AnimeRouteLink
                            href={buildWatchUrl({ 
                                animeId: populardata.id, 
                                episodeNumber: 1, 
                                type: hindiSet.has(String(populardata.id)) ? 'hindi' : 'dub' 
                            })}
                            anime={populardata}
                        >
                            <button
                                className={styles.watchnowbutton}
                                style={{ '--accent-color': populardata?.color || 'rgb(var(--primary-color))' }}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className='w-5 h-5 mr-1' viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14.72a1 1 0 0 0 1.5.86l11-7.36a1 1 0 0 0 0-1.72l-11-7.36A1 1 0 0 0 8 5.14Z" /></svg>
                                Play Now
                            </button>
                        </AnimeRouteLink>
                        {hindiSet.has(String(populardata.id)) && (
                            <div className={styles.hindiSpotlightBadge}>
                                Hindi Dubbed
                            </div>
                        )}
                    </div>
                    {filteredData.length > 1 && (
                        <div
                            className={styles.slideIndicators}
                            style={{ '--accent-color': populardata?.color || 'rgb(var(--primary-color))' }}
                        >
                            {filteredData.map((_, index) => {
                                const isActive = index === currentIndex;
                                return (
                                    <button
                                        key={index}
                                        className={`${styles.slideIndicator} ${isActive ? styles.activeIndicator : ''}`}
                                        onClick={() => goToSlide(index)}
                                        aria-label={`Go to slide ${index + 1}`}
                                    >
                                        {isActive && perf.allowAutoSlide && (
                                            <div
                                                key={`hero-fill-${index}-${Date.now()}`}
                                                className={styles.progressFill}
                                            />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            ) : (
                <div className={styles.heroinfo} style={{ width: '60%', bottom: '80px', left: '5%' }}>
                    <div className="h-10 w-[45%] rounded-md skel mb-4" />
                    <div className="flex gap-4 mb-6">
                        <div className="h-5 w-20 rounded skel" />
                        <div className="h-5 w-24 rounded skel" />
                        <div className="h-5 w-28 rounded skel" />
                    </div>
                    <div className="space-y-2 mb-8 w-full max-w-[650px]">
                        <div className="h-4 w-full rounded skel" />
                        <div className="h-4 w-[90%] rounded skel" />
                        <div className="h-4 w-[60%] rounded skel" />
                    </div>
                    <div className="flex gap-4">
                        <div className="h-11 w-32 rounded-md skel" />
                        <div className="h-11 w-11 rounded-full skel" />
                    </div>
                </div>
            )}
        </div>
    );
}

export default Herosection;
