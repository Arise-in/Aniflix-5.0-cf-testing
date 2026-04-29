"use client"

import React, { createContext, useContext, useState, useEffect } from 'react';
import { cacheHomePageData, getHomePageDataCache } from '@/lib/cacheManager';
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

    // 1. On Mount: Try to load from IndexedDB if initialData is stale or missing
    useEffect(() => {
        let cancelled = false;

        async function loadFromCache() {
            if (typeof window === 'undefined') return;

            const cached = await getHomePageDataCache(cacheVariant);
            if (cached && !cancelled) {
                console.log('[HomePersistence] Loading from cache');
                setData(cached);
            }
            // Hydration complete (cache attempt finished)
        }

        // If initialData is missing or clearly empty, use cache
        if (!hasMeaningfulHomeData(initialData)) {
            loadFromCache();
        }
        return () => {
            cancelled = true;
        };
    }, [initialData, cacheVariant]);

    // 2. Sync server data to cache on change
    useEffect(() => {
        if (hasMeaningfulHomeData(initialData)) {
            console.log('[HomePersistence] Syncing server data to cache');
            setData(initialData);
            cacheHomePageData(initialData, cacheVariant);
        }
    }, [initialData, cacheVariant]);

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
                cacheHomePageData(merged, cacheVariant).catch(() => {});
                return merged;
            });
        };

        refreshFromBrowser();

        return () => {
            cancelled = true;
        };
    }, [initialData, cacheVariant, hideAdultContent]);

    // Provide data to children
    return (
        <HomeDataContext.Provider value={data || initialData}>
            {children}
        </HomeDataContext.Provider>
    );
}
