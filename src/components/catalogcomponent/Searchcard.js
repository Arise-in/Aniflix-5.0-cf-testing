"use client";
import Image from 'next/image';
import HindiBadge from '@/components/HindiBadge';
import { useHindiIdSet } from '@/components/providers/HindiAvailabilityProvider';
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

function resolvePosterSrc(item, fallbackPoster) {
    const candidates = [
        item?.coverImage?.extraLarge,
        item?.coverImage?.large,
        item?.image,
    ];

    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim()) {
            return candidate.trim();
        }
    }

    return fallbackPoster;
}

function Searchcard({ searchvalue, selectedYear, seasonvalue, formatvalue, genrevalue, sortbyvalue, airingvalue, dubvalue }) {
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
    const currentTheme = useThemeStore((state) => state.theme);
    const [currentPage, setCurrentPage] = useState(1);
    const [searchdata, setsearchdata] = useState(null);
    const [lastpage, setlastpage] = useState();
    const [loading, setLoading] = useState(true);
    const debouncedSearch = UseDebounce(searchvalue, 500)
    const hindiSet = useHindiIdSet(searchdata || []);
    const fallbackPoster = React.useMemo(
        () => createBrandedMediaPlaceholder({ theme: currentTheme, variant: 'poster', subtitle: 'DISCOVER . TRACK . WATCH' }),
        [currentTheme]
    );

    useEffect(() => {
        const fetchsearch = async () => {
            setLoading(true);
            try {
                if (dubvalue === 'hindi') {
                    const allData = await getAniflixDataClient();
                    const filteredData = allData.filter(item => 
                        (item._nameLower.includes(debouncedSearch.toLowerCase()) || 
                         item._jnameLower.includes(debouncedSearch.toLowerCase())) &&
                        (selectedYear ? item.status?.includes(selectedYear) : true) // Simplistic filter
                    );
                    
                    const mappedData = filteredData.map(item => ({
                        id: item.anilist_id || `a${item.aid}`,
                        title: {
                            romaji: item.name,
                            english: item.name,
                        },
                        image: item.poster[0],
                        coverImage: { extraLarge: item.poster[0] },
                        format: item.type,
                        status: item.status,
                        episodes: item.total_episodes
                    }));

                    setsearchdata(mappedData);
                    setlastpage(1);
                    setLoading(false);
                } else {
                    const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
                    const params = new URLSearchParams();
                    if (debouncedSearch) params.set('q', debouncedSearch);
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
                    let media = response?.media || [];
                    let pageInfo = response?.pageInfo || { lastPage: 1 };

                    if (!response || response.fallbackUsed === true || isFallbackAniListCollection(media)) {
                        const directPage = await fetchDirectSearchPage({
                            searchvalue: debouncedSearch,
                            selectedYear,
                            seasonvalue,
                            formatvalue,
                            genrevalue,
                            sortbyvalue,
                            currentPage,
                            hideAdultContent,
                        });

                        if (directPage?.media?.length) {
                            media = directPage.media;
                            pageInfo = directPage.pageInfo || pageInfo;
                        } else if (!response) {
                            throw new Error('Failed to fetch anime search results');
                        }
                    }

                    setsearchdata(media);
                    setlastpage(pageInfo?.lastPage || 1);
                    setLoading(false);
                }
            } catch (error) {
                console.error('Error fetching search results:', error);
                setLoading(false);
            }
        };
        fetchsearch();
    }, [debouncedSearch, selectedYear, seasonvalue, formatvalue, genrevalue, sortbyvalue, currentPage, airingvalue, dubvalue, hideAdultContent]);

    return (
        <div className={styles.searchcard}>
            {!loading && searchdata && searchdata.length === 0 && (
                <div className="text-center w-[100%] h-[100%] text-semibold text-2xl">
                    <p>
                        Oops!
                    </p>
                    No results for <span className='text-3xl text-[#864abb]'>
                        "{searchvalue}"
                    </span>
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
                    searchdata?.map((item) => {
                        const imageSrc = resolvePosterSrc(item, fallbackPoster);
                        const useBlur = !imageSrc.startsWith('data:image/svg+xml');
                        const lookupId = item?.anilist_id || item?.id;
                        const isHindi =
                            dubvalue === 'hindi' ||
                            item?._aniflixOnly === true ||
                            item?._isAniflixOnly === true ||
                            hindiSet.has(String(lookupId));

                        return (
                        <AnimeRouteLink href={`/anime/info/${item.id}`} anime={item} key={item.id}>
                            <div key={item.id} className={styles.carditem}>
                                <div className={styles.cardimgcontainer}>
                                    {isHindi && <HindiBadge className="top-2 right-2 text-[9px] px-2 py-1" />}
                                    <Image
                                        src={imageSrc}
                                        alt={item.title.english ?? item.title.romaji}
                                        width={155}
                                        height={230}
                                        placeholder={useBlur ? "blur" : "empty"}
                                        blurDataURL={useBlur ? imageSrc : undefined}
                                        className={styles.cardimage}
                                    />
                                </div>
                                <div className="hidden xl:flex h-[85%] w-[100%] rounded absolute hover:bg-gradient-to-t from-black/90 to-transparent z-7 opacity-0 hover:opacity-100 transition-all duration-300 ease  justify-center">
                                    <div className="bottom-4 absolute text-xs font-light flex flex-wrap items-center justify-center gap-[.3rem] z-10">
                                        <span className="uppercase">{item.format || "?"}</span> <span className='text-[10px]'>&#8226;</span>
                                        <span className={item.status === 'RELEASING' ? 'text-green-400 font-normal' : item.status === 'NOT_YET_RELEASED' ? 'text-red-600 font-normal' : 'text-white font-normal'}>
                                            {item.status}
                                        </span>
                                        <span className='text-[10px]'>&#8226;</span>
                                        <span>Ep {item.episodes || item?.nextAiringEpisode?.episode-1 || '?'}</span>
                                    </div>
                                </div>
                                <span className={styles.cardtitle}> <span className={`aspect-square w-2 h-2 inline-block mr-1 rounded-full ${item.status === "NOT_YET_RELEASED" ? 'bg-red-500' : item.status === 'RELEASING' ? 'bg-green-500' : 'hidden'} xl:hidden`}></span>{item.title[animetitle] || item.title.romaji}</span>
                                {/* <span className={styles.cardtitle}>
                                    {item.title.english ? item.title.english : item.title.romaji}
                                </span> */}
                            </div>
                        </AnimeRouteLink>
                    )})
                )}

            </div>
            {lastpage > 2 && (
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
