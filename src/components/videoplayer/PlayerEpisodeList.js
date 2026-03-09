"use client"
import React, { useEffect, useState, useCallback, useRef } from "react";
import styles from '../../styles/PlayerEpisodeList.module.css'
import { getEpisodes } from "@/actions/episode";
import { ProvidersMap } from "@/utils/EpisodeFunctions";
import { useRouter } from 'next-nprogress-bar';
import EpImgContent from "../Episodelists/EpImgContent";
import EpNumList from "../Episodelists/EpNumList";
import EpGridView from "../Episodelists/EpGridView";
import { Select, SelectItem, Tooltip } from "@nextui-org/react";
import Skeleton from "react-loading-skeleton";
import { EpisodeSkeleton } from "../Episodesection";
import { useSubtype, useServerConfig, useWatchRoute, useEpisodeStore } from '@/lib/store';
import { useClientRouter } from '@/lib/clientRouter';
import { useStore } from 'zustand';
import { getAniflixDataClient, findAniflixMatchByAnilistId, findAniflixMatchByName } from '@/utils/aniflixFetcher';
import { toast } from 'sonner';
import { buildWatchUrl } from '@/utils/watchUrl';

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
 * Availability depends on aniflixMatch — if no Aniflix match, only Zoro shown.
 */

// UI server definitions
const UI_SERVERS = [
  { name: 'Filemoon', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#e68a00' },
  { name: 'Cloudio', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#1a8fff' },
  { name: 'RpmShare', type: 'aniflix', language: 'hindi', description: 'Dub, Hindi', theme: '#22c55e' },
  { name: 'Zoro', type: 'zoro', language: 'english', description: 'Sub/Dub (English), Multi quality', theme: '#ff0000' },
];

// Language modes
const LANG_SUB = 'sub';
const LANG_DUB_EN = 'dub-english';
const LANG_DUB_HI = 'dub-hindi';

function PlayerEpisodeList({ id, data, onprovider, setwatchepdata, epnum }) {
  const subtype = useStore(useSubtype, (state) => state.subtype);
  const { selectedServer, setSelectedServer } = useServerConfig();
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
  // Core state
  const [loading, setloading] = useState(!(storedAnimeId === String(id) && storedEpisodes));
  const [providerChanged, setProviderChanged] = useState(false);
  const [refreshloading, setRefreshLoading] = useState(false);
  const [eplisttype, setEplistType] = useState(2); // 1=grid, 2=card, 3=number
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [filteredEp, setFilteredEp] = useState([]);
  const itemsPerPage = 35;

  // Zoro episode data
  const [episodeData, setEpisodeData] = useState(null);
  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);

  // Aniflix match
  const [aniflixMatch, setAniflixMatch] = useState(null);
  const [aniflixLoading, setAniflixLoading] = useState(true);

  // Language/server UI state
  // For aniflix-only, always start in Hindi dub mode
  const isAniflixOnlyInit = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
  // langMode: 'sub' | 'dub-english' | 'dub-hindi'
  const [langMode, setLangMode] = useState(isAniflixOnlyInit ? LANG_DUB_HI : LANG_SUB);
  // activeServer: one of UI_SERVERS.name, or null (auto)
  const [activeUIServer, setActiveUIServer] = useState(isAniflixOnlyInit ? 'Filemoon' : 'Zoro');
  // Whether the Dub dropdown is expanded to show English/Hindi choice
  const [dubExpanded, setDubExpanded] = useState(false);

  // Derive which servers are available based on language mode
  const availableServers = UI_SERVERS.filter((s) => {
    // Always include Zoro server
    if (s.type === 'zoro') return true;
    // Show Aniflix servers whenever Hindi mode is active, regardless of match status
    // (This ensures UI shows them so user can select them)
    if (langMode === LANG_DUB_HI) return true;
    return false;
  });

  // ── Fetch Aniflix match ────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const fetchMatch = async () => {
      setAniflixLoading(true);
      try {
        // For aniflix-only anime, the data IS the aniflix match — use _aniflixData
        const isAniflixOnly = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
        if (isAniflixOnly && data?._aniflixData) {
          if (!cancelled) setAniflixMatch(data._aniflixData);
          if (!cancelled) setAniflixLoading(false);
          return;
        }
        // Try by AniList ID first (id might be numeric)
        let match = null;
        if (id && !isNaN(id)) {
          match = await findAniflixMatchByAnilistId(parseInt(id, 10));
        }
        if (!match) {
          const titles = [
            data?.title?.english,
            data?.title?.romaji,
            data?.title?.native,
          ].filter(Boolean);
          for (const t of titles) {
            match = await findAniflixMatchByName(t);
            if (match) break;
          }
        }
        if (!cancelled) setAniflixMatch(match || null);
      } catch (e) {
        if (!cancelled) setAniflixMatch(null);
      } finally {
        if (!cancelled) setAniflixLoading(false);
      }
    };
    fetchMatch();
    return () => { cancelled = true; };
  }, [id, data]);

  // ── Initialise language mode based on subtype store ───────────────────────
  useEffect(() => {
    if (subtype === 'dub') {
      // default to Hindi dub if Aniflix data available, else English
      setLangMode(aniflixMatch ? LANG_DUB_HI : LANG_DUB_EN);
      setActiveUIServer(aniflixMatch ? 'Filemoon' : 'Zoro');
    } else {
      setLangMode(LANG_SUB);
      setActiveUIServer('Zoro');
    }
  }, [subtype, aniflixMatch]);

  // Keep local language/server UI in sync with the canonical watch route.
  // This prevents the list effect from overriding a Hindi server chosen in WatchInfoSection.
  useEffect(() => {
    if (!isRouteForCurrentAnime) return;

    if (watchRouteType === 'hindi') {
      const hindiServer = (watchRouteServer && watchRouteServer !== 'Zoro') ? watchRouteServer : 'Filemoon';
      setLangMode(LANG_DUB_HI);
      setActiveUIServer(hindiServer);
      if (selectedServer?.type !== 'aniflix' || selectedServer?.name !== hindiServer) {
        setSelectedServer({ name: hindiServer, type: 'aniflix' });
      }
      return;
    }

    if (watchRouteType === 'dub') {
      setLangMode(LANG_DUB_EN);
      setActiveUIServer('Zoro');
      return;
    }

    if (watchRouteType === 'sub') {
      setLangMode(LANG_SUB);
      setActiveUIServer('Zoro');
    }
  }, [isRouteForCurrentAnime, selectedServer, setSelectedServer, watchRouteServer, watchRouteType]);

  // ── Pagination ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const startIndex = (parseInt(currentPage) - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const slicedep = currentEpisodes?.slice(startIndex, endIndex) || [];
    setFilteredEp(slicedep);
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
      console.log('[PlayerEpisodeList] Using stored episodes for', id);
      setEpisodeData(storedEpisodes);
      if (storedEpisodes) {
        const { suboptions, dubLength } = ProvidersMap(storedEpisodes);
        setSuboptions(suboptions);
        setDubcount(dubLength);
      }
      setloading(false);
      // Background refresh only if RELEASING
      if (data?.status !== 'RELEASING' && !isAniflixOnly) return;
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
        const extraParams = {
          type: data?.type,
          status: data?.status,
          season: data?.season,
        };
        const response = await getEpisodes(id, data?.status === "RELEASING", false, title, null, extraParams);
        const epList = response?.episodes || [];
        setEpisodeData(epList);
        setStoredEpisodes(id, epList);
        if (epList) {
          const { suboptions, dubLength } = ProvidersMap(epList);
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
  }, [id, data, storedAnimeId, storedEpisodes, setStoredEpisodes]);

  // ── Derive episodes shown based on langMode ───────────────────────────────
  useEffect(() => {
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
  }, [episodeData, langMode, defaultProvider, dubcount]);

  const resolveRouteType = useCallback((episode) => {
    const isHindiEpisode = episode?.isHindi === true;
    if (isHindiEpisode || langMode === LANG_DUB_HI) return 'hindi';
    if (langMode === LANG_DUB_EN) return 'dub';
    return 'sub';
  }, [langMode]);

  const buildEpisodeUrl = useCallback((episodeNumber, episodeId) => {
    const episode = (currentEpisodes || []).find((entry) => entry.number === parseInt(episodeNumber, 10));
    const preferredHindiServer = activeUIServer && activeUIServer !== 'Zoro' ? activeUIServer : 'Filemoon';
    const routeType = resolveRouteType(episode);

    return buildWatchUrl({
      animeId: id,
      episodeNumber,
      type: routeType,
      server: routeType === 'hindi' ? preferredHindiServer : null,
      episodeId: episodeId && routeType !== 'hindi' ? episodeId : null,
    });
  }, [activeUIServer, currentEpisodes, id, resolveRouteType]);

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
    const preferredHindiServer = activeUIServer && activeUIServer !== 'Zoro' ? activeUIServer : 'Filemoon';
    const routeType = resolveRouteType(episode);

    if (routeType === 'hindi') {
      const hindiServer = UI_SERVERS.find((srv) => srv.type === 'aniflix' && srv.name === preferredHindiServer)
        || UI_SERVERS.find((srv) => srv.type === 'aniflix');
      if (hindiServer) {
        setSelectedServer({ name: hindiServer.name, type: 'aniflix' });
      } else {
        toast.error('Hindi server unavailable. Trying sub stream.');
      }
    } else if (selectedServer?.type === 'aniflix') {
      // Avoid stale Hindi selection leaking into non-Hindi episode clicks.
      setSelectedServer(null);
    }

    console.log('[PlayerEpisodeList] Episode select', {
      episode: episodeNumber,
      routeType,
      preferredHindiServer,
      selectedServer: selectedServer?.name || null,
    });

    const targetUrl = href || buildWatchUrl({
      animeId: id,
      episodeNumber,
      type: routeType,
      server: routeType === 'hindi' ? preferredHindiServer : null,
      episodeId: routeType === 'hindi' ? null : episodeId,
    });

    setWatchRoute({
      animeId: id,
      epNum: String(episodeNumber),
      epId: routeType === 'hindi' ? null : episodeId,
      type: routeType,
      server: routeType === 'hindi' ? preferredHindiServer : null,
      availableServers: UI_SERVERS.filter(s => s.type === (routeType === 'hindi' ? 'aniflix' : 'zoro')).map(s => s.name),
    });

    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== targetUrl) {
        navigate(targetUrl, { shallow: true });
        setProviderChanged(false); // Reset providerChanged after navigation
      }
    }
  }, [activeUIServer, id, navigate, resolveRouteType, selectedServer, setSelectedServer, setWatchRoute]);

  // ── Sync route on episode/server change ──────────────────────────────────
  useEffect(() => {
    // For aniflix-only anime, episode links are handled directly by the list items
    const isAniflixOnly = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
    if (isAniflixOnly) return;

    if (watchRouteType === 'hindi' && langMode !== LANG_DUB_HI) return;
    if (watchRouteType === 'dub' && langMode !== LANG_DUB_EN) return;
    if (watchRouteType === 'sub' && langMode !== LANG_SUB) return;

    const currentEp = currentEpisodes?.find((e) => e.number === activeEpisodeNumber);
    if (!providerChanged && currentEp) {
      const epId = currentEp.id || currentEp.episodeId;
      const targetUrl = buildEpisodeUrl(activeEpisodeNumber, epId);
      const currentUrl =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '';

      const newRouteType = langMode === LANG_DUB_HI ? 'hindi' : (langMode === LANG_SUB ? 'sub' : 'dub');
      const newServer = langMode === LANG_DUB_HI
        ? (activeUIServer && activeUIServer !== 'Zoro' ? activeUIServer : 'Filemoon')
        : null;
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

      if (typeof window !== 'undefined') {
        navigate(targetUrl, { shallow: true });
        setProviderChanged(false); // Reset providerChanged after navigation
      }
      setWatchRoute({
        animeId: id,
        epNum: String(activeEpisodeNumber),
        epId: newEpId,
        type: newRouteType,
        server: newServer,
        availableServers: UI_SERVERS.filter(s => s.type === (newRouteType === 'hindi' ? 'aniflix' : 'zoro')).map(s => s.name),
      });
    }
  }, [providerChanged, currentEpisodes, activeEpisodeNumber, buildEpisodeUrl, activeUIServer, id, langMode, setWatchRoute, watchRouteAnimeId, watchRouteEpNum, watchRouteEpId, watchRouteType, watchRouteServer]);

  // ── Server / language selection handlers ─────────────────────────────────
  const handleLangSelect = useCallback((mode) => {
    setLangMode(mode);
    setDubExpanded(false);

    if (mode === LANG_SUB) {
      useSubtype.setState({ subtype: 'sub' });
      setActiveUIServer('Zoro');
      setSelectedServer(null); // auto Zoro
    } else if (mode === LANG_DUB_EN) {
      useSubtype.setState({ subtype: 'dub' });
      setActiveUIServer('Zoro');
      setSelectedServer(null);
    } else if (mode === LANG_DUB_HI) {
      useSubtype.setState({ subtype: 'dub' });
      // Default Hindi server: Filemoon first
      const hindiDefault = aniflixMatch?.cname?.[0] || 'Filemoon';
      setActiveUIServer(hindiDefault);
      setSelectedServer({ name: hindiDefault, type: 'aniflix' });
    }
    setProviderChanged(true);
  }, [aniflixMatch, setSelectedServer]);

  const handleServerSelect = useCallback((serverName) => {
    const server = UI_SERVERS.find((s) => s.name === serverName);
    if (!server) return;

    setActiveUIServer(serverName);

    if (server.type === 'zoro') {
      // Zoro: if currently Hindi, switch to English dub or sub
      if (langMode === LANG_DUB_HI) {
        setLangMode(LANG_DUB_EN);
        useSubtype.setState({ subtype: 'dub' });
      }
      setSelectedServer(null); // random key selection
      toast.info('Switched to Zoro (English)');
    } else {
      // Aniflix server: force Hindi dub
      if (langMode !== LANG_DUB_HI) {
        setLangMode(LANG_DUB_HI);
        useSubtype.setState({ subtype: 'dub' });
      }
      setSelectedServer({ name: serverName, type: 'aniflix' });
      toast.info(`Switched to ${serverName} (Hindi)`);
    }
    setProviderChanged(true);
  }, [langMode, setSelectedServer]);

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
      const extraParams = { type: data?.type, status: data?.status, season: data?.season };
      const response = await getEpisodes(id, data.status === "RELEASING", true, title, null, extraParams);
      const epList = response?.episodes || [];
      setEpisodeData(epList);
      if (epList) {
        const { suboptions, dubLength } = ProvidersMap(epList);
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
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-[22px] h-[22px] ${refreshloading ? "animate-spin" : ""}`}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                        </svg>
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
                    : filteredEp;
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
