"use client"

/**
 * Client Initializer for Aniflix Fast
 * 
 * Initializes all client-side systems:
 * - Client-side router
 * - Caching system
 * - Cache cleanup intervals
 * - Performance monitoring
 */

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { getRouter } from '@/lib/clientRouter';
import { cleanupExpiredCache, getCacheStats } from '@/lib/cacheManager';
import { detectPerformanceProfile, applyPerformanceProfile } from '@/lib/performance';
import { usePerf, useSettings } from '@/lib/store';
import { syncHideAdultContentCookie } from '@/lib/contentFilter';

export default function ClientInitializer({ children }) {
  const nextRouter = useRouter();
  const pathname = usePathname();
  const setPerf = usePerf((state) => state.setPerf);
  const hideAdultContent = useSettings((state) => state.settings?.hideAdultContent ?? false);
  const playerUI = useSettings((state) => state.settings?.playerUI);
  const playerUIPinned = useSettings((state) => state.settings?.playerUIPinned ?? false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    console.log('[AniflixClientInit] Initializing client-side systems...');

    const updatePerfProfile = () => {
      const perf = detectPerformanceProfile();
      setPerf(perf);
      applyPerformanceProfile(perf);
    };

    updatePerfProfile();

    // Initialize client router and inject Next.js router
    try {
      const router = getRouter();
      router.setNextRouter(nextRouter);
      console.log('[AniflixClientInit] ✓ Client router initialized with Next.js support');

      // Log navigation events in development
      if (process.env.NODE_ENV === 'development') {
        router.on('route-change', (data) => {
          console.log('[Router] Navigation:', data.route.pathname);
        });
      }
    } catch (err) {
      console.error('[AniflixClientInit] Router init failed:', err);
    }

    // Setup cache cleanup (every 30 minutes)
    const cleanupInterval = setInterval(async () => {
      try {
        const deleted = await cleanupExpiredCache();
        if (deleted > 0) {
          console.log(`[AniflixClientInit] Cache cleanup: removed ${deleted} expired items`);
        }
      } catch (err) {
        console.warn('[AniflixClientInit] Cache cleanup failed:', err);
      }
    }, 30 * 60 * 1000); // 30 minutes

    // Log cache stats on load (development only)
    if (process.env.NODE_ENV === 'development') {
      getCacheStats().then(stats => {
        console.log('[AniflixClientInit] Cache stats:', {
          entries: stats.totalEntries,
          sizeKB: (stats.totalSize / 1024).toFixed(2),
        });
      });
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handlePerfChange = () => updatePerfProfile();
    motionQuery.addEventListener?.('change', handlePerfChange);
    if (navigator.connection?.addEventListener) {
      navigator.connection.addEventListener('change', handlePerfChange);
    }
    window.addEventListener('resize', handlePerfChange);

    // Cleanup on unmount
    return () => {
      clearInterval(cleanupInterval);
      motionQuery.removeEventListener?.('change', handlePerfChange);
      if (navigator.connection?.removeEventListener) {
        navigator.connection.removeEventListener('change', handlePerfChange);
      }
      window.removeEventListener('resize', handlePerfChange);
    };
  }, [nextRouter, setPerf]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    syncHideAdultContentCookie(hideAdultContent);
  }, [hideAdultContent]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (playerUIPinned) return;
    if (!playerUI || playerUI === 'jwplayer-s1') {
      useSettings.setState({
        settings: {
          ...useSettings.getState().settings,
          playerUI: 'vidstack',
          playerUIPinned: false,
        },
      });
    }
  }, [playerUI, playerUIPinned]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      console.log(`anilist-installed-${pathname || 'home'}`);
    } catch (error) {
      console.error(`anilist-installed-error: ${error.message}`);
    }
  }, [pathname]);

  return children;
}
