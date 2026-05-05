"use client"

import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { useSettings } from '@/lib/store';
import { useStore } from 'zustand';
import { fetchDirectHomeSections, isFallbackAniListCollection } from '@/lib/browserAnilist';

const HomeDataContext = createContext(null);

function hasMeaningfulHomeData(payload) {
    if (!payload || typeof payload !== 'object') return false;
    const candidates = [
        payload.heroSorted,
        payload.popularSorted,
        payload.upcomingSorted,
        payload.top100Sorted,
        payload.latestEpisodes,
    ];
    return candidates.some((list) => Array.isArray(list) && list.length > 0);
}

function shouldRefreshFromBrowserAniList(payload) {
    if (!payload || typeof payload !== 'object') return true;

    const hero = Array.isArray(payload.heroSorted) ? payload.heroSorted : [];
    const movies = Array.isArray(payload.moviesdata) ? payload.moviesdata : [];

    return (
        hero.length === 0 ||
        movies.length === 0 ||
        isFallbackAniListCollection(hero) ||
        isFallbackAniListCollection(movies)
    );
}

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
    const lastRefreshKeyRef = useRef(null);
    const needsBrowserRefresh = useMemo(
        () => shouldRefreshFromBrowserAniList(initialData),
        [initialData],
    );

    // 1. On Mount: Update state from initialData
    useEffect(() => {
        if (initialData) {
            setData((current) => (current === initialData ? current : initialData));
        }
    }, [initialData]);

    // 2. Client-side refresh if data is missing or fallback
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        if (!needsBrowserRefresh) {
            lastRefreshKeyRef.current = null;
            return undefined;
        }

        if (lastRefreshKeyRef.current === cacheVariant) {
            return undefined;
        }
        lastRefreshKeyRef.current = cacheVariant;

        let cancelled = false;

        const refreshFromBrowser = async () => {
            const directData = await fetchDirectHomeSections({ hideAdultContent });
            if (!directData || cancelled) {
                if (!cancelled) {
                    lastRefreshKeyRef.current = null;
                }
                return;
            }

            setData((current) => {
                const base = current || initialData || {};
                const merged = {
                    ...base,
                    ...directData,
                };
                return hasMeaningfulHomeData(merged) ? merged : base;
            });
        };

        refreshFromBrowser();

        return () => {
            cancelled = true;
        };
    }, [cacheVariant, hideAdultContent, initialData, needsBrowserRefresh]);

    const contextValue = useMemo(
        () => data || initialData,
        [data, initialData],
    );

    // Provide data to children
    return (
        <HomeDataContext.Provider value={contextValue}>
            {children}
        </HomeDataContext.Provider>
    );
}
