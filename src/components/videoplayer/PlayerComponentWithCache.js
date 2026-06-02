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

import React, { startTransition, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  getEpisodeDataCache,
  cacheEpisodeData,
  getPlayerStateCache,
  cachePlayerState,
  getEpisodeBundleCache,
} from '@/lib/cacheManager';
import {
  prefetchAdjacentEpisodes,
} from '@/lib/partialRender';
import { getRouter, useClientRouter } from '@/lib/clientRouter';
import { buildWatchUrl, isHindiServerName, normalizeServerName, normalizeWatchType, parseWatchRoute } from '@/utils/watchUrl';
import PlayerComponent from './PlayerComponent';
import PlayerErrorBoundary from './PlayerErrorBoundary';
import { useEpisodeBundleStore, useServerConfig, useSubtype, useWatchRoute } from '@/lib/store';
import { fetchEpisodeBundle, getBundleEpisode, isEpisodeTokenExpired } from '@/lib/episodeBundleClient';

function isMiruroServerName(name) {
  if (!name) return false;
  const normalized = name.toLowerCase();
  const miruroNames = new Set([
    'zenith', 'ally', 'titan', 'bonk', 'phantom', 'bee',
    'eclipse', 'kiwi', 'hop', 'dune', 'moo', 'nexus',
    'bun', 'vortex', 'nun', 'nova', 'twin'
  ]);
  return miruroNames.has(normalized);
}

function deriveScopedDefaults(animeId, provider, subdub) {
  const routeType = normalizeWatchType(subdub || 'sub');
  const canonicalProvider = isHindiServerName(provider) ? normalizeServerName(provider || null) : null;

  if (routeType === 'hindi') {
    return {
      subtype: 'dub',
      serverConfig: {
        currentAnimeId: animeId == null ? null : String(animeId),
        selectedServer: canonicalProvider
          ? { name: canonicalProvider, type: 'aniflix' }
          : null,
        dubLanguage: 'hindi',
        manualHindiServer: canonicalProvider || null,
      },
    };
  }

  if (canonicalProvider === 'AnimePahe') {
    return {
      subtype: routeType === 'sub' ? 'sub' : 'dub',
      serverConfig: {
        currentAnimeId: animeId == null ? null : String(animeId),
        selectedServer: { name: 'AnimePahe', type: 'animepahe' },
        dubLanguage: routeType === 'dub' ? 'english' : 'sub',
        manualHindiServer: null,
      },
    };
  }

  if (provider && isMiruroServerName(provider)) {
    const canonicalName = provider.charAt(0).toUpperCase() + provider.slice(1).toLowerCase();
    const mapping = {
      ally: "Zenith",
      bonk: "Titan",
      bee: "Phantom",
      kiwi: "Eclipse",
      bun: "Nexus",
      nun: "Vortex",
      twin: "Nova"
    };
    const mappedName = mapping[provider.toLowerCase()] || canonicalName;
    return {
      subtype: routeType === 'sub' ? 'sub' : 'dub',
      serverConfig: {
        currentAnimeId: animeId == null ? null : String(animeId),
        selectedServer: { name: mappedName, type: 'miruro', stream_provider: 'miruro' },
        dubLanguage: routeType === 'dub' ? 'english' : 'sub',
        manualHindiServer: null,
      },
    };
  }

  return {
    subtype: routeType === 'sub' ? 'sub' : 'dub',
    serverConfig: {
      currentAnimeId: animeId == null ? null : String(animeId),
      selectedServer: null,
      dubLanguage: routeType === 'dub' ? 'english' : 'sub',
      manualHindiServer: null,
    },
  };
}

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
  prefetchSeed,
  directStreamData,
  isInstant,
  animepaheanimesession,
  animepaheepisodesession,
}) {
  const clientRouter = getRouter();
  const episodeDataRef = useRef(initialEpisodeData || null);
  const bundleInitKeyRef = useRef(null);
  const [isPrefetching, setIsPrefetching] = React.useState(false);
  const routeAnimeId = useWatchRoute((s) => s.animeId);
  const routeEpNum = useWatchRoute((s) => s.epNum);
  const routeType = useWatchRoute((s) => s.type);
  const routeServer = useWatchRoute((s) => s.server);
  const setBundle = useEpisodeBundleStore((s) => s.setBundle);
  const syncServerScope = useServerConfig((s) => s.syncAnimeScope);
  const syncSubtypeScope = useSubtype((s) => s.syncAnimeScope);
  const dataTitles = useMemo(
    () => [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean),
    [data?.title?.english, data?.title?.romaji, data?.title?.native],
  );
  const primaryTitle = dataTitles[0] || null;
  const malId = data?.idMal || null;

  /**
   * Initialize episode cache on mount
   */
  useEffect(() => {
    if (!id) return undefined;

    const initKey = `${id}:${primaryTitle || ''}:${Array.isArray(initialEpisodeData) ? initialEpisodeData.length : 0}`;
    if (bundleInitKeyRef.current === initKey) {
      return undefined;
    }
    bundleInitKeyRef.current = initKey;

    let cancelled = false;

    (async () => {
      try {
        // Cache initial episode data
        if (initialEpisodeData && initialEpisodeData.length > 0) {
          await cacheEpisodeData(id, initialEpisodeData);
          if (cancelled) return;
          episodeDataRef.current = initialEpisodeData;
        }

        const isAniflixOnly = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
        if (!isAniflixOnly && id) {
          const cachedBundle = await getEpisodeBundleCache(id);
          if (cancelled) return;

          const targetEp = propEpNum || 1;
          const cachedEp = cachedBundle ? getBundleEpisode(cachedBundle, targetEp) : null;
          const isExpired = cachedEp ? isEpisodeTokenExpired(cachedEp) : true;

          if (cachedBundle?.anime?.episodes?.length && !isExpired) {
            setBundle(id, cachedBundle);
            episodeDataRef.current = cachedBundle.anime.episodes;
            await cacheEpisodeData(id, cachedBundle.anime.episodes);
            return;
          }

          if (primaryTitle) {
              try {
                  useEpisodeBundleStore.setState({ loading: true });
                  const bundle = await fetchEpisodeBundle({
                    anilistId: id,
                    animeTitle: primaryTitle,
                    titles: dataTitles,
                    malId,
                    episodeNumber: propEpNum,
                  });
                  if (cancelled) return;
                  if (bundle?.anime?.episodes?.length) {
                    setBundle(id, bundle);
                    episodeDataRef.current = bundle.anime.episodes;
                    await cacheEpisodeData(id, bundle.anime.episodes);
                    return;
                  }
              } finally {
                  useEpisodeBundleStore.setState({ loading: false });
              }
          }
        }

      } catch (err) {
        if (!cancelled) {
          bundleInitKeyRef.current = null;
        }
        console.warn('[PlayerCache] Error initializing cache:', err);
        return;
      }

      if (!cancelled) {
        bundleInitKeyRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, initialEpisodeData, primaryTitle, dataTitles, malId, setBundle]);

  /**
   * Prefetch adjacent episodes when episode changes
   */
  useEffect(() => {
    const currentEpNum = parseInt(propEpNum) || 1;
    if (typeof window !== 'undefined') {
      const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (connection?.saveData) return undefined;
    }

    let cancelled = false;
    const runPrefetch = async () => {
      try {
        setIsPrefetching(true);
        // Prefetch a narrower window so weaker devices do less work up front.
        await prefetchAdjacentEpisodes(id, currentEpNum, 2);
      } catch (err) {
        console.warn('[PlayerCache] Prefetch error:', err);
      } finally {
        if (!cancelled) {
          setIsPrefetching(false);
        }
      }
    };

    let idleId = null;
    let timeoutId = null;
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(runPrefetch, { timeout: 1800 });
    } else if (typeof window !== 'undefined') {
      timeoutId = window.setTimeout(runPrefetch, 250);
    } else {
      runPrefetch();
    }

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined' && idleId !== null && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [id, propEpNum]);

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
  const resetKey = useMemo(() => {
    const keyAnime = routeAnimeId ?? id ?? "";
    const keyEpisode = routeEpNum ?? currentEpNum ?? propEpNum ?? "";
    return `${keyAnime}:${keyEpisode}`;
  }, [routeAnimeId, id, routeEpNum, currentEpNum, propEpNum]);

  useEffect(() => {
    const scopedDefaults = deriveScopedDefaults(id, propProvider, propSubdub);
    syncServerScope(id, scopedDefaults.serverConfig);
    syncSubtypeScope(id, scopedDefaults.subtype);
    startTransition(() => {
      setCurrentEpNum((current) => (current === propEpNum ? current : propEpNum));
      setCurrentProvider((current) => (current === propProvider ? current : propProvider));
      setCurrentSubdub((current) => (current === propSubdub ? current : propSubdub));
      setCurrentEpId((current) => (current === propEpId ? current : propEpId));
    });
  }, [id, propEpId, propEpNum, propProvider, propSubdub, syncServerScope, syncSubtypeScope]);

  useEffect(() => {
    if (!currentRoute) return;

    // Use common parser for both client and server
    const parsed = parseWatchRoute({
      watchSegments: clientRouter.getParams('/anime/watch/[[...watchid]]', currentRoute.pathname).watchid,
      searchParams: currentRoute.search
    });

    if (parsed.animeId !== String(id)) return;

    const parsedType = normalizeWatchType(parsed.type || propSubdub || 'sub');
    const parsedProvider = parsedType === 'hindi'
      ? (isHindiServerName(parsed.provider) ? parsed.provider : null)
      : (parsed.provider || propProvider);

    startTransition(() => {
      const nextEpNum = parsed.episodeNumber || propEpNum;
      const nextEpId = parsed.episodeId || null;
      setCurrentEpNum((current) => (current === nextEpNum ? current : nextEpNum));
      setCurrentProvider((current) => (current === parsedProvider ? current : parsedProvider));
      setCurrentSubdub((current) => (current === parsedType ? current : parsedType));
      setCurrentEpId((current) => (current === nextEpId ? current : nextEpId));
    });
  }, [currentRoute, id, propEpNum, propProvider, propSubdub, clientRouter]);

  /**
   * Handle episode change with partial rendering
   */
  const handleEpisodeChange = useCallback((newEpNum) => {
    if (!clientRouter) return;
    const watchType = normalizeWatchType(currentSubdub || propSubdub || 'sub');
    const providerForRoute = watchType === 'hindi'
      ? (
          isHindiServerName(currentProvider)
            ? currentProvider
            : isHindiServerName(propProvider)
              ? propProvider
              : null
        )
      : currentProvider || propProvider || null;

    const newUrl = buildWatchUrl({
      animeId: id,
      episodeNumber: newEpNum,
      type: watchType,
      server: providerForRoute,
    });

    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl === newUrl) return;
    }

    // Use shallow routing to update URL without full page reload.
    clientRouter?.navigate(newUrl, { shallow: true });
  }, [id, currentProvider, currentSubdub, propProvider, propSubdub, clientRouter]);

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

        const cachedBundle = await getEpisodeBundleCache(id);
        if (cachedBundle?.anime?.episodes?.length) {
          episodeDataRef.current = cachedBundle.anime.episodes;
          setEnhancedEpisodeData(cachedBundle.anime.episodes);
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

  // Render original player with enhanced caching capabilities
  return (
    <PlayerErrorBoundary resetKey={resetKey}>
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
        prefetchSeed={prefetchSeed}
        directStreamData={directStreamData}
        isInstant={isInstant}
        animepaheanimesession={animepaheanimesession}
        animepaheepisodesession={animepaheepisodesession}
        // Additional cache-aware props
        onEpisodeChange={handleEpisodeChange}
        onPlayerStateChange={savePlayerState}
        getPlayerState={getPlayerState}
        isPrefetching={isPrefetching}
      />
    </PlayerErrorBoundary>
  );
}

export default PlayerComponentWithCache;
