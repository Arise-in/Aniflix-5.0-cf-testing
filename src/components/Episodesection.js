"use client"
import React, { useEffect, useLayoutEffect, useState, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectItem, Tooltip } from "@nextui-org/react";
import styles from '../styles/Episodesection.module.css'
import { ProvidersMap } from "@/utils/EpisodeFunctions";
import { fetchEpisodeBundle, buildLegacyEpisodeProviders } from "@/lib/episodeBundleClient";
import EpImageList from "./Episodelists/EpImageList";
import EpNumList from "./Episodelists/EpNumList";
import EpImgContent from "./Episodelists/EpImgContent";
import { toast } from "sonner";
import { useSubtype, useEpisodeStore, useEpisodeBundleStore } from '@/lib/store';
import { useStore } from 'zustand';
import { buildWatchUrl, resolveEpisodeWatchType } from "@/utils/watchUrl";
import BrandSpinner from '@/components/BrandSpinner';
import styles2 from '../styles/PlayerEpisodeList.module.css';

// Skeleton widths for title and description lines to make them look organic
const SKELETON_ROWS = [
  { titleW: '72%', desc1W: '90%', desc2W: '55%' },
  { titleW: '60%', desc1W: '85%', desc2W: '40%' },
  { titleW: '80%', desc1W: '78%', desc2W: '62%' },
  { titleW: '55%', desc1W: '92%', desc2W: '48%' },
  { titleW: '68%', desc1W: '70%', desc2W: '35%' },
  { titleW: '75%', desc1W: '88%', desc2W: '58%' },
  { titleW: '65%', desc1W: '82%', desc2W: '45%' },
  { titleW: '82%', desc1W: '75%', desc2W: '60%' },
  { titleW: '58%', desc1W: '90%', desc2W: '52%' },
  { titleW: '70%', desc1W: '72%', desc2W: '38%' },
  { titleW: '63%', desc1W: '80%', desc2W: '50%' },
  { titleW: '78%', desc1W: '95%', desc2W: '65%' },
  { titleW: '50%', desc1W: '70%', desc2W: '30%' },
  { titleW: '85%', desc1W: '88%', desc2W: '70%' },
  { titleW: '70%', desc1W: '75%', desc2W: '42%' },
];

export function EpisodeSkeleton({ count = 10 }) {
  const rows = SKELETON_ROWS.slice(0, count);
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {rows.map((row, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: '10px',
            backgroundColor: '#0d0d0d',
            padding: '8px 10px 8px 0',
            overflow: 'hidden',
          }}
        >
          {/* Thumbnail skeleton */}
          <div
            style={{
              width: '188px',
              height: '104px',
              borderRadius: '8px',
              flexShrink: 0,
              margin: '0 16px 0 8px',
              background: 'linear-gradient(90deg, #1e1e24 25%, #2a2a32 50%, #1e1e24 75%)',
              backgroundSize: '200% 100%',
              animation: `epSkeletonShimmer 1.6s ease-in-out ${i * 0.12}s infinite`,
            }}
          />
          {/* Text skeleton */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '12px' }}>
            {/* Episode number chip */}
            <div
              style={{
                width: '44px',
                height: '14px',
                borderRadius: '4px',
                background: 'linear-gradient(90deg, #27272c 25%, #33333c 50%, #27272c 75%)',
                backgroundSize: '200% 100%',
                animation: `epSkeletonShimmer 1.6s ease-in-out ${i * 0.12 + 0.08}s infinite`,
              }}
            />
            {/* Title line */}
            <div
              style={{
                width: row.titleW,
                height: '15px',
                borderRadius: '5px',
                background: 'linear-gradient(90deg, #27272c 25%, #33333c 50%, #27272c 75%)',
                backgroundSize: '200% 100%',
                animation: `epSkeletonShimmer 1.6s ease-in-out ${i * 0.12 + 0.16}s infinite`,
              }}
            />
            {/* Desc line 1 */}
            <div
              style={{
                width: row.desc1W,
                height: '12px',
                borderRadius: '4px',
                background: 'linear-gradient(90deg, #222226 25%, #2e2e36 50%, #222226 75%)',
                backgroundSize: '200% 100%',
                animation: `epSkeletonShimmer 1.6s ease-in-out ${i * 0.12 + 0.24}s infinite`,
              }}
            />
            {/* Desc line 2 */}
            <div
              style={{
                width: row.desc2W,
                height: '12px',
                borderRadius: '4px',
                background: 'linear-gradient(90deg, #222226 25%, #2e2e36 50%, #222226 75%)',
                backgroundSize: '200% 100%',
                animation: `epSkeletonShimmer 1.6s ease-in-out ${i * 0.12 + 0.32}s infinite`,
              }}
            />
          </div>
        </div>
      ))}
      <style>{`
        @keyframes epSkeletonShimmer {
          0%   { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </div>
  );
}

function Episodesection({ data, id, progress, setUrl }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const subtype = useStore(useSubtype, (state) => state.subtype);
  const setBundle = useEpisodeBundleStore((state) => state.setBundle);
  const bundle = useEpisodeBundleStore((state) => state.bundle);

  const { animeId: storedAnimeId, episodes: storedEpisodes, setEpisodes: setStoredEpisodes } = useEpisodeStore();
  const [loading, setloading] = useState(!(storedAnimeId === String(id) && storedEpisodes));

  const [providerChanged, setproviderChanged] = useState(false);
  const [refreshloading, setrefreshloading] = useState(false);
  const [reversed, setReversed] = useState(false);
  const [filteredEpisodes, setFilteredEpisodes] = useState([]);
  const [selectedRange, setSelectedRange] = useState("1-100");
  const [searchTerm, setSearchTerm] = useState("");
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const segmentScrollRef = useRef(null);
  const hasRefreshedRef = useRef(null);

  const [eplisttype, setEplistType] = useState(2);
  const [showSelect, setShowSelect] = useState(false);

  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [episodeData, setEpisodeData] = useState([]);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);

  // HIN | ALL | ENG filter
  const [epLangFilter, setEpLangFilter] = useState('all');
  const langFilterBtnRefs = useRef([null, null, null]);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0 });
  const LANG_FILTERS = useMemo(() => [
    { id: 'hin', label: 'HIN' },
    { id: 'all', label: 'ALL' },
    { id: 'eng', label: 'ENG' },
  ], []);
  // Only show filter when Hindi episodes exist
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

  const langFilteredEpisodes = useMemo(() => {
    const episodes = currentEpisodes || [];
    if (epLangFilter === 'hin') return episodes.filter((ep) => ep?.isHindi === true);
    if (epLangFilter === 'eng') {
      return episodes.filter((ep) => {
        if (ep?.isEng !== undefined) return ep.isEng === true;
        return ep?.isHindi !== true;
      }).map(ep => ({ ...ep, isHindi: false, showEngBadge: true }));
    }
    return episodes;
  }, [currentEpisodes, epLangFilter]);

  const bundleEpisodeList = useMemo(() => {
    const bundleMatch = bundle?.anime?.anilist_id != null
      ? String(bundle.anime.anilist_id) === String(id)
      : false;
    if (!bundleMatch || !bundle?.anime?.episodes?.length) return null;
    return bundle.anime.episodes.map((ep) => {
      const num = Number.parseInt(ep?.ep_no, 10);
      const safeNum = Number.isFinite(num) ? num : ep?.ep_no;
      const preferredWatchType = resolveEpisodeWatchType(ep);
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
        preferredWatchType,
        id: ep?.zoro_episode_id || null,
        episodeId: ep?.zoro_episode_id || null,
        servers: ep?.servers || null,
      };
    });
  }, [bundle, id]);

  useEffect(() => {
    const listtype = localStorage.getItem('eplisttype');
    if (listtype) {
      setEplistType(parseInt(listtype, 10));
    }
  }, []);

  const toggleShowSelect = () => {
    setShowSelect(!showSelect);
  };

  const handleSubDub = (e) => {
    useSubtype.setState({ subtype: e.target.value })
  };

  const handleOptionClick = (option) => {
    setEplistType(option);
    localStorage.setItem('eplisttype', option.toString());
  };

  useEffect(() => {
    if (storedAnimeId === String(id) && storedEpisodes) {
      setEpisodeData(storedEpisodes);
      const { suboptions, dubLength } = ProvidersMap(storedEpisodes);
      setSuboptions(suboptions);
      setDubcount(dubLength);
      setloading(false);
      if (String(id).startsWith('a')) return;
      if (data?.status !== 'RELEASING' && data?.status !== 'NOT_YET_RELEASED') return;
      if (hasRefreshedRef.current === String(id)) return; // Prevent infinite loop of background refreshes!
    }

    const fetchepisodes = async () => {
      hasRefreshedRef.current = String(id); // Prevent repeated background fetches
      setloading(true);
      const isAniflixOnly = String(id).startsWith('a');
      const isDesidubOnly = !!(data?._aniflixData?._desidubData);
      const anilistId = data?._aniflixData?.anilist_id || null;

      if (isDesidubOnly) {
        const desidub = data._aniflixData._desidubData;
        const eps = (desidub.episodes || []).map((ep) => ({
          number: ep.episodeNumber,
          title: ep.title,
          id: ep.id,
          episodeId: ep.did,
          img: data?.coverImage?.extraLarge || null,
          description: '',
          isHindi: true,
        }));
        const providers = [{ providerId: 'DesiDub', episodes: eps }];
        setEpisodeData(providers);
        setStoredEpisodes(id, providers);
        setdefaultProvider('DesiDub');
        setCurrentEpisodes(eps);
        setloading(false);
        return;
      }

      if (isAniflixOnly && !anilistId) {
        const totalEps = data?._aniflixData?.total_episodes || data?.episodes || 0;
        const count = parseInt(totalEps, 10) || 0;
        if (count > 0) {
          const poster = data?._aniflixData?.poster?.[0] || data?.coverImage?.extraLarge || null;
          const syntheticEps = Array.from({ length: count }, (_, i) => ({
            number: i + 1,
            title: `Episode ${i + 1}`,
            id: null,
            img: poster,
            description: '',
          }));
          const syntheticProvider = [{ providerId: 'aniflix', episodes: syntheticEps }];
          setEpisodeData(syntheticProvider);
          setStoredEpisodes(id, syntheticProvider);
          setdefaultProvider('aniflix');
          setCurrentEpisodes(syntheticEps);
        }
        setloading(false);
        return;
      }

      try {
        const title = data?.title?.english || data?.title?.romaji || data?.title?.native;
        const bundleId = anilistId || (data?.id && !String(data.id).startsWith('a') ? data.id : id);

        const bundle = await fetchEpisodeBundle({
          anilistId: bundleId,
          animeTitle: title,
          titles: [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean),
          malId: data?.idMal || data?._aniflixData?.mal_id || null,
        });

        if (bundle) {
          setBundle(id, bundle);
        }

        const { providers } = buildLegacyEpisodeProviders(bundle);
        
        let finalProviders = providers;
        if (isAniflixOnly && !providers.some(p => p.providerId === 'aniflix')) {
          const totalEps = data?._aniflixData?.total_episodes || data?.episodes || 0;
          const count = parseInt(totalEps, 10) || 0;
          const syntheticEps = Array.from({ length: count }, (_, i) => ({
            number: i + 1,
            title: `Episode ${i + 1}`,
            id: null,
            img: data?._aniflixData?.poster?.[0] || null,
            description: '',
          }));
          finalProviders = [...providers, { providerId: 'aniflix', episodes: syntheticEps }];
        }

        setEpisodeData(finalProviders);
        setStoredEpisodes(id, finalProviders);

        if (finalProviders && finalProviders.length > 0) {
          const { suboptions, dubLength } = ProvidersMap(finalProviders, defaultProvider, setdefaultProvider);
          setSuboptions(suboptions);
          setDubcount(dubLength);
          if (!suboptions?.includes(subtype)) {
            useSubtype.setState({ subtype: suboptions?.[0] || 'sub' });
          }
        }
        setloading(false);
      } catch (error) {
        console.error("[Episodesection] Error fetching episodes:", error);
        setloading(false);
      }
    }
    if (String(id).startsWith('a') || data?.type !== 'MANGA') {
      fetchepisodes();
    }
  }, [
    data?._aniflixData?.total_episodes,
    data?.id,
    data?.genres,
    data?.season,
    data?.startDate?.day,
    data?.startDate?.month,
    data?.startDate?.year,
    data?.status,
    data?.title?.english,
    data?.title?.native,
    data?.title?.romaji,
    data?.type,
    id,
    storedAnimeId,
    storedEpisodes,
  ])

  const handleProviderChange = (event) => {
    setdefaultProvider(event.target.value);
  };

  useEffect(() => {
    if (Array.isArray(bundleEpisodeList) && bundleEpisodeList.length > 0) {
      setCurrentEpisodes(bundleEpisodeList);
      return;
    }
    const provider = episodeData?.find((i) => i.providerId === defaultProvider);
    const filteredEp = provider?.episodes?.sub
      ? (subtype === 'sub' ? provider?.episodes?.sub : provider?.episodes?.dub)
      : (subtype === 'dub' ? provider?.episodes?.slice(0, dubcount) : provider?.episodes);

    setCurrentEpisodes(filteredEp ?? []);
  }, [bundleEpisodeList, subtype, episodeData, defaultProvider, dubcount]);

  const totalEpisodes = langFilteredEpisodes?.length || 0;

  const episodeRangeOptions = useMemo(() => {
    const options = [];
    const BATCH_SIZE = 100;
    if (totalEpisodes <= BATCH_SIZE) {
      options.push({ label: `1-${totalEpisodes}`, value: `1-${totalEpisodes}` });
    } else {
      for (let i = 0; i < totalEpisodes; i += BATCH_SIZE) {
        const start = i + 1;
        const end = Math.min(i + BATCH_SIZE, totalEpisodes);
        const label = `${start}-${end}`;
        options.push({ label, value: `${start}-${end}` });
      }
    }
    return options;
  }, [totalEpisodes]);

  const handleRangeChange = (value) => {
    setSelectedRange(value);
  };

  useEffect(() => {
    if (langFilteredEpisodes) {
      const BATCH_SIZE = 100;
      const [start, end] = selectedRange.split('-').map(Number);
      
      if (searchTerm) {
        const lowerSearch = searchTerm.toLowerCase();
        const searched = langFilteredEpisodes.filter(ep => 
          String(ep.number).includes(lowerSearch) || 
          ep.title?.toLowerCase().includes(lowerSearch)
        );
        setFilteredEpisodes(searched);
      } else if (start <= langFilteredEpisodes.length) {
        const selectedEpisodes = langFilteredEpisodes.slice(start - 1, end);
        setFilteredEpisodes(selectedEpisodes);
      } else {
        const initialEpisodes = langFilteredEpisodes.slice(0, Math.min(BATCH_SIZE, langFilteredEpisodes.length));
        setFilteredEpisodes(initialEpisodes || null);
        const newRange = langFilteredEpisodes.length > 0 ? (langFilteredEpisodes.length <= BATCH_SIZE ? `1-${langFilteredEpisodes.length}` : `1-${BATCH_SIZE}`) : `1-${BATCH_SIZE}`;
        if (newRange !== selectedRange) {
          setSelectedRange(newRange);
        }
      }
    }
  }, [langFilteredEpisodes, selectedRange, searchTerm]);

  const reverseOrder = () => {
    setReversed(!reversed)
  }

  const refreshEpisodes = async () => {
    setloading(true);
    try {
      const title = data?.title?.english || data?.title?.romaji || data?.title?.native;
      const resolvedAnilistId = data?.id && !String(data.id).startsWith('a') ? data.id : id;

      const bundle = await fetchEpisodeBundle({
        anilistId: resolvedAnilistId,
        animeTitle: title,
        titles: [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean),
        malId: data?.idMal || null,
        forceRefresh: true,
      });

      if (bundle) {
        setBundle(id, bundle);
      }

      const { providers } = buildLegacyEpisodeProviders(bundle);
      setEpisodeData(providers);
      setStoredEpisodes(id, providers);
      if (providers && providers.length > 0) {
        const { suboptions, dubLength } = ProvidersMap(providers, defaultProvider, setdefaultProvider);
        setSuboptions(suboptions);
        setDubcount(dubLength);
      }
      setloading(false);
      toast.success("Episodes refreshed successfully!");
    } catch (error) {
      console.error("[Episodesection] Error refreshing episodes:", error);
      toast.error("Oops! Something went wrong. If episodes don't appear, please refresh the page.");
      setloading(false);
    }
  };

  useEffect(() => {
    const isAniflixOnly = String(id).startsWith('a');
    const isDesidubOnly = !!(data?._aniflixData?._desidubData);
    if (isAniflixOnly || isDesidubOnly) {
      const epNum = progress > 0 ? progress + 1 : 1;
      const episode = currentEpisodes?.find((i) => i.number === epNum) || currentEpisodes?.[0];
      setUrl(buildWatchUrl({
        animeId: id,
        episodeNumber: epNum,
        type: 'hindi',
        server: (defaultProvider && defaultProvider !== 'aniflix' && defaultProvider !== 'DesiDub') ? defaultProvider : null,
        episode: episode
      }));
      return;
    }

    if (currentEpisodes && currentEpisodes.length > 0) {
      const episode = data?.nextAiringEpisode ? currentEpisodes?.find((i) => i.number === progress + 1) : currentEpisodes[0];
      if (episode) {
        const hasEng = episode?.isEng || (episode?.servers && (episode.servers.eng?.length > 0 || episode.servers.jap?.length > 0));
        const effectiveSubtype =
          (subtype === "sub" || subtype === "dub") && hasEng && !isAniflixOnly
            ? subtype
            : (subtype === "hindi" && (episode?.isHindi || isAniflixOnly))
              ? "hindi"
              : (episode?.preferredWatchType || ((episode?.isHindi || isAniflixOnly) ? "hindi" : subtype));
        const watchurl = buildWatchUrl({
          animeId: data?.id,
          episodeNumber: episode?.number,
          type: effectiveSubtype,
          server: (effectiveSubtype === 'hindi' && defaultProvider && defaultProvider !== 'aniflix' && defaultProvider !== 'DesiDub') ? defaultProvider : null,
          episode: episode,
          episodeId: episode?.id || episode?.episodeId || null,
        });
        setUrl(watchurl);
      } else {
        setUrl(buildWatchUrl({ animeId: data?.id || id, episodeNumber: 1 }));
      }
    } else {
      // Fallback for initial load
      setUrl(buildWatchUrl({ animeId: data?.id || id, episodeNumber: 1 }));
    }
  }, [currentEpisodes, progress, defaultProvider, data?.id, data?.nextAiringEpisode, subtype, setUrl, id]);

  useEffect(() => {
    const scrollContainer = segmentScrollRef.current;
    if (!scrollContainer) return;

    const handleWheel = (e) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        scrollContainer.scrollLeft += e.deltaY;
      }
    };

    scrollContainer.addEventListener('wheel', handleWheel, { passive: false });
    return () => scrollContainer.removeEventListener('wheel', handleWheel);
  }, []);

  return (
    <div className={styles.episodesection}>
      <div className={styles.eptopsection}>
        <div className={styles.epleft}>
          <div className={styles.cardhead}>
            <span className={styles.bar}></span>
            <h1 className={styles.headtitle}>Episodes</h1>
          </div>
          {data?.type !== 'MANGA' &&
            <Tooltip content="Refresh Episodes">
              <button className={styles.refresh} onClick={refreshEpisodes}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-[22px] h-[22px] ${loading ? 'animate-spin' : ''}`}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
              </button>
            </Tooltip>
          }
        </div>
        {!loading && (
          <div className={styles2.epright}>
            {hasHindiEps && (
              <>
                {/* Desktop: full 3-button glass toggle (hidden on mobile) */}
                <div className={styles2.langFilterToggle}>
                  <div className={styles2.langFilterPill} style={{ left: pillStyle.left, width: pillStyle.width }} />
                  {LANG_FILTERS.map((f, idx) => (
                    <button
                      key={f.id}
                      ref={(el) => { langFilterBtnRefs.current[idx] = el; }}
                      className={`${styles2.langFilterBtn}${epLangFilter === f.id ? ` ${styles2.langFilterActive}` : ''}`}
                      onClick={() => { setEpLangFilter(f.id); setSelectedRange('1-100'); }}
                      type="button"
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {/* Mobile: compact cycle button */}
                <button
                  type="button"
                  className={`${styles2.mobileFilterBtn} md:!hidden`}
                  onClick={() => {
                    const cycle = { hin: 'all', all: 'eng', eng: 'hin' };
                    setEpLangFilter((cur) => cycle[cur]);
                    setSelectedRange('1-100');
                  }}
                  title="Filter by language"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" style={{width:'11px',height:'11px',flexShrink:0}}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" />
                  </svg>
                  {epLangFilter.toUpperCase()}
                </button>
              </>
            )}

            {/* Desktop Search Bar */}
            {!loading && currentEpisodes?.length > 10 && (
              <div className={`${styles2.searchBar} !hidden md:!flex`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 text-white/40 flex-shrink-0">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 15.803a7.5 7.5 0 0 0 10.607 0Z" />
                </svg>
                <input
                  type="text"
                  placeholder="Search Episode"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={styles2.searchInput}
                />
                {searchTerm && (
                  <button onClick={() => setSearchTerm("")} className="text-white/40 hover:text-white/80 transition-colors flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            )}

            {/* Mobile Search Toggle */}
            {!loading && currentEpisodes?.length > 10 && (
              <button 
                className="flex md:hidden items-center justify-center text-white/70 hover:text-white"
                onClick={() => setShowMobileSearch(!showMobileSearch)}
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                </svg>
              </button>
            )}

            {/* Sort / reverse */}
            <span onClick={reverseOrder} className="cursor-pointer text-white/50 hover:text-white transition-colors flex items-center">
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
          </div>
        )}
      </div>

      {/* Full Width Mobile Search Bar */}
      {showMobileSearch && (
        <div className="flex md:hidden w-full px-2 mb-4 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="relative w-full">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              autoFocus
              placeholder="Search Episode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-[#1a1a1a] border border-white/10 rounded-xl pl-11 pr-12 py-3 text-sm text-white focus:outline-none focus:ring-1 focus:ring-white/30 w-full"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
              {searchTerm && (
                <button 
                  onClick={() => setSearchTerm("")}
                  className="p-1 text-white/40 hover:text-white"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                </button>
              )}
              <button 
                onClick={() => setShowMobileSearch(false)}
                className="p-1 text-white/60 hover:text-white"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Segmented Ranges UI */}
      {!loading && totalEpisodes >= 100 && !searchTerm && (
        <div className={styles.segmentContainer}>
          <div className={styles.segmentScroll} ref={segmentScrollRef}>
            {episodeRangeOptions.map((option) => (
              <button
                key={option.value}
                onClick={() => handleRangeChange(option.value)}
                className={`${styles.segmentPill} ${selectedRange === option.value ? styles.segmentPillActive : ""}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {data?.type === 'MANGA' ? (
        <div className="text-[17px] font-semibold">
          <p className="text-center mt-4">Coming Soon! </p>
          <p className="text-center mb-4 ">Cannot Fetch Manga, Feature Coming Soon.</p>
        </div>
      ) : loading ? (
        <EpisodeSkeleton />
      ) : (!filteredEpisodes || filteredEpisodes.length === 0) ? (
        data?.status === 'NOT_YET_RELEASED' ? (
          <div className="text-[17px] font-semibold">
            <p className="text-center mt-4">Coming Soon! </p>
            <p className="text-center mb-4">Sorry, this anime isn't out yet. Keep an eye out for updates!</p>
          </div>
        ) : (
          <div className="text-[17px] font-semibold">
            <p className="text-center mt-4">Oh no! </p>
            <p className="text-center mb-4">This anime is currently unavailable. Check back later for updates!</p>
          </div>
        )
      ) : (
        <div className={styles.episodeListWrapper}>
          {eplisttype === 3 && (
            <div className={styles.epnumlist}>
              <EpNumList 
                data={data} 
                epdata={reversed ? [...filteredEpisodes].reverse() : filteredEpisodes} 
                defaultProvider={defaultProvider} 
                subtype={subtype} 
                epnum={progress + 1} 
              />
            </div>
          )}
          {eplisttype === 2 && (
           <div className={styles.epimgcondiv}>
              <EpImgContent 
                data={data} 
                epdata={reversed ? [...filteredEpisodes].reverse() : filteredEpisodes} 
                defaultProvider={defaultProvider} 
                subtype={subtype} 
                epnum={progress + 1} 
              />
            </div>
          )}
          {eplisttype === 1 && (
            <div className={styles.epimagelist}>
              <EpImageList 
                data={data} 
                epdata={reversed ? [...filteredEpisodes].reverse() : filteredEpisodes} 
                defaultProvider={defaultProvider} 
                subtype={subtype} 
                epnum={progress + 1} 
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default Episodesection;
