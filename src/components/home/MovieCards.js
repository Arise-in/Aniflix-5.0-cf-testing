"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styles from '../../styles/Animecard.module.css';
import movieStyles from '../../styles/MovieCards.module.css';
import { useDraggable } from 'react-use-draggable-scroll';
import Image from 'next/image';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import SectionHeading from './SectionHeading';
import AnimeRouteLink from '@/components/AnimeRouteLink';

function MovieCards({ cardid, data, hindiIds = [] }) {
    const [items, setItems] = useState(data || []);
    const [localHindiIds, setLocalHindiIds] = useState([]);
    const hindiSet = useMemo(
        () => new Set([...(hindiIds || []).map(String), ...localHindiIds.map(String)]),
        [hindiIds, localHindiIds],
    );
    const containerRef = useRef();
    const { events } = useDraggable(containerRef);
    const [isLeftArrowActive, setIsLeftArrowActive] = useState(false);
    const [isRightArrowActive, setIsRightArrowActive] = useState(false);
    const [activeTrailerId, setActiveTrailerId] = useState(null);
    const [isMuted, setIsMuted] = useState(true);
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const widgetReferrer = typeof window !== 'undefined' ? window.location.href : '';

    const initialMovieCount = Array.isArray(data) ? data.length : 0;

    useEffect(() => {
        setItems(data || []);
    }, [data, initialMovieCount]);

    useEffect(() => {
        if (initialMovieCount > 0) return undefined;

        const controller = new AbortController();

        async function fetchMovies() {
            try {
                const response = await fetch('/api/home/section?name=movies', {
                    cache: 'force-cache',
                    signal: controller.signal,
                });
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                const json = await response.json();
                const payload = json?.data || {};
                setItems(Array.isArray(payload.movies) ? payload.movies : []);
                setLocalHindiIds(Array.isArray(payload.hindiIds) ? payload.hindiIds.map(String) : []);
            } catch (error) {
                if (error?.name !== 'AbortError') {
                    console.error('Failed to fetch movies section:', error);
                }
            }
        }

        fetchMovies();
        return () => controller.abort();
    }, [initialMovieCount]);

    function handleScroll() {
        const container = containerRef.current;
        const scrollPosition = container.scrollLeft;
        const maxScroll = container.scrollWidth - container.clientWidth;

        setIsLeftArrowActive(scrollPosition > 30);
        setIsRightArrowActive(scrollPosition < maxScroll - 30);
    }

    const smoothScroll = (amount) => {
        const container = containerRef.current;
        const cont = document.getElementById(cardid);

        if (cont && container) {
            cont.classList.add('scroll-smooth');
            container.scrollLeft += amount;

            setTimeout(() => {
                cont.classList.remove('scroll-smooth');
            }, 300);
        }
    };

    function scrollLeft() {
        smoothScroll(-500);
    }

    function scrollRight() {
        smoothScroll(500);
    }

    function containsEngChar(text) {
        if (!text) return false;
        const englishRegex = /[a-zA-Z!@#$%^&*()_+{}\[\]:;<>,.?~\\/-] /;
        return englishRegex.test(text);
    }

    return (
        <div className={styles.animecard}>
            <SectionHeading title={cardid} />
            <div className={styles.animeitems}>
                <span className={`${styles.leftarrow} ${isLeftArrowActive ? styles.active : styles.notactive}`}>
                    <svg onClick={scrollLeft} xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mb-4"><path d="m15 18-6-6 6-6"></path></svg>
                </span>
                <span className={`${styles.rightarrow} ${isRightArrowActive ? styles.active : styles.notactive}`}>
                    <svg onClick={scrollRight} xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mb-4"><path d="m9 18 6-6-6-6"></path></svg>
                </span>
                <div className={movieStyles.movieCardContainer} id={cardid} {...events} ref={containerRef} onScroll={handleScroll}>
                    {items && items?.map((item, index) => {
                        const title = containsEngChar(item.title?.[animetitle]) ? item.title?.[animetitle] : item.title?.romaji;
                        const trailerId = item.trailer?.site === 'youtube' ? item.trailer.id : null;
                        const shouldPrioritize = index < 2;
                        
                        return (
                            <AnimeRouteLink href={`/anime/info/${item.id}`} anime={item} key={item.id}>
                                <div 
                                    className={movieStyles.movieCard}
                                    onMouseEnter={() => setActiveTrailerId(null)}
                                    onMouseLeave={() => setActiveTrailerId(null)}
                                >
                                        <div className={movieStyles.movieImgContainer}>
                                            {hindiSet.has(String(item.id)) && (
                                                <div className={`${styles.hindiBadge} ${movieStyles.movieHindiBadge}`}>
                                                    Hindi
                                                </div>
                                            )}
                                            <div className={movieStyles.movieBadge}>
                                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect><line x1="7" y1="2" x2="7" y2="22"></line><line x1="17" y1="2" x2="17" y2="22"></line><line x1="2" y1="12" x2="22" y2="12"></line><line x1="2" y1="7" x2="7" y2="7"></line><line x1="2" y1="17" x2="7" y2="17"></line><line x1="17" y1="17" x2="22" y2="17"></line><line x1="17" y1="7" x2="22" y2="7"></line></svg>
                                            Movie
                                        </div>
                                        <div className={movieStyles.movieOverlay}>
                                            <span className={movieStyles.movieTitle}>{title}</span>
                                            <div className={movieStyles.movieMeta}>
                                                <span>{item.seasonYear || 'N/A'}</span>
                                                <span className={movieStyles.dot}>•</span>
                                                <span>{item.duration ? `${item.duration} min` : 'N/A'}</span>
                                                <span className={movieStyles.dot}>•</span>
                                                <span className={movieStyles.score}>{item.averageScore ? `${item.averageScore}%` : 'N/A'}</span>
                                            </div>
                                        </div>

                                        {activeTrailerId === item.id && trailerId ? (
                                            <div className="absolute inset-0 z-10 overflow-hidden">
                                                <iframe
                                                    src={`https://www.youtube.com/embed/${trailerId}?autoplay=1&mute=${isMuted ? 1 : 0}&controls=0&playsinline=1&fs=0&iv_load_policy=3&cc_load_policy=0&disablekb=1&modestbranding=1&rel=0&loop=1&playlist=${trailerId}&origin=${origin}&widget_referrer=${widgetReferrer}`}
                                                    title="Trailer"
                                                    frameBorder="0"
                                                    allow="autoplay; encrypted-media; picture-in-picture"
                                                    className={movieStyles.trailerFrame}
                                                />
                                                <div className="absolute top-0 left-0 w-full h-[25%] bg-gradient-to-b from-black/80 to-transparent pointer-events-none z-20" />
                                                <div className="absolute bottom-0 left-0 w-full h-[25%] bg-gradient-to-t from-black/80 to-transparent pointer-events-none z-20" />
                                                <button 
                                                    className="absolute bottom-2 right-2 z-30 p-1.5 bg-black/50 backdrop-blur-md rounded-full text-white"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setIsMuted(!isMuted);
                                                    }}
                                                >
                                                    {isMuted ? (
                                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
                                                    ) : (
                                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                                                    )}
                                                </button>
                                            </div>
                                        ) : (
                                            <Image
                                                src={item?.bannerImage || item?.coverImage?.extraLarge || item?.coverImage?.large}
                                                alt={title || 'Movie'}
                                                width={350}
                                                height={149}
                                                sizes="(max-width: 640px) 280px, (max-width: 1024px) 320px, 350px"
                                                loading={shouldPrioritize ? 'eager' : 'lazy'}
                                                fetchPriority={shouldPrioritize ? 'high' : 'auto'}
                                                className={`${movieStyles.movieImage} opacity-0 transition-all duration-500`}
                                                onLoad={(e) => e.target.classList.remove('opacity-0')}
                                            />
                                        )}
                                    </div>
                                </div>
                            </AnimeRouteLink>
                        );
                    })}
                    {!items?.length && (
                        Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) {
                                displayClass = "hidden lg:block";
                            } else if (index >= 3) {
                                displayClass = "hidden md:block";
                            }
                            return (
                                <div key={index} className={`${movieStyles.movieCard} ${displayClass}`}>
                                    <div className={`${movieStyles.movieImgContainer} skel`}></div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}

export default MovieCards;
