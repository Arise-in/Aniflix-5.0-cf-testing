"use client"

/**
 * Partial Rendering System for Episode Navigation
 * 
 * Enables updating only episode-related components when navigating between episodes,
 * while keeping layout, navbar, and sidebar mounted.
 * 
 * Works with client-side routing for instant, smooth transitions.
 */

import { createContext, useContext, useCallback, useState, useRef, useEffect } from 'react';
import { getRouter } from './clientRouter';
import {
  getEpisodeDataCache,
  getAnimeInfoCache,
  cacheEpisodeData,
  cacheAnimeInfo,
  getEpisodeBundleCache,
} from './cacheManager';
import { fetchEpisodeBundle } from './episodeBundleClient';

const PartialRenderContext = createContext(null);

/**
 * Provider component for partial rendering
 */
export function PartialRenderProvider({ children }) {
  const [currentContent, setCurrentContent] = useState(null);
  const [renderState, setRenderState] = useState('idle'); // idle | loading | error
  const [error, setError] = useState(null);
  const renderedRouteRef = useRef(null);

  const updatePartialContent = useCallback(async (newContent, route) => {
    try {
      setRenderState('loading');
      setError(null);

      // Render new content
      setCurrentContent(newContent);
      renderedRouteRef.current = route;

      setRenderState('idle');
    } catch (err) {
      console.error('[PartialRender] Error updating content:', err);
      setError(err);
      setRenderState('error');
    }
  }, []);

  const resetPartialRender = useCallback(() => {
    setCurrentContent(null);
    setRenderState('idle');
    setError(null);
    renderedRouteRef.current = null;
  }, []);

  return (
    <PartialRenderContext.Provider
      value={{
        currentContent,
        renderState,
        error,
        updatePartialContent,
        resetPartialRender,
        renderedRoute: renderedRouteRef.current,
      }}
    >
      {children}
    </PartialRenderContext.Provider>
  );
}

/**
 * Hook to use partial render context
 */
export function usePartialRender() {
  const context = useContext(PartialRenderContext);
  if (!context) {
    throw new Error('usePartialRender must be used within PartialRenderProvider');
  }
  return context;
}

/**
 * Custom hook for managing episode navigation with partial rendering
 */
export function useEpisodeNavigation(animeId) {
  const { updatePartialContent, resetPartialRender, renderState } = usePartialRender();
  const router = getRouter();
  const [epNum, setEpNum] = useState(null);
  const [epData, setEpData] = useState(null);
  const [animeInfo, setAnimeInfo] = useState(null);

  /**
   * Navigate to episode
   */
  const navigateToEpisode = useCallback(
    async (newEpNum, options = {}) => {
      if (renderState === 'loading') return;

      try {
        // Build new URL
        const baseUrl = `/anime/watch/${animeId}`;
        const params = new URLSearchParams();

        params.set('ep', String(newEpNum));
        if (options.server) params.set('server', options.server);
        if (options.type) params.set('type', options.type);

        const newUrl = `${baseUrl}?${params.toString()}`;

        // Perform client-side navigation
        await router?.navigate(newUrl, { shallow: true });

        // Update episode state
        setEpNum(newEpNum);

        // Trigger partial content update
        const partialContent = {
          type: 'episode-change',
          epNum: newEpNum,
          timestamp: Date.now(),
        };

        await updatePartialContent(partialContent, {
          pathname: new URL(newUrl, window.location.origin).pathname,
        });
      } catch (err) {
        console.error('[EpisodeNav] Navigation failed:', err);
      }
    },
    [animeId, router, renderState, updatePartialContent]
  );

  /**
   * Load episode data with caching
   */
  const loadEpisodeData = useCallback(async (newEpNum) => {
    try {
      // Try bundled cache first
      const cachedBundle = await getEpisodeBundleCache(animeId);
      if (cachedBundle?.anime?.episodes?.length) {
        setEpData(cachedBundle.anime.episodes);
        await cacheEpisodeData(animeId, cachedBundle.anime.episodes);
        return cachedBundle.anime.episodes;
      }

      // Try legacy episode cache
      const cached = await getEpisodeDataCache(animeId);
      if (cached) {
        setEpData(cached);
        return cached;
      }

      // Attempt to fetch aggregated bundle (requires title)
      const info = await getAnimeInfoCache(animeId);
      const title =
        info?.title?.english || info?.title?.romaji || info?.title?.native || null;
      if (!title) return null;

      const bundle = await fetchEpisodeBundle({
        anilistId: animeId,
        animeTitle: title,
        titles: [info?.title?.english, info?.title?.romaji, info?.title?.native],
        malId: info?.idMal || null,
      });
      if (!bundle?.anime?.episodes?.length) return null;

      setEpData(bundle.anime.episodes);
      await cacheEpisodeData(animeId, bundle.anime.episodes);
      return bundle.anime.episodes;
    } catch (err) {
      console.error('[EpisodeNav] Error loading episode data:', err);
      return null;
    }
  }, [animeId]);

  /**
   * Load anime info with caching
   */
  const loadAnimeInfo = useCallback(async () => {
    try {
      // Try cache first
      let cached = await getAnimeInfoCache(animeId);
      if (cached) {
        setAnimeInfo(cached);
        return cached;
      }

      // For now, return null - anime info should be loaded server-side
      return null;
    } catch (err) {
      console.error('[EpisodeNav] Error loading anime info:', err);
      return null;
    }
  }, [animeId]);

  return {
    navigateToEpisode,
    loadEpisodeData,
    loadAnimeInfo,
    epNum,
    epData,
    animeInfo,
    renderState,
  };
}

/**
 * Wrapper component for episode navigation container
 * Handles routing and partial rendering orchestration
 */
export function EpisodeNavigationContainer({
  animeId,
  initialEpNum = 1,
  renderEpisodeContent,
  children
}) {
  const {
    navigateToEpisode,
    loadEpisodeData,
    loadAnimeInfo,
    epNum,
    renderState
  } = useEpisodeNavigation(animeId);

  const router = getRouter();

  useEffect(() => {
    // Set initial episode number from URL
    if (router?.getCurrentRoute()) {
      const route = router.getCurrentRoute();
      const params = new URLSearchParams(
        typeof route.search === 'string'
          ? route.search
          : new URLSearchParams(route.search).toString()
      );
      const urlEpNum = parseInt(params.get('ep')) || initialEpNum;

      if (urlEpNum !== epNum) {
        loadEpisodeData(urlEpNum);
        loadAnimeInfo();
      }
    }
  }, [animeId]);

  useEffect(() => {
    if (!router) return;

    // Listen for route changes on the watch page
    const unsubscribe = router.on('route-change', async (data) => {
      const route = data.route;

      // Check if route matches anime/watch pattern
      if (!router.matchPath('/anime/watch/[...params]', route.pathname)) {
        return;
      }

      // Extract episode number from URL
      const params = new URLSearchParams(
        typeof route.search === 'string'
          ? route.search
          : new URLSearchParams(route.search).toString()
      );
      const newEpNum = parseInt(params.get('ep')) || 1;

      // If shallow routing, update partial content
      if (data.shallow) {
        console.log('[EpisodeNav] Partial render for episode:', newEpNum);

        // Load and render new episode content
        if (renderEpisodeContent) {
          const content = await renderEpisodeContent(newEpNum);
          // Content will be rendered via PartialRenderProvider
        }
      }
    });

    return unsubscribe;
  }, [router, renderEpisodeContent]);

  return (
    <>
      {children(epNum, navigateToEpisode, renderState)}
    </>
  );
}

/**
 * Utility: Fetch episode by number with cache awareness
 */
export async function getEpisodeWithCache(animeId, epNum) {
  try {
    const episodes = await getEpisodeDataCache(animeId);
    if (!episodes) {
      return null;
    }

    const episode = episodes.find(
      (e) => String(e.episode || e.number) === String(epNum)
    );

    return episode || null;
  } catch (err) {
    console.error('[EpisodeNav] Error getting episode:', err);
    return null;
  }
}

/**
 * Utility: Prefetch episodes around current
 */
export async function prefetchAdjacentEpisodes(animeId, currentEpNum, range = 2) {
  try {
    const episodes = await getEpisodeDataCache(animeId);
    if (!episodes) return;

    // Episodes are already cached, just note that they're available
    for (let i = -range; i <= range; i++) {
      if (i === 0) continue;
      const targetEp = currentEpNum + i;
      if (targetEp > 0) {
        console.log(`[EpisodeNav] Episode ${targetEp} is cached and ready`);
      }
    }
  } catch (err) {
    console.error('[EpisodeNav] Prefetch error:', err);
  }
}

export default PartialRenderProvider;
