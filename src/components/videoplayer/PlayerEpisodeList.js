"use client"
import React, { useDeferredValue, useEffect, useLayoutEffect, useState, useCallback, useRef, useMemo } from "react";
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
import { buildWatchUrl, isHindiServerName, normalizeServerName, normalizeWatchType, resolvePreferredWatchType } from '@/utils/watchUrl';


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
const ENGLISH_PRIMARY_SERVER = 'AniKoto';
const UI_SERVERS = [
  { name: 'Filemoon', alias: 'Igris', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#e68a00' },
  { name: 'Cloudio', alias: 'Tank', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#1a8fff' },
  { name: 'RpmShare', alias: 'Tusk', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#22c55e' },
  { name: ENGLISH_PRIMARY_SERVER, alias: 'Bellion', type: 'zoro', language: 'english', description: 'Sub/Dub (English), Multi quality', theme: '#ff0000' },
];

// Language modes
const LANG_SUB = 'sub';
const LANG_DUB_EN = 'dub-english';
const LANG_DUB_HI = 'dub-hindi';

function PlayerEpisodeList({ id, data, onprovider, setwatchepdata, epnum, initialAnizipEpisodes }) {
  const mappedInitialEpisodes = useMemo(() => {
    if (!initialAnizipEpisodes || !Array.isArray(initialAnizipEpisodes)) return null;

    const resolveTitle = (t) => {
      if (!t) return null;
      if (typeof t === 'string') return t;
      if (typeof t === 'number') return String(t);
      if (typeof t === 'object') {
        return t.en || t.english || t.romaji || t['x-jat'] || t.ja || t.jp || t.native || t.title || t.name || null;
      }
      return null;
    };

    return initialAnizipEpisodes.map((ep) => {
      const num = Number.parseInt(ep?.number || ep?.episode || ep?.ep, 10);
      const safeNum = Number.isFinite(num) ? num : (ep?.number || ep?.episode || ep?.ep);

      const resolvedTitle = resolveTitle(ep?.title) || ep?.name || `Episode ${safeNum}`;
      const titleString = typeof resolvedTitle === 'object' ? `Episode ${safeNum}` : String(resolvedTitle);

      const thumbnail = ep?.img || ep?.image || ep?.thumbnail || ep?.screenshot || "/default-banner.svg";
      const synopsis = ep?.overview || ep?.description || ep?.summary || "";
      const rating = typeof ep?.rating === "number" ? ep?.rating : Number.parseFloat(ep?.rating) || 0;
      const isFiller = ep?.filler ?? ep?.isFiller ?? false;

      return {
        number: safeNum,
        title: titleString,
        description: synopsis,
        img: thumbnail,
        rating: rating,
        isFiller: isFiller,
        isHindi: false,
        preferredWatchType: 'sub',
        id: null,
        episodeId: null,
      };
    });
  }, [initialAnizipEpisodes]);
  const subtypeScopeAnimeId = useStore(useSubtype, (state) => state.currentAnimeId);
  const storedSubtype = useStore(useSubtype, (state) => state.subtype);
  const setSubtypeStore = useSubtype((state) => state.setSubType);
  const subtype =
    subtypeScopeAnimeId && String(subtypeScopeAnimeId) === String(id)
      ? storedSubtype
      : 'sub';
  const serverScopeAnimeId = useServerConfig((state) => state.currentAnimeId);
  const {
    selectedServer: rawSelectedServer,
    setSelectedServer: setSelectedServerStore,
    setDubLanguage: setDubLanguageStore,
    manualHindiServer: rawManualHindiServer,
    setManualHindiServer: setManualHindiServerStore,
    clearManualHindiServer: clearManualHindiServerStore,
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
  const isScopedToCurrentAnime =
    serverScopeAnimeId && String(serverScopeAnimeId) === String(id);
  const setSubtype = useCallback((nextSubtype) => {
    setSubtypeStore(nextSubtype, id);
  }, [id, setSubtypeStore]);
  const setSelectedServer = useCallback((nextServer) => {
    setSelectedServerStore(nextServer, id);
  }, [id, setSelectedServerStore]);
  const setDubLanguage = useCallback((nextLanguage) => {
    setDubLanguageStore(nextLanguage, id);
  }, [id, setDubLanguageStore]);
  const setManualHindiServer = useCallback((nextServerName) => {
    setManualHindiServerStore(nextServerName, id);
  }, [id, setManualHindiServerStore]);
  const clearManualHindiServer = useCallback(() => {
    clearManualHindiServerStore();
  }, [clearManualHindiServerStore]);
  const selectedServer = isScopedToCurrentAnime ? rawSelectedServer : null;
  const manualHindiServer = isScopedToCurrentAnime ? rawManualHindiServer : null;
  const activeEpisodeNumber = Number.parseInt(
    isRouteForCurrentAnime && watchRouteEpNum ? watchRouteEpNum : epnum,
    10,
  ) || 1;

  const { animeId: storedAnimeId, episodes: storedEpisodes, setEpisodes: setStoredEpisodes } = useEpisodeStore();
  const hasRefreshedRef = useRef(null); // Track if background refresh has run for current ID
  const hydratedEpisodesRef = useRef(null); // Prevent hydrating the same cached payload in a loop
  // Core state
  const [loading, setloading] = useState(
    !(storedAnimeId === String(id) && storedEpisodes) && !mappedInitialEpisodes
  );
  const [providerChanged, setProviderChanged] = useState(false);
  const [refreshloading, setRefreshLoading] = useState(false);
  const [eplisttype, setEplistType] = useState(2); // 1=grid, 2=card, 3=number
  const [searchQuery, setSearchQuery] = useState('');
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 35;
  // HIN | ALL | ENG episode language filter
  const [epLangFilter, setEpLangFilter] = useState('all'); // 'hin' | 'all' | 'eng'
  const langFilterBtnRefs = useRef([null, null, null]);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0 });
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const normalizedSearchQuery = deferredSearchQuery.trim().toLowerCase();

  // Zoro episode data
  const [episodeData, setEpisodeData] = useState(null);
  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);

  const bundle = useEpisodeBundleStore((state) => state.bundle);
  const bundleAnilistId = useEpisodeBundleStore((state) => state.anilistId);
  const bundleStoreLoading = useEpisodeBundleStore((state) => state.loading);
  const setBundle = useEpisodeBundleStore((state) => state.setBundle);
  // Normalize IDs for comparison (handles numeric vs string, and 'a'-prefixed aniflix IDs)
  const isBundleValid = useMemo(() => {
    if (!bundleAnilistId) return false;
    const bid = String(bundleAnilistId).replace(/^a/, '');
    const aid = String(id || '').replace(/^a/, '');
    return bid === aid;
  }, [bundleAnilistId, id]);
  const bundleEpisode = useMemo(
    () => isBundleValid ? getBundleEpisode(bundle, activeEpisodeNumber) : null,
    [bundle, activeEpisodeNumber, isBundleValid],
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
        img: ep?.thumbnail_miruro || ep?.thumbnail_anizip || ep?.thumbnail_tvdb || ep?.thumbnail_default || ep?.thumbnail || null,
        rating: ep?.rating || null,
        isFiller: ep?.is_filler === true,
        isHindi: Array.isArray(ep?.servers?.hindi) && ep.servers.hindi.length > 0,
        isEng: (Array.isArray(ep?.servers?.eng) && ep.servers.eng.length > 0) || (Array.isArray(ep?.servers?.jap) && ep.servers.jap.length > 0),
        airedAt: ep?.aired_at || null,
        preferredWatchType: resolvePreferredWatchType({
          hasHindi: Array.isArray(ep?.servers?.hindi) && ep.servers.hindi.length > 0,
          hasEnglish: Array.isArray(ep?.servers?.eng) && ep.servers.eng.length > 0,
          hasJapanese: Array.isArray(ep?.servers?.jap) && ep.servers.jap.length > 0,
        }),
        id: ep?.zoro_episode_id || null,
        episodeId: ep?.zoro_episode_id || null,
      };
    });
  }, [bundle, id]);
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
    return list.some((entry) => normalizeServerName(entry.server_name || entry.server_alias || entry.name) === ENGLISH_PRIMARY_SERVER);
  }, [bundleEpisode]);
  const bundleRouteServers = useMemo(() => {
    const byName = new Map();
    const addServers = (entries = [], type = 'sub') => {
      for (const entry of entries || []) {
        const name = entry?.server_name || entry?.server_alias || entry?.name;
        if (!name) continue;
        const alias = entry?.server_alias || name;
        const canonicalName = normalizeServerName(name) || name;
        const canonicalAlias = normalizeServerName(alias) || alias;
        const value = {
          name: canonicalName,
          alias: canonicalAlias,
          type,
        };
        byName.set(canonicalName, value);
        byName.set(canonicalAlias, value);
      }
    };

    addServers(bundleEpisode?.servers?.hindi, 'hindi');
    addServers(bundleEpisode?.servers?.eng, 'dub');
    addServers(bundleEpisode?.servers?.jap, 'sub');
    return byName;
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
    isAniflixOnlyInit ? 'Filemoon' : ENGLISH_PRIMARY_SERVER,
  );
  // Whether the Dub dropdown is expanded to show English/Hindi choice
  const [dubExpanded, setDubExpanded] = useState(false);
  const setLangModeSafely = useCallback((nextMode) => {
    setLangMode((current) => (current === nextMode ? current : nextMode));
  }, []);
  const setActiveUIServerSafely = useCallback((nextServer) => {
    setActiveUIServer((current) => (current === nextServer ? current : nextServer));
  }, []);
  const activeServerDefinition = useMemo(
    () => UI_SERVERS.find((server) => server.name === activeUIServer) || null,
    [activeUIServer],
  );
  const themeColor = useMemo(() => {
    return activeServerDefinition?.theme || '#ff0000';
  }, [activeServerDefinition]);
  const isEnglishAniflixActive = activeServerDefinition?.type === 'aniflix' && activeServerDefinition?.language === 'english';

  // Derive which servers are available based on language mode
  const availableServers = useMemo(() => {
    return UI_SERVERS.filter((s) => {
      if (!enabledServerNames.has(s.name)) return false;
      if (s.type === 'zoro') {
        return bundleEpisode ? bundleHasZoro : true;
      }
      if (s.type === 'aniflix') {
        if (s.language === 'hindi') {
          if (langMode !== LANG_DUB_HI) return false;
          if (!bundleEpisode) return true;
          return hindiServerNames.has(s.name);
        }
        return true;
      }
      return false;
    });
  }, [bundleEpisode, bundleHasZoro, enabledServerNames, langMode, hindiServerNames]);
  const preferredEnglishServer = useMemo(() => {
    if (availableServers.some((server) => server.type === 'zoro')) {
      return ENGLISH_PRIMARY_SERVER;
    }
    if (enabledServerNames.has(ENGLISH_PRIMARY_SERVER)) {
      return ENGLISH_PRIMARY_SERVER;
    }
    if (bundleEpisode?.servers) {
      const engList = bundleEpisode.servers.eng || [];
      const japList = bundleEpisode.servers.jap || [];
      const firstEng = engList.find(s => s.server_name || s.server_alias);
      if (firstEng) return firstEng.server_name || firstEng.server_alias;
      const firstJap = japList.find(s => s.server_name || s.server_alias);
      if (firstJap) return firstJap.server_name || firstJap.server_alias;
    }
    return 'Zenith';
  }, [availableServers, enabledServerNames, bundleEpisode]);
  useEffect(() => {
    if (isAniflixOnlyInit || langMode === LANG_DUB_HI) return;
    if (availableServers.some((server) => server.name === activeUIServer)) return;
    setActiveUIServerSafely(preferredEnglishServer);
  }, [activeUIServer, availableServers, isAniflixOnlyInit, langMode, preferredEnglishServer, setActiveUIServerSafely]);
  useEffect(() => {
    if (!selectedServer?.type) return;

    if (selectedServer.type === 'zoro' && !availableServers.some((server) => server.type === 'zoro')) {
      setSelectedServer(null);
      setDubLanguage('sub');
      setSubtype('sub');
    }
  }, [availableServers, selectedServer, setDubLanguage, setSelectedServer, setSubtype]);
  const getAvailableRouteServers = useCallback((type) => {
    const staticServers = UI_SERVERS.filter((server) => {
      if (!enabledServerNames.has(server.name)) return false;
      if (type === 'hindi') return server.type === 'aniflix' && server.language === 'hindi';
      return server.type === 'zoro' || (server.type === 'aniflix' && server.language === 'english');
    }).map((server) => server.name);
    const bundleServers = [];
    for (const server of bundleRouteServers.values()) {
      if (server.type === type && !bundleServers.includes(server.name)) {
        bundleServers.push(server.name);
      }
    }
    return [...staticServers, ...bundleServers];
  }, [bundleRouteServers, enabledServerNames]);
  const getPreferredHindiServer = useCallback((candidate = null) => {
    const resolvedCandidate =
      candidate && candidate !== ENGLISH_PRIMARY_SERVER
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
    if (canonical) {
      const bundleServer = bundleRouteServers.get(canonical);
      if (bundleServer && bundleServer.type === type) {
        return bundleServer.name;
      }
      const candidateServer = UI_SERVERS.find((server) => server.name === canonical);
      if (candidateServer && enabledServerNames.has(candidateServer.name)) {
        return candidateServer.name;
      }
    }
    return preferredEnglishServer;
  }, [bundleRouteServers, enabledServerNames, getPreferredHindiServer, preferredEnglishServer]);

  // ── Initialise language mode based on subtype store ───────────────────────
  // ── Initialise language mode based on route ──────────────────────────────
  useEffect(() => {
    if (!isRouteForCurrentAnime) return;

    // Derive locally to avoid circular dependencies with UI-state useMemo/useCallback
    const routeServerCanonical = normalizeServerName(watchRouteServer) || watchRouteServer;
    const routeHindi = watchRouteType === 'hindi' ? (isHindiServerName(routeServerCanonical) ? routeServerCanonical : null) : null;
    const firstHindiAvailable = hindiServerNames.size ? Array.from(hindiServerNames)[0] : 'Filemoon';
    const preferredHindi = routeHindi || normalizedManualHindi || firstHindiAvailable;
    const preferredEnglish = (routeServerCanonical && UI_SERVERS.some(s => s.name === routeServerCanonical && enabledServerNames.has(s.name)))
      ? routeServerCanonical
      : preferredEnglishServer;

    if (isAniflixOnlyInit) {
      if (langMode !== LANG_DUB_HI) {
        setLangModeSafely(LANG_DUB_HI);
      }
      if (activeUIServer !== preferredHindi) {
        setActiveUIServerSafely(preferredHindi);
      }
      return;
    }

    if (watchRouteType === 'hindi') {
      const targetHindiServer = preferredHindi || 'Filemoon';
      if (langMode !== LANG_DUB_HI) {
        setLangModeSafely(LANG_DUB_HI);
      }
      if (activeUIServer !== targetHindiServer) {
        setActiveUIServerSafely(targetHindiServer);
      }
      return;
    }

    if (watchRouteType === 'dub') {
      if (langMode !== LANG_DUB_EN) {
        setLangModeSafely(LANG_DUB_EN);
      }
      if (activeUIServer !== preferredEnglish) {
        setActiveUIServerSafely(preferredEnglish);
      }
      return;
    }

    if (langMode !== LANG_SUB) {
      setLangModeSafely(LANG_SUB);
    }
    if (activeUIServer !== preferredEnglish) {
      setActiveUIServerSafely(preferredEnglish);
    }
  }, [
    activeUIServer,
    isRouteForCurrentAnime,
    langMode,
    watchRouteType,
    watchRouteServer,
    isAniflixOnlyInit,
    hindiServerNames,
    normalizedManualHindi,
    enabledServerNames,
    preferredEnglishServer,
    setLangModeSafely,
    setActiveUIServerSafely,
  ]);

  // ── Pagination ─────────────────────────────────────────────────────────────
  // Apply HIN|ALL|ENG filter on top of currentEpisodes
  const langFilteredEpisodes = useMemo(() => {
    const episodes = currentEpisodes || [];
    if (epLangFilter === 'hin') {
      return episodes.filter((ep) => ep?.isHindi === true);
    }
    if (epLangFilter === 'eng') {
      return episodes.filter((ep) => {
        if (ep?.isEng !== undefined) return ep.isEng === true;
        return ep?.isHindi !== true;
      }).map(ep => ({ ...ep, isHindi: false, showEngBadge: true }));
    }
    return episodes;
  }, [currentEpisodes, epLangFilter]);

  const filteredEpisodes = useMemo(() => {
    const episodes = langFilteredEpisodes;
    if (!normalizedSearchQuery) {
      return episodes;
    }

    return episodes.filter((episode) => {
      const episodeNumber = episode?.number?.toString() || '';
      const episodeTitle = episode?.title?.toLowerCase() || '';
      return episodeNumber.includes(normalizedSearchQuery) || episodeTitle.includes(normalizedSearchQuery);
    });
  }, [langFilteredEpisodes, normalizedSearchQuery]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(filteredEpisodes.length / itemsPerPage)),
    [filteredEpisodes.length],
  );

  const pagedEpisodes = useMemo(() => {
    const safePage = Math.min(Math.max(parseInt(currentPage, 10) || 1, 1), totalPages);
    const startIndex = (safePage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredEpisodes.slice(startIndex, endIndex);
  }, [currentPage, filteredEpisodes, totalPages]);

  useEffect(() => {
    if (normalizedSearchQuery) return;
    if (activeEpisodeNumber) {
      const calculatedPage = Math.ceil(activeEpisodeNumber / itemsPerPage);
      setCurrentPage(calculatedPage <= 0 ? 1 : calculatedPage);
    }
  }, [activeEpisodeNumber, normalizedSearchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [normalizedSearchQuery]);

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
      if (hasRefreshedRef.current === `${id}:${activeEpisodeNumber}`) return; // Prevent infinite loop of background refreshes
    }

    // 1b. Bundle store already has valid data for this anime — skip the network fetch
    if (isBundleValid && bundle?.anime?.episodes?.length && !bundleStoreLoading) {
      setloading(false);
      return;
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
        // Wrap in provider shape expected by the derive-episodes effec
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
      hasRefreshedRef.current = `${id}:${activeEpisodeNumber}`; // Mark as refreshing/refreshed
      try {
        const title = data?.title?.english || data?.title?.romaji || "";
        const bundle = await fetchEpisodeBundle({
          anilistId: id,
          animeTitle: title,
          titles: [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean),
          malId: data?.idMal || null,
          episodeNumber: activeEpisodeNumber,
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
            setSubtype(suboptions?.[0] || 'sub');
          }
        }
        setloading(false);
      } catch (error) {
        console.log(error);
        setloading(false);
      }
    };
    fetchepisodes();
  }, [id, data, activeEpisodeNumber, storedAnimeId, storedEpisodes, setStoredEpisodes, setBundle, setSubtype, subtype, isBundleValid, bundle, bundleStoreLoading]);

  // ── Derive episodes shown based on langMode ───────────────────────────────
  useEffect(() => {
    if (Array.isArray(bundleEpisodeList) && bundleEpisodeList.length > 0) {
      setwatchepdata(bundleEpisodeList);
      setCurrentEpisodes(bundleEpisodeList);
      setProviderChanged(false);
      return;
    }
    if (!Array.isArray(episodeData) || episodeData.length === 0) {
      if (Array.isArray(mappedInitialEpisodes) && mappedInitialEpisodes.length > 0 && (!currentEpisodes || currentEpisodes.length === 0)) {
        setwatchepdata(mappedInitialEpisodes);
        setCurrentEpisodes(mappedInitialEpisodes);
      }
      return;
    }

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
    if (langMode === LANG_DUB_HI) return 'hindi';
    if (isEnglishAniflixActive) {
      return langMode === LANG_SUB ? 'sub' : 'dub';
    }
    if (!providerChanged && episode?.preferredWatchType) {
      return episode.preferredWatchType;
    }
    const hasZoroId = Boolean(episode?.id || episode?.episodeId);
    if (langMode === LANG_DUB_EN) {
      return !hasZoroId && episode?.isHindi ? 'hindi' : 'dub';
    }
    return !hasZoroId && episode?.isHindi ? 'hindi' : 'sub';
  }, [isEnglishAniflixActive, langMode, providerChanged]);

  const buildEpisodeUrl = useCallback((episodeNumber, episodeId) => {
    const episode = (currentEpisodes || []).find((entry) => entry.number === parseInt(episodeNumber, 10));
    const routeType = resolveRouteType(episode);
    const routeServer = resolveRouteServerSelection(routeType, activeUIServer);

    return buildWatchUrl({
      animeId: id,
      episodeNumber,
      type: routeType,
      server: routeServer,
      episode,
    });
  }, [activeUIServer, currentEpisodes, id, resolveRouteType, resolveRouteServerSelection]);

  const syncWatchRoute = useCallback((nextType, nextServer, options = {}) => {
    const shouldNavigate = options.navigate !== false;
    if (!currentEpisodes?.length) return;
    const resolvedServer = resolveRouteServerSelection(nextType, nextServer ?? activeUIServer);
    const currentRouteServer = normalizeServerName(watchRouteServer) || watchRouteServer || null;
    const normalizedNextType = normalizeWatchType(nextType) || 'sub';
    const routeAlreadySynced =
      isRouteForCurrentAnime &&
      String(watchRouteEpNum || activeEpisodeNumber) === String(activeEpisodeNumber) &&
      (watchRouteEpId ?? null) === null &&
      watchRouteType === normalizedNextType &&
      currentRouteServer === resolvedServer;
    const episode = currentEpisodes.find((entry) => entry.number === activeEpisodeNumber);
    const targetUrl = buildWatchUrl({
      animeId: id,
      episodeNumber: activeEpisodeNumber,
      type: normalizedNextType,
      server: resolvedServer,
      episode,
    });

    if (!routeAlreadySynced) {
      setWatchRoute({
        animeId: id,
        epNum: String(activeEpisodeNumber),
        epId: null,
        type: normalizedNextType,
        server: resolvedServer,
        availableServers: getAvailableRouteServers(normalizedNextType),
      });
    }

    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (shouldNavigate && currentUrl !== targetUrl) {
        navigate(targetUrl, { shallow: true });
      }
    }
  }, [activeEpisodeNumber, activeUIServer, currentEpisodes, getAvailableRouteServers, id, isRouteForCurrentAnime, navigate, resolveRouteServerSelection, setWatchRoute, watchRouteEpId, watchRouteEpNum, watchRouteServer, watchRouteType]);

  // Keep watch route in sync if an external control picked a specific server.
  useEffect(() => {
    if (!isRouteForCurrentAnime) return;
    if (!selectedServer?.name) return;
    const canonical = normalizeServerName(selectedServer.name) || selectedServer.name;
    const routeServer = normalizeServerName(watchRouteServer) || watchRouteServer;
    if (selectedServer?.type === 'miruro') {
      const bundleServer = bundleRouteServers.get(canonical);
      const nextType =
        selectedServer.language === 'hindi' ? 'hindi' :
          selectedServer.language === 'sub' ? 'sub' :
            selectedServer.language === 'english' ? 'dub' :
              routeServer === canonical && watchRouteType ? watchRouteType :
                bundleServer?.type || 'sub';
      if (watchRouteType !== nextType || routeServer !== canonical) {
        syncWatchRoute(nextType, canonical, { navigate: false });
      }
      return;
    }

    if (selectedServer?.type === 'aniflix') {
      const nextType = isHindiServerName(canonical)
        ? 'hindi'
        : (langMode === LANG_SUB ? 'sub' : 'dub');
      if (watchRouteType !== nextType || routeServer !== canonical) {
        syncWatchRoute(nextType, canonical, { navigate: false });
      }
      return;
    }


  }, [activeUIServer, bundleRouteServers, isRouteForCurrentAnime, langMode, selectedServer, setActiveUIServerSafely, syncWatchRoute, watchRouteServer, watchRouteType]);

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

    } else if (selectedServer?.type === 'aniflix') {
      // Avoid stale Hindi selection leaking into non-Hindi episode clicks.
      setSelectedServer(null);
    }

    const targetUrl = href || buildWatchUrl({
      animeId: id,
      episodeNumber,
      type: routeType,
      server: routeServer,
      episode,
    });

    setWatchRoute({
      animeId: id,
      epNum: String(episodeNumber),
      epId: null,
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

  // ── Server / language selection handlers ─────────────────────────────────
  const handleLangSelect = useCallback((mode) => {
    setLangModeSafely(mode);
    setDubExpanded(false);

    if (mode === LANG_SUB) {
      setSubtype('sub');
      setDubLanguage('sub');
      setActiveUIServerSafely(preferredEnglishServer);
      setSelectedServer(null); // auto preferred English server
      clearManualHindiServer();
      syncWatchRoute('sub', preferredEnglishServer);
    } else if (mode === LANG_DUB_EN) {
      setSubtype('dub');
      setDubLanguage('english');
      setActiveUIServerSafely(preferredEnglishServer);
      setSelectedServer(null);
      clearManualHindiServer();
      syncWatchRoute('dub', preferredEnglishServer);
    } else if (mode === LANG_DUB_HI) {
      setSubtype('dub');
      setDubLanguage('hindi');
      const preferredHindi = getPreferredHindiServer(activeUIServer);
      setActiveUIServerSafely(preferredHindi);
      setSelectedServer({ name: preferredHindi, type: 'aniflix' });
      setManualHindiServer(preferredHindi);
      syncWatchRoute('hindi', preferredHindi);
    }
    setProviderChanged(true);
  }, [activeUIServer, clearManualHindiServer, getPreferredHindiServer, preferredEnglishServer, setActiveUIServerSafely, setDubLanguage, setLangModeSafely, setSelectedServer, setSubtype, syncWatchRoute, setManualHindiServer]);

  const handleServerSelect = useCallback((serverName) => {
    const server = UI_SERVERS.find((s) => s.name === serverName);
    if (!server) return;

    setActiveUIServerSafely(serverName);

    if (server.type === 'zoro') {
      // Bellion should default to English dub; the player can fall back to sub if needed.
      const nextLang = LANG_DUB_EN;
      setLangModeSafely(nextLang);
      setSubtype('dub');
      setDubLanguage('english');
      setSelectedServer(null); // random key selection
      clearManualHindiServer();
      toast.info('Switched to Bellion');
      syncWatchRoute('dub', ENGLISH_PRIMARY_SERVER);

    } else {
      // Aniflix server
      if (server.language === 'english') {
        const nextLang = langMode === LANG_SUB ? LANG_SUB : LANG_DUB_EN;
        setLangModeSafely(nextLang);
        setSubtype(nextLang === LANG_SUB ? 'sub' : 'dub');
        setDubLanguage(nextLang === LANG_SUB ? 'sub' : 'english');
        setSelectedServer({ name: serverName, type: 'aniflix' });
        clearManualHindiServer();
        toast.info(`Switched to ${serverName}`);
        syncWatchRoute(nextLang === LANG_SUB ? 'sub' : 'dub', serverName);
      } else {
        if (langMode !== LANG_DUB_HI) {
          setLangModeSafely(LANG_DUB_HI);
          setSubtype('dub');
        }
        setDubLanguage('hindi');
        setSelectedServer({ name: serverName, type: 'aniflix' });
        setManualHindiServer(serverName);
        toast.info(`Switched to ${serverName} (Hindi)`);
        syncWatchRoute('hindi', serverName);
      }
    }
    setProviderChanged(true);
  }, [clearManualHindiServer, langMode, setActiveUIServerSafely, setDubLanguage, setLangModeSafely, setSelectedServer, setSubtype, syncWatchRoute, setManualHindiServer]);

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
        malId: data?.idMal || null,
        episodeNumber: activeEpisodeNumber,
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

  // ── Lang filter pill positioning ─────────────────────────────────────────
  const LANG_FILTERS = useMemo(() => [
    { id: 'hin', label: 'HIN' },
    { id: 'all', label: 'ALL' },
    { id: 'eng', label: 'ENG' },
  ], []);

  // Only show filter when episodes are loaded and at least one Hindi ep exists
  const hasHindiEps = useMemo(
    () => Array.isArray(currentEpisodes) && currentEpisodes.some((ep) => ep?.isHindi === true),
    [currentEpisodes]
  );

  // Measure pill position synchronously before paint (no initial flash)
  useLayoutEffect(() => {
    if (!hasHindiEps) return;

    let timerId = null;

    const measure = () => {
      const idx = LANG_FILTERS.findIndex((f) => f.id === epLangFilter);
      const btn = langFilterBtnRefs.current[idx];
      if (btn && btn.offsetWidth > 0) {
        setPillStyle((prev) => {
          if (prev.left === btn.offsetLeft && prev.width === btn.offsetWidth) {
            return prev;
          }
          return { left: btn.offsetLeft, width: btn.offsetWidth };
        });
      } else {
        // Fallback if layout hasn't fully computed yet
        timerId = setTimeout(() => {
          const fallbackBtn = langFilterBtnRefs.current[idx];
          if (fallbackBtn) {
            setPillStyle((prev) => {
              if (prev.left === fallbackBtn.offsetLeft && prev.width === fallbackBtn.offsetWidth) {
                return prev;
              }
              return { left: fallbackBtn.offsetLeft, width: fallbackBtn.offsetWidth };
            });
          }
        }, 50);
      }
    };

    measure();

    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, [epLangFilter, LANG_FILTERS, hasHindiEps, currentEpisodes]);

  const handleLangFilterChange = useCallback((newFilter) => {
    setEpLangFilter(newFilter);
    setCurrentPage(1);

    if (newFilter === 'eng' && langMode === LANG_DUB_HI) {
      setLangModeSafely(LANG_DUB_EN);
      setSubtype('dub');
      setDubLanguage('english');
      clearManualHindiServer();
      syncWatchRoute('dub', preferredEnglishServer);
    } else if (newFilter === 'hin' && (langMode === LANG_DUB_EN || langMode === LANG_SUB)) {
      setLangModeSafely(LANG_DUB_HI);
      setSubtype('dub');
      setDubLanguage('hindi');
      const preferredHindi = getPreferredHindiServer(activeUIServer);
      setActiveUIServerSafely(preferredHindi);
      setSelectedServer({ name: preferredHindi, type: 'aniflix' });
      setManualHindiServer(preferredHindi);
      syncWatchRoute('hindi', preferredHindi);
    }
  }, [activeUIServer, clearManualHindiServer, getPreferredHindiServer, langMode, preferredEnglishServer, setActiveUIServerSafely, setDubLanguage, setLangModeSafely, setSelectedServer, setSubtype, syncWatchRoute, setManualHindiServer]);

  // ── Render ────────────────────────────────────────────────────────────────

  const isDubMode = langMode === LANG_DUB_EN || langMode === LANG_DUB_HI;
  const isHindiMode = langMode === LANG_DUB_HI;
  const isZoroActive = activeUIServer === ENGLISH_PRIMARY_SERVER;

  return (
    <div className={`${styles.episodelist} pt-2`} style={{ '--server-theme': themeColor }}>
      {/* ── Episode list ──────────────────────────────────────────────────── */}
      <div className={styles.episodebottom}>
        {currentEpisodes?.length === 0 && !loading ? (
          <div className='text-center bg-[#0d0d0d] py-2 rounded-lg'>No episodes found.</div>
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
                    <h3 className={styles.epheading}>Eps</h3>
                    <Tooltip content="Refresh Episodes">
                      <button className={styles.refresh} onClick={refreshEpisodes}>
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-[22px] h-[22px] ${refreshloading ? 'animate-spin' : ''}`}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                        </svg>
                      </button>
                    </Tooltip>
                  </div>
                  <div className={styles.epright}>
                    {filteredEpisodes.length > itemsPerPage && (
                      <Select
                        label=""
                        aria-label="Episode Range"
                        placeholder="Eps"
                        labelPlacement="outside"
                        selectedKeys={[currentPage.toString()]}
                        disallowEmptySelection={true}
                        classNames={{
                          base: "!m-0 !p-0 w-[92px] sm:w-[115px] min-w-[92px]",
                          mainWrapper: "p-0 m-0 h-[28px]",
                          trigger: "m-0 !min-h-[28px] h-[28px] px-2.5 bg-[#1a1a1a]/60 hover:bg-[#222]/80 border border-white/10 rounded-xl transition-all duration-200 backdrop-blur-md text-white shadow-sm",
                          listbox: "m-0 p-1 bg-transparent text-white",
                          popoverContent: "bg-[#0c0c0e]/85 backdrop-blur-xl border border-white/10 shadow-2xl rounded-xl text-white",
                          value: "text-white text-xs font-semibold pl-0",
                        }}
                        radius="sm"
                        onChange={(e) => setCurrentPage(parseInt(e.target.value))}
                      >
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                          const startIdx = (page - 1) * itemsPerPage + 1;
                          const endIdx = Math.min(page * itemsPerPage, filteredEpisodes.length);
                          return (
                            <SelectItem key={page} value={page} className="text-white hover:bg-white/10 focus:bg-white/10 data-[selected=true]:bg-white/15 data-[selected=true]:text-white rounded-lg">
                              {`${startIdx}-${endIdx}`}
                            </SelectItem>
                          );
                        })}
                      </Select>
                    )}
                    {/* Lang filter — compact cycle button for all screen sizes */}
                    {hasHindiEps && (
                      <button
                        type="button"
                        className={styles.mobileFilterBtn}
                        onClick={() => {
                          const cycle = { hin: 'all', all: 'eng', eng: 'hin' };
                          handleLangFilterChange(cycle[epLangFilter]);
                        }}
                        title="Filter by language"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" style={{ width: '11px', height: '11px', flexShrink: 0 }}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" />
                        </svg>
                        {epLangFilter.toUpperCase()}
                      </button>
                    )}


                    {/* Search Toggle */}
                    <button
                      className="flex items-center justify-center text-white/70 hover:text-white"
                      onClick={() => setShowMobileSearch(!showMobileSearch)}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                      </svg>
                    </button>

                    {/* Sort / reverse */}
                    <span onClick={reversetoggle} className="cursor-pointer text-white/50 hover:text-white transition-colors flex items-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" />
                      </svg>
                    </span>
                    {/* Grid view */}
                    <span className={`cursor-pointer transition-colors flex items-center ${eplisttype === 1 ? 'text-red-500' : 'text-white/50 hover:text-white'}`} onClick={() => handleOptionClick(1)}>
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                      </svg>
                    </span>
                    {/* Card view */}
                    <span className={`cursor-pointer transition-colors flex items-center ${eplisttype === 2 ? 'text-red-500' : 'text-white/50 hover:text-white'}`} onClick={() => handleOptionClick(2)}>
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122" />
                      </svg>
                    </span>
                    {/* Number list view */}
                    <span className={`cursor-pointer transition-colors flex items-center ${eplisttype === 3 ? 'text-red-500' : 'text-white/50 hover:text-white'}`} onClick={() => handleOptionClick(3)}>
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
                      </svg>
                    </span>

                  </div>{/* end epright */}
                </div>{/* end episodetitle */}

                {/* Full Width Search Bar */}
                {showMobileSearch && (
                  <div className="flex w-full px-2 mt-4 mb-4 animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="relative w-full">
                      <svg className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                      <input
                        type="text"
                        autoFocus
                        placeholder="Search Episode..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="bg-[#1a1a1a] border border-white/10 rounded-xl pl-11 pr-12 py-3 text-sm text-white focus:outline-none focus:ring-1 focus:ring-white/30 w-full"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                        {searchQuery && (
                          <button
                            onClick={() => setSearchQuery("")}
                            className="p-1 text-white/40 hover:text-white"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          </button>
                        )}
                        <button
                          onClick={() => setShowMobileSearch(false)}
                          className="p-1 text-white/40 hover:text-white bg-white/5 rounded-md"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Views */}
                {(() => {
                  const listSubtype = langMode === LANG_DUB_HI
                    ? 'hindi'
                    : langMode === LANG_SUB
                      ? 'sub'
                      : 'dub';
                  const displayEp = pagedEpisodes;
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
