"use client"

import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { cacheHomePageData, getHomePageDataCache } from '@/lib/cacheManager';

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
    const [isHydrated, setIsHydrated] = useState(false);

    // 1. On Mount: Try to load from IndexedDB if initialData is somehow stale or missing
    useEffect(() => {
        async function loadFromCache() {
            if (typeof window === 'undefined') return;

            const cached = await getHomePageDataCache();
            if (cached && !isHydrated) {
                console.log('[HomePersistence] Loading from cache');
                setData(cached);
            }
            setIsHydrated(true);
        }

        // If initialData is null/empty, definitely check cache
        if (!initialData || Object.keys(initialData).length === 0) {
            loadFromCache();
        } else {
            setIsHydrated(true);
        }
    }, [initialData, isHydrated]);

    // 2. Sync server data to cache on change
    useEffect(() => {
        if (initialData && Object.keys(initialData).length > 0) {
            console.log('[HomePersistence] Syncing server data to cache');
            setData(initialData);
            cacheHomePageData(initialData);
        }
    }, [initialData]);

    // Provide data to children
    return (
        <HomeDataContext.Provider value={data || initialData}>
            {children}
        </HomeDataContext.Provider>
    );
}
