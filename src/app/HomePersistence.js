"use client"

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useSettings } from '@/lib/store';
import { useStore } from 'zustand';
import { fetchDirectHomeSections, isFallbackAniListCollection } from '@/lib/browserAnilist';

const HomeDataContext = createContext(null);

export function useHomeData() {
    return useContext(HomeDataContext);
}

/**
 * Persists Home Page data on the client to ensure instant loads.
 * Implements Stale-While-Revalidate: uses cache immediately, 
 * updates when new data arrives from server.
 */
export default function HomePersistence({ initialData, children }) {
    const [data, setData] = useState(initialData);
    const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
    const cacheVariant = hideAdultContent ? 'safe' : 'all';

    const hasMeaningfulHomeData = (payload) => {
        if (!payload || typeof payload !== 'object') return false;
        const candidates = [
            payload.heroSorted,
            payload.popularSorted,
            payload.upcomingSorted,
            payload.top100Sorted,
            payload.latestEpisodes,
        ];
        return candidates.some((list) => Array.isArray(list) && list.length > 0);
    };

    const shouldRefreshFromBrowserAniList = (payload) => {
        if (!payload || typeof payload !== 'object') return true;

        const hero = Array.isArray(payload.heroSorted) ? payload.heroSorted : [];
        const movies = Array.isArray(payload.moviesdata) ? payload.moviesdata : [];

        return (
            hero.length === 0 ||
            movies.length === 0 ||
            isFallbackAniListCollection(hero) ||
            isFallbackAniListCollection(movies)
        );
    };

    // 1. On Mount: Update state from initialData
    useEffect(() => {
        if (initialData) {
            setData(initialData);
        }
    }, [initialData]);

    // 2. Client-side refresh if data is missing or fallback
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        if (!shouldRefreshFromBrowserAniList(initialData)) return undefined;

        let cancelled = false;

        const refreshFromBrowser = async () => {
            const directData = await fetchDirectHomeSections({ hideAdultContent });
            if (!directData || cancelled) return;

            setData((current) => {
                const merged = {
                    ...(current || initialData || {}),
                    ...directData,
                };
                return merged;
            });
        };

        refreshFromBrowser();

        return () => {
            cancelled = true;
        };
    }, [initialData, hideAdultContent]);

    // Provide data to children
    return (
        <HomeDataContext.Provider value={data || initialData}>
            {children}
        </HomeDataContext.Provider>
    );
}
