/**
 * Enhanced PlayerComponent with Caching & Client-Side Navigation
 * 
 * Wraps the original PlayerComponent to:
 * - Cache episode data (IndexedDB + localStorage)
 * - Cache embed URLs for fast switching
 * - Cache player state (progress, timestamps)
 * - Support partial rendering on episode change
 * - Prefetch adjacent episodes
 */

"use client"

import React, { useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  getEpisodeDataCache,
  cacheEpisodeData,
  getEmbedUrlCache,
  cacheEmbedUrl,
  getPlayerStateCache,
  cachePlayerState,
  getCacheStats,
} from '@/lib/cacheManager';
import {
  getEpisodeWithCache,
  prefetchAdjacentEpisodes,
} from '@/lib/partialRender';
import { getRouter, useClientRouter } from '@/lib/clientRouter';
import { buildWatchUrl, normalizeWatchType, parseWatchRoute } from '@/utils/watchUrl';
import PlayerComponent from './PlayerComponent';

/**
 * Caching wrapper for PlayerComponent
 */
export function PlayerComponentWithCache({
  id,
  epId: propEpId,
  provider: propProvider,
  epNum: propEpNum,
  subdub: propSubdub,
  data,
  episodeData: initialEpisodeData,
  session,
  savedep,
}) {
  const searchParams = useSearchParams();
  const clientRouter = getRouter();
  const episodeDataRef = useRef(initialEpisodeData || null);
  const [cacheStats, setCacheStats] = React.useState(null);
  const [isPrefetching, setIsPrefetching] = React.useState(false);

  /**
   * Initialize episode cache on mount
   */
  useEffect(() => {
    (async () => {
      try {
        // Cache initial episode data
        if (initialEpisodeData && initialEpisodeData.length > 0) {
          console.log('[PlayerCache] Caching episode data:', initialEpisodeData.length);
          await cacheEpisodeData(id, initialEpisodeData);
          episodeDataRef.current = initialEpisodeData;
        }

        // Log cache stats
        const stats = await getCacheStats();
        setCacheStats(stats);
        console.log('[PlayerCache] Cache stats:', stats);
      } catch (err) {
        console.warn('[PlayerCache] Error initializing cache:', err);
      }
    })();
  }, [id, initialEpisodeData]);

  /**
   * Prefetch adjacent episodes when episode changes
   */
  useEffect(() => {
    const currentEpNum = parseInt(propEpNum) || 1;
    const titles = [
      data?.title?.english,
      data?.title?.romaji,
      data?.title?.native,
    ].filter(Boolean);

    (async () => {
      try {
        setIsPrefetching(true);

        // Prefetch surrounding episodes for instant switching
        await prefetchAdjacentEpisodes(id, currentEpNum, 3);

        // Also try to fetch embed URLs for next/prev episodes
        if (titles.length > 0 || (typeof id === 'string' && id.startsWith('a'))) {
          const nextEp = currentEpNum + 1;
          const prevEp = Math.max(1, currentEpNum - 1);

          console.log('[PlayerCache] Prefetching embeds for episodes:', [prevEp, nextEp]);

          const fetchEmbed = (ep) => {
            const params = new URLSearchParams();
            if (typeof id === 'string' && id.startsWith('a')) {
              params.set('aid', id.slice(1));
            } else {
              titles.forEach(t => params.append('titles[]', t));
              if (!isNaN(Number(id))) {
                params.set('anilistId', String(id));
              }
            }
            params.set('ep', String(ep));
            return fetch(`/api/aniflix/prefetch?${params.toString()}`).catch(() => { });
          };

          // Fire and forget
          fetchEmbed(nextEp);
          if (prevEp !== currentEpNum) {
            fetchEmbed(prevEp);
          }
        }
      } catch (err) {
        console.warn('[PlayerCache] Prefetch error:', err);
      } finally {
        setIsPrefetching(false);
      }
    })();
  }, [id, propEpNum, data]);

  /**
   * Save player state (progress, timestamp) to cache
   */
  const savePlayerState = useCallback(async (state) => {
    try {
      const currentEp = parseInt(propEpNum) || 1;
      await cachePlayerState(id, currentEp, {
        ...state,
        lastUpdated: Date.now(),
      });
    } catch (err) {
      console.warn('[PlayerCache] Error saving player state:', err);
    }
  }, [id, propEpNum]);

  /**
   * Get cached player state
   */
  const getPlayerState = useCallback(async () => {
    try {
      const currentEp = parseInt(propEpNum) || 1;
      return await getPlayerStateCache(id, currentEp);
    } catch (err) {
      console.warn('[PlayerCache] Error getting player state:', err);
      return null;
    }
  }, [id, propEpNum]);

  /**
   * Sync state with client-side route changes
   */
  const { route: currentRoute } = useClientRouter();
  const [currentEpNum, setCurrentEpNum] = React.useState(propEpNum);
  const [currentProvider, setCurrentProvider] = React.useState(propProvider);
  const [currentSubdub, setCurrentSubdub] = React.useState(propSubdub);
  const [currentEpId, setCurrentEpId] = React.useState(propEpId);

  useEffect(() => {
    if (!currentRoute) return;

    // Use common parser for both client and server
    const parsed = parseWatchRoute({
      watchSegments: clientRouter.getParams('/anime/watch/[[...watchid]]', currentRoute.pathname).watchid,
      searchParams: currentRoute.search
    });

    if (parsed.animeId !== String(id)) return;

    setCurrentEpNum(parsed.episodeNumber || propEpNum);
    setCurrentProvider(parsed.provider || propProvider);
    setCurrentSubdub(parsed.type || propSubdub);
    setCurrentEpId(parsed.episodeId || propEpId);
  }, [currentRoute, id, propEpNum, propProvider, propSubdub, clientRouter]);

  /**
   * Handle episode change with partial rendering
   */
  const handleEpisodeChange = useCallback((newEpNum) => {
    if (!clientRouter) return;
    const watchType = normalizeWatchType(currentSubdub || propSubdub || 'sub');
    const providerForRoute =
      watchType === 'hindi'
        ? (currentProvider || propProvider || 'Filemoon')
        : null;

    const newUrl = buildWatchUrl({
      animeId: id,
      episodeNumber: newEpNum,
      type: watchType,
      server: providerForRoute,
      episodeId: watchType === 'hindi' ? null : (currentEpId || null),
    });

    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl === newUrl) return;
    }

    // Use shallow routing to update URL without full page reload.
    clientRouter?.navigate(newUrl, { shallow: true });
  }, [id, currentEpId, currentProvider, currentSubdub, propProvider, propSubdub, clientRouter]);

  /**
   * Load enhanced episode data with cache awareness
   */
  const [enhancedEpisodeData, setEnhancedEpisodeData] = React.useState(initialEpisodeData);

  useEffect(() => {
    (async () => {
      try {
        if (episodeDataRef.current && episodeDataRef.current.length > 0) {
          setEnhancedEpisodeData(episodeDataRef.current);
          return;
        }

        // Try to load from cache
        const cached = await getEpisodeDataCache(id);
        if (cached) {
          episodeDataRef.current = cached;
          setEnhancedEpisodeData(cached);
        } else {
          setEnhancedEpisodeData(initialEpisodeData);
        }
      } catch (err) {
        console.warn('[PlayerCache] Error getting enhanced episode data:', err);
        setEnhancedEpisodeData(initialEpisodeData);
      }
    })();
  }, [id, initialEpisodeData]);

  // Debug info
  useEffect(() => {
    console.log('[PlayerCache]', {
      animeId: id,
      epNum: currentEpNum,
      cacheStats,
      isPrefetching,
    });
  }, [id, currentEpNum, cacheStats, isPrefetching]);

  // Render original player with enhanced caching capabilities
  return (
    <PlayerComponent
      id={id}
      epId={currentEpId}
      provider={currentProvider}
      epNum={currentEpNum}
      subdub={currentSubdub}
      data={data}
      episodeData={enhancedEpisodeData}
      session={session}
      savedep={savedep}
      // Additional cache-aware props
      onEpisodeChange={handleEpisodeChange}
      onPlayerStateChange={savePlayerState}
      getPlayerState={getPlayerState}
      isPrefetching={isPrefetching}
    />
  );
}

export default PlayerComponentWithCache;
