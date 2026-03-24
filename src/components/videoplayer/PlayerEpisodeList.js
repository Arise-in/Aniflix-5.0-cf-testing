"use client"
import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import styles from '../../styles/PlayerEpisodeList.module.css'
import { ProvidersMap } from "@/utils/EpisodeFunctions";
import { useRouter } from 'next-nprogress-bar';
import EpImgContent from "../Episodelists/EpImgContent";
import EpNumList from "../Episodelists/EpNumList";
import EpGridView from "../Episodelists/EpGridView";
import { Select, SelectItem, Tooltip } from "@nextui-org/react";
import { EpisodeSkeleton } from "../Episodesection";
import { useSubtype, useServerConfig, useWatchRoute, useEpisodeStore, useEpisodeBundleStore } from '@/lib/store';
import { useClientRouter } from '@/lib/clientRouter';
import { useStore } from 'zustand';
import { fetchEpisodeBundle, buildLegacyEpisodeProviders, getBundleEpisode } from '@/lib/episodeBundleClient';
import { toast } from 'sonner';
import { getServers } from '@/utils/serverConfig';
import { buildWatchUrl, normalizeServerName } from '@/utils/watchUrl';
import BrandSpinner from '@/components/BrandSpinner';

/**
 * Server + Language UI rules (from PRD):
 *
 * SUB   → shows: Zoro server
 * DUB   → shows sub-options: [English | Hindi] + servers depending on selection
 *   Dub → English  → server must be Zoro (hide Aniflix servers); disable Hindi click if Zoro selected
 *   Dub → Hindi    → servers are Filemoon, Cloudio, RpmShare; disable Zoro
 *
 * Server → Zoro:
 *   default quality HD-2 → HD-3 → HD-1
 *   if English dub available → default to that; else sub
 *   Hindi button disabled
 *
 * Server → Aniflix (Filemoon/Cloudio/RpmShare):
 *   default Dub; disable Sub option
 *   Ambient disabled in player
 *
 * Displayed servers (UI shows only 4 regardless of how many Zoro keys):
 *   Filemoon | Cloudio | RpmShare | Zoro
 *
 * Availability depends on the aggregated episode bundle — Hindi servers only show when available.
 */

// UI server definitions
const UI_SERVERS = [
  { name: 'Filemoon', alias: 'Igris', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#e68a00' },
  { name: 'Cloudio', alias: 'Tank', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#1a8fff' },
  { name: 'RpmShare', alias: 'Tusk', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#22c55e' },
  { name: 'AnimePahe', alias: 'Beru', type: 'animepahe', language: 'english', description: 'Sub/Dub (English), Multi quality', theme: '#a855f7' },
  { name: 'Zoro', type: 'zoro', language: 'english', description: 'Sub/Dub (English), Multi quality', theme: '#ff0000' },
];

// Language modes
const LANG_SUB = 'sub';
const LANG_DUB_EN = 'dub-english';
const LANG_DUB_HI = 'dub-hindi';

function PlayerEpisodeList({ id, data, onprovider, setwatchepdata, epnum }) {
  const subtype = useStore(useSubtype, (state) => state.subtype);
  const {
    selectedServer,
    setSelectedServer,
    setDubLanguage,
    dubLanguage,
    manualHindiServer,
    setManualHindiServer,
  } = useServerConfig();
  const setWatchRoute = useWatchRoute((state) => state.setRoute);
  const { navigate } = useClientRouter();
  const router = useRouter();

  const watchRouteAnimeId = useWatchRoute((state) => state.animeId);
  const watchRouteEpNum = useWatchRoute((state) => state.epNum);
  const watchRouteEpId = useWatchRoute((state) => state.epId);
  const watchRouteType = useWatchRoute((state) => state.type);
  const watchRouteServer = useWatchRoute((state) => state.server);

  const isRouteForCurrentAnime = watchRouteAnimeId && String(watchRouteAnimeId) === String(id);
  const activeEpisodeNumber = Number.parseInt(
    isRouteForCurrentAnime && watchRouteEpNum ? watchRouteEpNum : epnum,
    10,
  ) || 1;

  const { animeId: storedAnimeId, episodes: storedEpisodes, setEpisodes: setStoredEpisodes } = useEpisodeStore();
  const hasRefreshedRef = useRef(null); // Track if background refresh has run for current ID
  const hydratedEpisodesRef = useRef(null); // Prevent hydrating the same cached payload in a loop
  // Core state
  const [loading, setloading] = useState(!(storedAnimeId === String(id) && storedEpisodes));
  const [providerChanged, setProviderChanged] = useState(false);
  const [refreshloading, setRefreshLoading] = useState(false);
  const [eplisttype, setEplistType] = useState(2); // 1=grid, 2=card, 3=number
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 35;

  // Zoro episode data
  const [episodeData, setEpisodeData] = useState(null);
  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);

  const bundle = useEpisodeBundleStore((state) => state.bundle);
  const setBundle = useEpisodeBundleStore((state) => state.setBundle);
  const bundleEpisode = useMemo(
    () => getBundleEpisode(bundle, activeEpisodeNumber),
    [bundle, activeEpisodeNumber],
  );
  const bundleEpisodeList = useMemo(() => {
    const bundleMatch = bundle?.anime?.anilist_id != null
      ? String(bundle.anime.anilist_id) === String(id)
      : false;
    if (!bundleMatch || !bundle?.anime?.episodes?.length) return null;
    return bundle.anime.episodes.map((ep) => {
      const num = Number.parseInt(ep?.ep_no, 10);
      const safeNum = Number.isFinite(num) ? num : ep?.ep_no;
      return {
        number: safeNum,
        title: ep?.ep_title || `Episode ${safeNum}`,
        description: ep?.synopsis || "",
        img: ep?.thumbnail || null,
        rating: ep?.rating || null,
        isFiller: ep?.is_filler === true,
        isHindi: Array.isArray(ep?.servers?.hindi) && ep.servers.hindi.length > 0,
        id: ep?.zoro_episode_id || null,
        episodeId: ep?.zoro_episode_id || null,
      };
    });
  }, [bundle, id]);
  const bundleHasHindi = useMemo(() => {
    if (bundleEpisode?.servers?.hindi?.length) return true;
    return Boolean(bundle?.anime?.episodes?.some((ep) => (ep.servers?.hindi || []).length > 0));
  }, [bundle, bundleEpisode]);
  const hindiServerNames = useMemo(() => {
    const names = new Set();
    const list = bundleEpisode?.servers?.hindi || [];
    for (const entry of list) {
      const canonical = normalizeServerName(entry.server_name || entry.server_alias || entry.name);
      if (canonical) names.add(canonical);
    }
    return names;
  }, [bundleEpisode]);
  const normalizedManualHindi = useMemo(
    () => normalizeServerName(manualHindiServer),
    [manualHindiServer],
  );
  const pickHindiServer = useCallback((candidate) => {
    if (!candidate) return null;
    const canonical = normalizeServerName(candidate) || candidate;
    if (hindiServerNames.size === 0) return canonical;
    return hindiServerNames.has(canonical) ? canonical : null;
  }, [hindiServerNames]);
  const bundleHasZoro = useMemo(() => {
    const list = [...(bundleEpisode?.servers?.jap || []), ...(bundleEpisode?.servers?.eng || [])];
    return list.some((entry) => normalizeServerName(entry.server_name || entry.server_alias || entry.name) === "Zoro");
  }, [bundleEpisode]);
  const bundleHasAnimePahe = useMemo(() => {
    return Boolean(bundleEpisode?.animepahe_links?.length);
  }, [bundleEpisode]);
  const enabledServerNames = useMemo(
    () => new Set(getServers().map((server) => server.name)),
    [],
  );

  // Language/server UI state
  // For aniflix-only, always start in Hindi dub mode
  const isAniflixOnlyInit = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
  // langMode: 'sub' | 'dub-english' | 'dub-hindi'
  const [langMode, setLangMode] = useState(isAniflixOnlyInit ? LANG_DUB_HI : LANG_SUB);
  // activeServer: one of UI_SERVERS.name, or null (auto)
  const [activeUIServer, setActiveUIServer] = useState(
    isAniflixOnlyInit ? 'Filemoon' : (enabledServerNames.has('Zoro') ? 'Zoro' : 'AnimePahe'),
  );
  // Whether the Dub dropdown is expanded to show English/Hindi choice
  const [dubExpanded, setDubExpanded] = useState(false);

  // Derive which servers are available based on language mode
  const availableServers = UI_SERVERS.filter((s) => {
    if (!enabledServerNames.has(s.name)) return false;
    if (s.type === 'zoro') {
      return bundleEpisode ? bundleHasZoro : true;
    }
    if (s.type === 'animepahe') {
      if (langMode === LANG_DUB_HI) return false;
      return bundleEpisode ? bundleHasAnimePahe : true;
    }
    if (s.type === 'aniflix') {
      if (langMode !== LANG_DUB_HI) return false;
      if (!bundleEpisode) return true;
      return hindiServerNames.has(s.name);
    }
    return false;
  });
  const getAvailableRouteServers = useCallback((type) => {
    return UI_SERVERS.filter((server) => {
      if (!enabledServerNames.has(server.name)) return false;
      if (type === 'hindi') return server.type === 'aniflix';
      return server.type === 'zoro' || server.type === 'animepahe';
    }).map((server) => server.name);
  }, [enabledServerNames]);
  const getPreferredHindiServer = useCallback((candidate = null) => {
    const resolvedCandidate =
      candidate && candidate !== 'Zoro' && candidate !== 'AnimePahe'
        ? candidate
        : null;
    const fallbackHindi = hindiServerNames.size ? Array.from(hindiServerNames)[0] : 'Filemoon';
    return (
      pickHindiServer(resolvedCandidate) ||
      pickHindiServer(normalizedManualHindi) ||
      fallbackHindi
    );
  }, [hindiServerNames, normalizedManualHindi, pickHindiServer]);
  const resolveRouteServerSelection = useCallback((type, candidate = null) => {
    const canonical = normalizeServerName(candidate) || candidate;
    if (type === 'hindi') return getPreferredHindiServer(canonical);
    if (canonical === 'AnimePahe') return 'AnimePahe';
    if (canonical === 'Zoro') return 'Zoro';
    return null;
  }, [getPreferredHindiServer]);

  // ── Initialise language mode based on subtype store ───────────────────────
  useEffect(() => {
    const routeServerCanonical = normalizeServerName(watchRouteServer) || watchRouteServer;
    const routeHindi =
      isRouteForCurrentAnime && watchRouteType === 'hindi'
        ? (routeServerCanonical && routeServerCanonical !== 'Zoro' && routeServerCanonical !== 'AnimePahe' ? routeServerCanonical : null)
        : null;
    const selectedHindi =
      selectedServer?.type === 'aniflix' && selectedServer?.name
        ? selectedServer.name
        : null;
    const preferredHindi =
      pickHindiServer(routeHindi) ||
      pickHindiServer(selectedHindi) ||
      getPreferredHindiServer();
    const preferredEnglish =
      routeServerCanonical === 'AnimePahe' || selectedServer?.type === 'animepahe'
        ? 'AnimePahe'
        : 'Zoro';

    if (isAniflixOnlyInit) {
      setLangMode(LANG_DUB_HI);
      setActiveUIServer(preferredHindi);
      return;
    }

    if (subtype === 'dub') {
      const prefersHindi =
        watchRouteType === 'hindi' ||
        dubLanguage === 'hindi' ||
        selectedServer?.type === 'aniflix';
      const shouldUseHindi = prefersHindi && bundleHasHindi;
      setLangMode(shouldUseHindi ? LANG_DUB_HI : LANG_DUB_EN);
      setActiveUIServer(shouldUseHindi ? preferredHindi : preferredEnglish);
    } else {
      setLangMode(LANG_SUB);
      setActiveUIServer(preferredEnglish);
    }
  }, [subtype, bundleHasHindi, isRouteForCurrentAnime, watchRouteType, watchRouteServer, selectedServer, pickHindiServer, getPreferredHindiServer, dubLanguage, isAniflixOnlyInit]);

  // Keep local language/server UI in sync with the canonical watch route.
  // This prevents the list effect from overriding a Hindi server chosen in WatchInfoSection.
  useEffect(() => {
    if (!isRouteForCurrentAnime) return;

    if (watchRouteType === 'hindi') {
      const routeServerCanonical = normalizeServerName(watchRouteServer) || watchRouteServer;
      const routeHindi =
        routeServerCanonical && routeServerCanonical !== 'Zoro' && routeServerCanonical !== 'AnimePahe'
          ? routeServerCanonical
          : null;
      const preferredHindi =
        pickHindiServer(routeHindi) ||
        pickHindiServer(selectedServer?.name) ||
        getPreferredHindiServer();
      const hindiServer = preferredHindi || 'Filemoon';
      setLangMode(LANG_DUB_HI);
      setActiveUIServer(hindiServer);
      setDubLanguage('hindi');
      if (routeHindi && routeHindi !== normalizedManualHindi) {
        setManualHindiServer(hindiServer);
      }
      const normalizedSelected = normalizeServerName(selectedServer?.name) || selectedServer?.name;
      if (selectedServer?.type !== 'aniflix' || normalizedSelected !== hindiServer) {
        setSelectedServer({ name: hindiServer, type: 'aniflix' });
      }
      return;
    }

    const englishServer =
      (normalizeServerName(watchRouteServer) || watchRouteServer) === 'AnimePahe'
        ? 'AnimePahe'
        : 'Zoro';

    if (watchRouteType === 'dub') {
      setLangMode(LANG_DUB_EN);
      setActiveUIServer(englishServer);
      setDubLanguage('english');
      if (englishServer === 'AnimePahe' && selectedServer?.type !== 'animepahe') {
        setSelectedServer({ name: 'AnimePahe', type: 'animepahe' });
      }
      return;
    }

    if (watchRouteType === 'sub') {
      setLangMode(LANG_SUB);
      setActiveUIServer(englishServer);
      setDubLanguage('sub');
      if (englishServer === 'AnimePahe' && selectedServer?.type !== 'animepahe') {
        setSelectedServer({ name: 'AnimePahe', type: 'animepahe' });
      }
    }
  }, [isRouteForCurrentAnime, selectedServer, setSelectedServer, setDubLanguage, watchRouteServer, watchRouteType, pickHindiServer, getPreferredHindiServer, normalizedManualHindi, setManualHindiServer]);

  // If an external control (WatchInfoSection) picks a Hindi server, mirror it here.
  useEffect(() => {
    if (!isRouteForCurrentAnime) return;
    if (!selectedServer?.name) return;
    const canonical = normalizeServerName(selectedServer.name) || selectedServer.name;

    if (selectedServer?.type === 'aniflix') {
      if (langMode !== LANG_DUB_HI) setLangMode(LANG_DUB_HI);
      if (activeUIServer !== canonical) {
        setActiveUIServer(canonical);
      }
      if (manualHindiServer !== canonical) {
        setManualHindiServer(canonical);
      }
      return;
    }

    if (selectedServer?.type === 'animepahe' && activeUIServer !== 'AnimePahe') {
      setActiveUIServer('AnimePahe');
      return;
    }

    if (selectedServer?.type === 'zoro' && activeUIServer !== 'Zoro') {
      setActiveUIServer('Zoro');
    }
  }, [activeUIServer, isRouteForCurrentAnime, langMode, manualHindiServer, selectedServer, setManualHindiServer]);

  // ── Pagination ─────────────────────────────────────────────────────────────
  const pagedEpisodes = useMemo(() => {
    const startIndex = (parseInt(currentPage) - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return currentEpisodes?.slice(startIndex, endIndex) || [];
  }, [currentEpisodes, currentPage]);

  useEffect(() => {
    if (activeEpisodeNumber) {
      const calculatedPage = Math.ceil(activeEpisodeNumber / itemsPerPage);
      setCurrentPage(calculatedPage <= 0 ? 1 : calculatedPage);
    }
  }, [activeEpisodeNumber]);

  useEffect(() => {
    const listtype = localStorage.getItem('eplisttype');
    if (listtype) {
      const parsed = parseInt(listtype, 10);
      setEplistType([1, 2, 3].includes(parsed) ? parsed : 2);
    }
  }, []);

  // ── Fetch Zoro episodes (or build synthetic list for aniflix-only) ─────────
  useEffect(() => {
    const isAniflixOnly = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));

    // 1. Check store first
    if (storedAnimeId === String(id) && storedEpisodes) {
      if (hydratedEpisodesRef.current !== storedEpisodes) {
        console.log('[PlayerEpisodeList] Using stored episodes for', id);
        hydratedEpisodesRef.current = storedEpisodes;
        setEpisodeData(storedEpisodes);
        const { suboptions, dubLength } = ProvidersMap(storedEpisodes);
        setSuboptions(suboptions);
        setDubcount(dubLength);
      }
      setloading(false);
      if (isAniflixOnly) return;
      // Background refresh only if RELEASING
      if (data?.status !== 'RELEASING') return;
      if (hasRefreshedRef.current === id) return; // Prevent infinite loop of background refreshes
    }

    if (isAniflixOnly) {
      // Build a synthetic numbered episode list from total_episodes in ADATA
      const totalEps = data?._aniflixData?.total_episodes || data?.episodes || 0;
      const count = parseInt(totalEps, 10) || 0;
      if (count > 0) {
        const syntheticEps = Array.from({ length: count }, (_, i) => ({
          number: i + 1,
          title: `Episode ${i + 1}`,
          id: null,
          img: data?._aniflixData?.poster?.[0] || data?.coverImage?.extraLarge || null,
          description: '',
        }));
        // Wrap in provider shape expected by the derive-episodes effect
        const syntheticProvider = [{
          providerId: 'aniflix',
          episodes: syntheticEps,
        }];
        hydratedEpisodesRef.current = syntheticProvider;
        setEpisodeData(syntheticProvider);
        setStoredEpisodes(id, syntheticProvider);
        setdefaultProvider('aniflix');
        setSuboptions(['sub']);
        setCurrentEpisodes(syntheticEps);
      }
      setloading(false);
      return;
    }
    const fetchepisodes = async () => {
      hasRefreshedRef.current = id; // Mark as refreshing/refreshed
      try {
        const title = data?.title?.english || data?.title?.romaji || "";
        const bundle = await fetchEpisodeBundle({
          anilistId: id,
          animeTitle: title,
          titles: [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean),
        });
        if (bundle) {
          setBundle(id, bundle);
        }

        const { providers } = buildLegacyEpisodeProviders(bundle);
        hydratedEpisodesRef.current = providers;
        setEpisodeData(providers);
        setStoredEpisodes(id, providers);
        if (providers) {
          const { suboptions, dubLength } = ProvidersMap(providers);
          setSuboptions(suboptions);
          setDubcount(dubLength);
          if (!suboptions?.includes(subtype)) {
            useSubtype.setState({ subtype: suboptions?.[0] || 'sub' });
          }
        }
        setloading(false);
      } catch (error) {
        console.log(error);
        setloading(false);
      }
    };
    fetchepisodes();
  }, [id, data, storedAnimeId, storedEpisodes, setStoredEpisodes, setBundle, subtype]);

  // ── Derive episodes shown based on langMode ───────────────────────────────
  useEffect(() => {
    if (Array.isArray(bundleEpisodeList) && bundleEpisodeList.length > 0) {
      setwatchepdata(bundleEpisodeList);
      setCurrentEpisodes(bundleEpisodeList);
      setProviderChanged(false);
      return;
    }
    if (!Array.isArray(episodeData) || episodeData.length === 0) return;

    let provider = episodeData.find(
      (i) => i.providerId?.toLowerCase() === (defaultProvider || 'zoro').toLowerCase(),
    ) || episodeData[0];

    if (!provider && defaultProvider) {
      provider = episodeData[0];
    }

    // Map langMode → zoro category
    const zoroCategory = langMode === LANG_DUB_EN ? 'dub' : 'sub';

    const filteredEp = provider?.episodes?.sub
      ? (zoroCategory === 'sub' ? provider?.episodes?.sub : provider?.episodes?.dub)
      : (zoroCategory === 'dub' ? provider?.episodes?.slice(0, dubcount) : provider?.episodes);

    setwatchepdata(filteredEp);
    setCurrentEpisodes(filteredEp);
    if (filteredEp) setProviderChanged(false);
  }, [bundleEpisodeList, episodeData, langMode, defaultProvider, dubcount, setwatchepdata]);

  const resolveRouteType = useCallback((episode) => {
    const hasZoroId = Boolean(episode?.id || episode?.episodeId);
    if (langMode === LANG_DUB_HI) return 'hindi';
    if (langMode === LANG_DUB_EN) {
      return !hasZoroId && episode?.isHindi ? 'hindi' : 'dub';
    }
    return !hasZoroId && episode?.isHindi ? 'hindi' : 'sub';
  }, [langMode]);

  const buildEpisodeUrl = useCallback((episodeNumber, episodeId) => {
    const episode = (currentEpisodes || []).find((entry) => entry.number === parseInt(episodeNumber, 10));
    const routeType = resolveRouteType(episode);
    const routeServer = resolveRouteServerSelection(routeType, activeUIServer);

    return buildWatchUrl({
      animeId: id,
      episodeNumber,
      type: routeType,
      server: routeType === 'hindi' ? routeServer : null,
      episodeId: episodeId && routeType !== 'hindi' ? episodeId : null,
    });
  }, [activeUIServer, currentEpisodes, id, resolveRouteType, resolveRouteServerSelection]);

  const syncWatchRoute = useCallback((nextType, nextServer) => {
    if (!currentEpisodes?.length) return;
    const currentEp = currentEpisodes.find((entry) => entry.number === activeEpisodeNumber);
    const epId = nextType === 'hindi' ? null : (currentEp?.id || currentEp?.episodeId || null);
    const resolvedServer = resolveRouteServerSelection(nextType, nextServer ?? activeUIServer);
    const targetUrl = buildWatchUrl({
      animeId: id,
      episodeNumber: activeEpisodeNumber,
      type: nextType,
      server: nextType === 'hindi' ? resolvedServer : null,
      episodeId: epId,
    });

    setWatchRoute({
      animeId: id,
      epNum: String(activeEpisodeNumber),
      epId,
      type: nextType,
      server: resolvedServer,
      availableServers: getAvailableRouteServers(nextType),
    });

    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== targetUrl) {
        navigate(targetUrl, { shallow: true });
      }
    }
  }, [activeEpisodeNumber, activeUIServer, currentEpisodes, id, navigate, setWatchRoute, resolveRouteServerSelection, getAvailableRouteServers]);

  // Keep watch route in sync if an external control picked a specific server.
  useEffect(() => {
    if (!isRouteForCurrentAnime) return;
    if (!selectedServer?.name) return;
    const canonical = normalizeServerName(selectedServer.name) || selectedServer.name;
    const routeServer = normalizeServerName(watchRouteServer) || watchRouteServer;
    if (selectedServer?.type === 'aniflix' && (watchRouteType !== 'hindi' || routeServer !== canonical)) {
      syncWatchRoute('hindi', canonical);
      return;
    }

    if (selectedServer?.type === 'animepahe') {
      const nextType = watchRouteType === 'sub' ? 'sub' : 'dub';
      if (watchRouteType === 'hindi' || routeServer !== 'AnimePahe') {
        syncWatchRoute(nextType, 'AnimePahe');
      }
    }
  }, [isRouteForCurrentAnime, selectedServer, syncWatchRoute, watchRouteServer, watchRouteType]);

  useEffect(() => {
    if (typeof router.prefetch !== 'function') return;
    if (!Array.isArray(currentEpisodes) || currentEpisodes.length === 0) return;

    if (!Number.isFinite(activeEpisodeNumber)) return;

    const prefetchTargets = [activeEpisodeNumber + 1, activeEpisodeNumber + 2, activeEpisodeNumber - 1];
    for (const episodeNumber of prefetchTargets) {
      const episode = currentEpisodes.find((entry) => entry.number === episodeNumber);
      if (!episode) continue;
      const episodeId = episode.id || episode.episodeId || null;
      router.prefetch(buildEpisodeUrl(episodeNumber, episodeId));
    }
  }, [activeEpisodeNumber, buildEpisodeUrl, currentEpisodes, router]);

  const handleEpisodeSelect = useCallback((episode, href) => {
    if (!episode?.number) return;
    const episodeNumber = Number.parseInt(episode.number, 10);
    if (!Number.isFinite(episodeNumber)) return;

    const episodeId = episode.id || episode.episodeId || null;
    const routeType = resolveRouteType(episode);
    const routeServer = resolveRouteServerSelection(routeType, activeUIServer);

    if (routeType === 'hindi') {
      const hindiServer = UI_SERVERS.find((srv) => srv.type === 'aniflix' && srv.name === routeServer)
        || UI_SERVERS.find((srv) => srv.type === 'aniflix');
      if (hindiServer) {
        setSelectedServer({ name: hindiServer.name, type: 'aniflix' });
        setManualHindiServer(hindiServer.name);
      } else {
        toast.error('Hindi server unavailable. Trying sub stream.');
      }
    } else if (routeServer === 'AnimePahe') {
      setSelectedServer({ name: 'AnimePahe', type: 'animepahe' });
    } else if (selectedServer?.type === 'aniflix') {
      // Avoid stale Hindi selection leaking into non-Hindi episode clicks.
      setSelectedServer(null);
    }

    console.log('[PlayerEpisodeList] Episode select', {
      episode: episodeNumber,
      routeType,
      routeServer,
      selectedServer: selectedServer?.name || null,
    });

    const targetUrl = href || buildWatchUrl({
      animeId: id,
      episodeNumber,
      type: routeType,
      server: routeType === 'hindi' ? routeServer : null,
      episodeId: routeType === 'hindi' ? null : episodeId,
    });

    setWatchRoute({
      animeId: id,
      epNum: String(episodeNumber),
      epId: routeType === 'hindi' ? null : episodeId,
      type: routeType,
      server: routeServer,
      availableServers: getAvailableRouteServers(routeType),
    });

    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== targetUrl) {
        navigate(targetUrl, { shallow: true });
        setProviderChanged(false); // Reset providerChanged after navigation
      }
    }
  }, [activeUIServer, id, navigate, resolveRouteType, resolveRouteServerSelection, selectedServer, setSelectedServer, setWatchRoute, setManualHindiServer, getAvailableRouteServers]);

  // ── Sync route on episode/server change ──────────────────────────────────
  const navigatingRef = useRef(false);
  useEffect(() => {
    // For aniflix-only anime, episode links are handled directly by the list items
    const isAniflixOnly = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
    if (isAniflixOnly) return;

    if (watchRouteType === 'hindi' && langMode !== LANG_DUB_HI) return;
    if (watchRouteType === 'dub' && langMode !== LANG_DUB_EN) return;
    if (watchRouteType === 'sub' && langMode !== LANG_SUB) return;
    if (watchRouteType === 'hindi') {
      const routeServer = normalizeServerName(watchRouteServer) || watchRouteServer;
      const uiServer = normalizeServerName(activeUIServer) || activeUIServer;
      if (routeServer && uiServer && routeServer !== uiServer) {
        // Route was changed externally (e.g. WatchInfoSection picked a new Hindi server).
        // Mirror it locally so we don't revert back to the old server.
        setActiveUIServer(routeServer);
        if (normalizeServerName(manualHindiServer) !== routeServer) {
          setManualHindiServer(routeServer);
        }
        return;
      }
    }

    const currentEp = currentEpisodes?.find((e) => e.number === activeEpisodeNumber);
    if (!providerChanged && currentEp) {
      const epId = currentEp.id || currentEp.episodeId;
      const targetUrl = buildEpisodeUrl(activeEpisodeNumber, epId);
      const currentUrl =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '';

      const newRouteType = langMode === LANG_DUB_HI ? 'hindi' : (langMode === LANG_SUB ? 'sub' : 'dub');
      const newServer = resolveRouteServerSelection(newRouteType, activeUIServer);
      const newEpId = langMode === LANG_DUB_HI ? null : (epId || null);

      // Only update if the current URL or watchRoute state is different
      if (currentUrl === targetUrl &&
        watchRouteAnimeId === id &&
        watchRouteEpNum === String(activeEpisodeNumber) &&
        watchRouteEpId === newEpId &&
        watchRouteType === newRouteType &&
        watchRouteServer === newServer) {
        return;
      }

      if (typeof window !== 'undefined' && !navigatingRef.current) {
        navigatingRef.current = true;
        navigate(targetUrl, { shallow: true });
        setTimeout(() => { navigatingRef.current = false; }, 800);
        setProviderChanged(false);
      }
      setWatchRoute({
        animeId: id,
        epNum: String(activeEpisodeNumber),
        epId: newEpId,
        type: newRouteType,
        server: newServer,
        availableServers: getAvailableRouteServers(newRouteType),
      });
    }
  }, [providerChanged, currentEpisodes, activeEpisodeNumber, buildEpisodeUrl, activeUIServer, id, langMode, navigate, setWatchRoute, watchRouteAnimeId, watchRouteEpNum, watchRouteEpId, watchRouteType, watchRouteServer, manualHindiServer, setManualHindiServer, resolveRouteServerSelection, getAvailableRouteServers]);

  // ── Server / language selection handlers ─────────────────────────────────
  const handleLangSelect = useCallback((mode) => {
    setLangMode(mode);
    setDubExpanded(false);

    if (mode === LANG_SUB) {
      useSubtype.setState({ subtype: 'sub' });
      setDubLanguage('sub');
      setActiveUIServer('Zoro');
      setSelectedServer(null); // auto Zoro
      syncWatchRoute('sub', 'Zoro');
    } else if (mode === LANG_DUB_EN) {
      useSubtype.setState({ subtype: 'dub' });
      setDubLanguage('english');
      setActiveUIServer('Zoro');
      setSelectedServer(null);
      syncWatchRoute('dub', 'Zoro');
    } else if (mode === LANG_DUB_HI) {
      useSubtype.setState({ subtype: 'dub' });
      setDubLanguage('hindi');
      const preferredHindi = getPreferredHindiServer(activeUIServer);
      setActiveUIServer(preferredHindi);
      setSelectedServer({ name: preferredHindi, type: 'aniflix' });
      setManualHindiServer(preferredHindi);
      syncWatchRoute('hindi', preferredHindi);
    }
    setProviderChanged(true);
  }, [activeUIServer, setDubLanguage, setSelectedServer, syncWatchRoute, getPreferredHindiServer, setManualHindiServer]);

  const handleServerSelect = useCallback((serverName) => {
    const server = UI_SERVERS.find((s) => s.name === serverName);
    if (!server) return;

    setActiveUIServer(serverName);

    if (server.type === 'zoro') {
      // Zoro: if currently Hindi, switch to English dub or sub
      let nextLang = langMode;
      if (langMode === LANG_DUB_HI) {
        nextLang = LANG_DUB_EN;
        setLangMode(LANG_DUB_EN);
        useSubtype.setState({ subtype: 'dub' });
        setDubLanguage('english');
      } else if (langMode === LANG_SUB) {
        setDubLanguage('sub');
      } else {
        setDubLanguage('english');
      }
      setSelectedServer(null); // random key selection
      toast.info('Switched to Zoro (English)');
      const nextType = nextLang === LANG_DUB_EN ? 'dub' : 'sub';
      syncWatchRoute(nextType, 'Zoro');
    } else if (server.type === 'animepahe') {
      const nextLang = langMode === LANG_SUB ? LANG_SUB : LANG_DUB_EN;
      setLangMode(nextLang);
      useSubtype.setState({ subtype: nextLang === LANG_SUB ? 'sub' : 'dub' });
      setDubLanguage(nextLang === LANG_SUB ? 'sub' : 'english');
      setSelectedServer({ name: 'AnimePahe', type: 'animepahe' });
      toast.info('Switched to Beru');
      syncWatchRoute(nextLang === LANG_SUB ? 'sub' : 'dub', 'AnimePahe');
    } else {
      // Aniflix server: force Hindi dub
      if (langMode !== LANG_DUB_HI) {
        setLangMode(LANG_DUB_HI);
        useSubtype.setState({ subtype: 'dub' });
      }
      setDubLanguage('hindi');
      setSelectedServer({ name: serverName, type: 'aniflix' });
      setManualHindiServer(serverName);
      toast.info(`Switched to ${serverName} (Hindi)`);
      syncWatchRoute('hindi', serverName);
    }
    setProviderChanged(true);
  }, [langMode, setDubLanguage, setSelectedServer, syncWatchRoute, setManualHindiServer]);

  const handleOptionClick = (option) => {
    setEplistType(option);
    localStorage.setItem('eplisttype', option.toString());
  };

  useEffect(() => {
    if (!onprovider) return;
    setdefaultProvider(onprovider);
    setProviderChanged(true);
  }, [onprovider]);

  const refreshEpisodes = async () => {
    setRefreshLoading(true);
    try {
      const title = data?.title?.english || data?.title?.romaji || "";
      const bundle = await fetchEpisodeBundle({
        anilistId: id,
        animeTitle: title,
        titles: [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean),
        forceRefresh: true,
      });
      if (bundle) {
        setBundle(id, bundle);
      }
      const { providers } = buildLegacyEpisodeProviders(bundle);
      setEpisodeData(providers);
      if (providers) {
        const { suboptions, dubLength } = ProvidersMap(providers);
        setSuboptions(suboptions);
        setDubcount(dubLength);
      }
      setRefreshLoading(false);
    } catch (error) {
      setRefreshLoading(false);
    }
  };

  const reversetoggle = () => {
    setCurrentPage(1);
    setCurrentEpisodes((prev) => [...prev].reverse());
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const isDubMode = langMode === LANG_DUB_EN || langMode === LANG_DUB_HI;
  const isHindiMode = langMode === LANG_DUB_HI;
  const isZoroActive = activeUIServer === 'Zoro';

  return (
    <div className={styles.episodelist}>
      {/* ── Episode list ──────────────────────────────────────────────────── */}
      <div className={styles.episodebottom}>
        {currentEpisodes?.length === 0 && !loading ? (
          <div className='text-center bg-[#18181b] py-2 rounded-lg'>No episodes found.</div>
        ) : (
          <>
            {loading ? (
              <div className="mt-4">
                <EpisodeSkeleton count={8} />
              </div>
            ) : (
              <>
                <div className={styles.episodetitle}>
                  <div className={styles.epleft}>
                    <h3 className={styles.epheading}>Episodes</h3>
                    <Tooltip content="Refresh Episodes">
                      <button className={styles.refresh} onClick={refreshEpisodes}>
                        {refreshloading ? (
                          <BrandSpinner size={22} />
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-[22px] h-[22px]">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                          </svg>
                        )}
                      </button>
                    </Tooltip>
                  </div>
                  <div className={styles.epright}>
                    {currentEpisodes?.length > itemsPerPage && (
                      <Select
                        label=""
                        aria-label="Episode Range"
                        placeholder="Episodes"
                        labelPlacement="outside"
                        selectedKeys={[currentPage.toString()]}
                        disallowEmptySelection={true}
                        classNames={{
                          base: "!m-0 !p-0",
                          mainWrapper: "p-0 m-0 h-[34px]",
                          trigger: "m-0 !min-h-[30px] w-[120px] pr-0",
                          listbox: "m-0 p-0",
                        }}
                        radius="sm"
                        onChange={(e) => setCurrentPage(parseInt(e.target.value))}
                      >
                        {Array.from({ length: Math.ceil(currentEpisodes?.length / itemsPerPage) }, (_, i) => i + 1).map((page) => {
                          const startIdx = (page - 1) * itemsPerPage + 1;
                          const endIdx = Math.min(page * itemsPerPage, currentEpisodes?.length);
                          return (
                            <SelectItem key={page} value={page}>
                              {`${startIdx}-${endIdx}`}
                            </SelectItem>
                          );
                        })}
                      </Select>
                    )}
                    {/* Sort / reverse */}
                    <span onClick={reversetoggle} className="cursor-pointer text-white/50 hover:text-white transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" />
                      </svg>
                    </span>
                    {/* Grid view */}
                    <span className={`cursor-pointer transition-colors ${eplisttype === 1 ? 'text-red-500' : 'text-white/50 hover:text-white'}`} onClick={() => handleOptionClick(1)}>
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                      </svg>
                    </span>
                    {/* Card view */}
                    <span className={`cursor-pointer transition-colors ${eplisttype === 2 ? 'text-red-500' : 'text-white/50 hover:text-white'}`} onClick={() => handleOptionClick(2)}>
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122" />
                      </svg>
                    </span>
                    {/* Number list view */}
                    <span className={`cursor-pointer transition-colors ${eplisttype === 3 ? 'text-red-500' : 'text-white/50 hover:text-white'}`} onClick={() => handleOptionClick(3)}>
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
                      </svg>
                    </span>
                  </div>
                </div>

                {/* Search bar */}
                <div className={styles.searchBar}>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 text-white/40 flex-shrink-0">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 15.803a7.5 7.5 0 0 0 10.607 0Z" />
                  </svg>
                  <input
                    type="text"
                    placeholder="Search Episode"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={styles.searchInput}
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery('')} className="text-white/40 hover:text-white/80 transition-colors flex-shrink-0">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>

                {/* Views */}
                {(() => {
                  const listSubtype = langMode === LANG_DUB_HI
                    ? 'hindi'
                    : langMode === LANG_SUB
                      ? 'sub'
                      : 'dub';
                  const displayEp = searchQuery.trim()
                    ? (currentEpisodes || []).filter(ep =>
                      ep.number?.toString().includes(searchQuery.trim()) ||
                      ep.title?.toLowerCase().includes(searchQuery.trim().toLowerCase())
                    )
                    : pagedEpisodes;
                  return (
                    <>
                      {eplisttype === 1 && (
                        <div className="mt-3">
                          <EpGridView
                            data={data}
                            epdata={displayEp}
                            defaultProvider={defaultProvider}
                            subtype={listSubtype}
                            epnum={activeEpisodeNumber}
                            onEpisodeSelect={handleEpisodeSelect}
                            autoScroll={false}
                          />
                        </div>
                      )}
                      {eplisttype === 2 && (
                        <div className="mt-3">
                          <EpImgContent
                            data={data}
                            epdata={displayEp}
                            defaultProvider={defaultProvider}
                            subtype={listSubtype}
                            epnum={activeEpisodeNumber}
                            compact={true}
                            onEpisodeSelect={handleEpisodeSelect}
                            autoScroll={false}
                          />
                        </div>
                      )}
                      {eplisttype === 3 && (
                        <div className={styles.epnumlist}>
                          <EpNumList
                            data={data}
                            epdata={displayEp}
                            defaultProvider={defaultProvider}
                            subtype={listSubtype}
                            epnum={activeEpisodeNumber}
                            onEpisodeSelect={handleEpisodeSelect}
                            autoScroll={false}
                          />
                        </div>
                      )}
                    </>
                  );
                })()}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default PlayerEpisodeList;
