"use client";
import Image from 'next/image';
import HindiBadge from '@/components/HindiBadge';
import { useHindiLookup } from '@/components/providers/HindiAvailabilityProvider';
import { lookupHasHindi } from '@/lib/hindiAvailability';
import { getAniflixDataClient } from '@/utils/aniflixFetcher';
import React, { useEffect, useState } from 'react';
import { Pagination } from "@nextui-org/react";
import styles from '../../styles/Catalog.module.css'
import UseDebounce from '@/utils/UseDebounce';
import { useSettings, useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useThemeStore } from '@/utils/themeStore';
import { createBrandedMediaPlaceholder } from '@/lib/themeBrand';
import { fetchDirectSearchPage, isFallbackAniListCollection } from '@/lib/browserAnilist';
import AnimeRouteLink from '@/components/AnimeRouteLink';
import { executeSearch, normalizeAniflixResults, resolveMalIdToAnilistId } from '@/lib/searchService';
import { useRouter } from 'next/navigation';

function resolvePosterSrc(item, fallbackPoster) {
    if (typeof item?.poster === 'string' && item.poster.trim()) return item.poster.trim();
    
    const candidates = [
        item?.coverImage?.extraLarge,
        item?.coverImage?.large,
        item?.image,
        item?.picture
    ];

    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim()) {
            return candidate.trim();
        }
    }

    return fallbackPoster;
}

function filterContentList(list, hideAdult) {
    if (!hideAdult) return list;
    return list.filter(item => item.isAdult !== true);
}

function Searchcard({ searchvalue, selectedYear, seasonvalue, formatvalue, genrevalue, sortbyvalue, airingvalue, dubvalue }) {
    const router = useRouter();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
    const currentTheme = useThemeStore((state) => state.theme);
    const [currentPage, setCurrentPage] = useState(1);
    const [searchdata, setsearchdata] = useState(null);
    const [lastpage, setlastpage] = useState(1);
    const [loading, setLoading] = useState(true);
    const debouncedSearch = UseDebounce(searchvalue, 500)
    const requestSeqRef = React.useRef(0);
    const { lookup: hindiLookup } = useHindiLookup();
    const fallbackPoster = React.useMemo(
        () => createBrandedMediaPlaceholder({ theme: currentTheme, variant: 'poster', subtitle: 'DISCOVER . TRACK . WATCH' }),
        [currentTheme]
    );

    useEffect(() => {
        setCurrentPage(1);
    }, [debouncedSearch, selectedYear, seasonvalue, formatvalue, genrevalue, sortbyvalue, airingvalue, dubvalue]);

    useEffect(() => {
        const requestId = ++requestSeqRef.current;
        const isCurrentRequest = () => requestSeqRef.current === requestId;

        const fetchsearch = async () => {
            setLoading(true);
            setsearchdata(null);
            try {
                // If pure Hindi browsing (no search query)
                if (dubvalue === 'hindi' && !debouncedSearch) {
                    const allData = await getAniflixDataClient();
                    const filteredData = allData.filter(item => 
                        (selectedYear ? item.status?.includes(selectedYear) : true)
                    );
                    
                    const mappedData = filteredData.map(item => ({
                        anilistId: item.anilist_id || null,
                        aniflixAid: item.aid,
                        title: item.name,
                        poster: item.poster?.[0] || null,
                        type: item.type,
                        status: item.status,
                        episodes: item.total_episodes,
                        hindi: true
                    }));

                    if (isCurrentRequest()) {
                        setsearchdata(mappedData);
                        setlastpage(1);
                        setLoading(false);
                    }
                    return;
                }

                // If we have a search query, use the combined search service
                if (debouncedSearch) {
                    const [primaryResults, aniflixResponse] = await Promise.all([
                        executeSearch(debouncedSearch),
                        fetch(`/api/aniflix/search?q=${encodeURIComponent(debouncedSearch)}`).then(r => r.ok ? r.json() : { results: [] })
                    ]);
                    if (!isCurrentRequest()) return;

                    const normalizedPrimary = primaryResults.map(item => {
                        const match = findHindiMatch(hindiLookup, {
                            id: item.anilistId,
                            malId: item.malId,
                            title: {
                                romaji: item.jname || item.title,
                                english: item.title,
                            }
                        });
                        return {
                            ...item,
                            hindi: Boolean(match),
                            aniflixAid: match?.aid ? Number(match.aid) : null
                        };
                    });
                    const normalizedAniflix = normalizeAniflixResults(aniflixResponse?.results || []);

                    // Deduplicate and Merge
                    const seenAnilistIds = new Set();
                    const seenAids = new Set();
                    const merged = [];

                    normalizedPrimary.forEach(item => {
                        if (item.anilistId) seenAnilistIds.add(String(item.anilistId));
                        if (item.aniflixAid) seenAids.add(String(item.aniflixAid));
                        merged.push(item);
                    });

                    normalizedAniflix.forEach(item => {
                        const isDuplicate = (item.anilistId && seenAnilistIds.has(String(item.anilistId))) || 
                                           (item.aniflixAid && seenAids.has(String(item.aniflixAid)));
                        if (!isDuplicate) merged.push(item);
                    });

                    const filtered = filterContentList(merged, hideAdultContent);

                    // Apply local catalog filters if any
                    const fullyFiltered = filtered.filter(item => {
                        if (selectedYear && item.year !== Number(selectedYear)) return false;
                        if (seasonvalue && item.season !== String(seasonvalue).toUpperCase()) return false;
                        if (formatvalue && item.type !== String(formatvalue).toUpperCase()) return false;
                        return true;
                    });

                    if (isCurrentRequest()) {
                        setsearchdata(fullyFiltered);
                        setlastpage(1); 
                        setLoading(false);
                    }
                } else {
                    // Standard catalog browsing (no search query)
                    const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
                    const params = new URLSearchParams();
                    if (selectedYear) params.set('year', String(selectedYear));
                    if (seasonvalue) params.set('season', String(seasonvalue));
                    if (formatvalue) params.set('format', String(formatvalue));
                    if (sortbyvalue) params.set('sort', String(sortbyvalue));
                    if (currentPage) params.set('page', String(currentPage));
                    if (Array.isArray(genrevalue) && genrevalue.length > 0) {
                        params.set('genres', JSON.stringify(genrevalue));
                    }

                    const apiUrl = workerUrl
                        ? `${workerUrl}/api/anime/search?${params.toString()}`
                        : `/api/anime/search?${params.toString()}`;
                    const response = await fetch(apiUrl).then((res) => (res.ok ? res.json() : null));
                    
                    if (!isCurrentRequest()) return;

                    let media = response?.media || [];
                    let pageInfo = response?.pageInfo || { lastPage: 1 };

                    const mapped = media.map(item => ({
                        anilistId: String(item.id),
                        title: item.title?.[animetitle] || item.title?.romaji,
                        poster: item.coverImage?.extraLarge || item.coverImage?.large || item.image,
                        type: item.format || item.type,
                        status: item.status,
                        episodes: item.episodes || item.nextAiringEpisode?.episode - 1 || '?',
                        year: item.startDate?.year,
                        hindi: lookupHasHindi(hindiLookup, item)
                    }));

                    if (isCurrentRequest()) {
                        setsearchdata(mapped);
                        setlastpage(pageInfo?.lastPage || 1);
                        setLoading(false);
                    }
                }
            } catch (error) {
                console.error('Error fetching search results:', error);
                if (isCurrentRequest()) {
                    setsearchdata([]);
                    setlastpage(1);
                    setLoading(false);
                }
            }
        };
        fetchsearch();
        // Use a local var for cleanup if really needed, or just don't mutate the ref
        // The warning says copy to variable
        const currentSeq = requestSeqRef.current;
        return () => {
            requestSeqRef.current = currentSeq + 1;
        };
    }, [debouncedSearch, selectedYear, seasonvalue, formatvalue, genrevalue, sortbyvalue, currentPage, airingvalue, dubvalue, hideAdultContent, hindiLookup, animetitle]);

    return (
        <div className={styles.searchcard}>
            {!loading && searchdata && searchdata.length === 0 && (
                <div className="text-center w-[100%] h-[100%] text-semibold text-2xl">
                    <p>Oops!</p>
                    No results for <span className='text-3xl text-[#864abb]'>"{searchvalue}"</span>
                </div>
            )}
            <div className={styles.cardtop}>
                {loading && (
                    Array.from({ length: 20 }, (_, index) => (
                        <div key={index} className={`${styles.carditem} ${styles.loading}`}>
                            <div
                                className={`${styles.cardimgcontainer} ${styles.pulse}`}
                                style={{ animationDelay: `${(index + 2) * 0.1}s` }}
                            ></div>
                        </div>
                    ))
                )}
                {!loading && (
                    searchdata?.map((item, index) => {
                        const routeId = item.id || item.anilistId || (item.aniflixAid ? `a${item.aniflixAid}` : null);
                        if (!routeId) return null;

                        const href = item.anilistId ? `/anime/info/${item.anilistId}` : `/a/${item.aniflixAid}`;
                        const imageSrc = resolvePosterSrc(item, fallbackPoster);
                        const isHindi = item.hindi;
                        const titleText = item.title;
                        const itemKey = `${routeId}-${index}`;

                        const handleResultClick = async (e) => {
                            if (!item.anilistId && item.source === 'jikan' && item.malId) {
                                e.preventDefault();
                                const resolvedId = await resolveMalIdToAnilistId(item.malId);
                                if (resolvedId) {
                                    router.push(`/anime/info/${resolvedId}`);
                                } else {
                                    console.error("Could not resolve Jikan MAL ID to AniList ID");
                                }
                            }
                        };

                        return (
                        <AnimeRouteLink href={href || "#"} anime={item} key={itemKey} onClick={handleResultClick}>
                            <div className={styles.carditem}>
                                <div className={styles.cardimgcontainer}>
                                    {isHindi && <HindiBadge variant="glass" className="bottom-4 right-2 tracking-wide" />}
                                    <Image
                                        src={imageSrc}
                                        alt={titleText}
                                        width={155}
                                        height={230}
                                        unoptimized // API posters might be external
                                        referrerPolicy="no-referrer"
                                        className={styles.cardimage}
                                    />
                                </div>
                                <div className="hidden xl:flex h-[85%] w-[100%] rounded absolute hover:bg-gradient-to-t from-black/90 to-transparent z-7 opacity-0 hover:opacity-100 transition-all duration-300 ease  justify-center">
                                    <div className="bottom-4 absolute text-xs font-light flex flex-wrap items-center justify-center gap-[.3rem] z-10">
                                        <span className="uppercase">{item.type || "?"}</span> <span className='text-[10px]'>&#8226;</span>
                                        <span className={item.status === 'RELEASING' ? 'text-green-400 font-normal' : item.status === 'NOT_YET_RELEASED' ? 'text-red-600 font-normal' : 'text-white font-normal'}>
                                            {item.status}
                                        </span>
                                        <span className='text-[10px]'>&#8226;</span>
                                        <span>Ep {item.episodes || '?'}</span>
                                    </div>
                                </div>
                                <span className={`${styles.cardtitle} anime-title`}> <span className={`aspect-square w-2 h-2 inline-block mr-1 rounded-full ${item.status === "NOT_YET_RELEASED" ? 'bg-red-500' : item.status === 'RELEASING' ? 'bg-green-500' : 'hidden'} xl:hidden`}></span>{titleText}</span>
                            </div>
                        </AnimeRouteLink>
                    )})
                )}
            </div>
            {lastpage > 1 && (
                <div className={styles.cardbottom}>
                    <Pagination
                        total={lastpage}
                        color="secondary"
                        page={currentPage}
                        onChange={setCurrentPage}
                    />
                </div>
            )}
        </div>
    );
}

export default Searchcard;
