"use client"
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectItem, Tooltip } from "@nextui-org/react";
import styles from '../styles/Episodesection.module.css'
import { getEpisodes, getEpisodesMetadata } from "@/actions/episode";
import { ProvidersMap, isDefaultImage } from "@/utils/EpisodeFunctions";
import EpImageList from "./Episodelists/EpImageList";
import EpNumList from "./Episodelists/EpNumList";
import EpImgContent from "./Episodelists/EpImgContent";
import { toast } from "sonner";
import { useSubtype, useEpisodeStore } from '@/lib/store';
import { useStore } from 'zustand';
import { getServers, getMyServerAlias, getZoroServer } from "@/utils/serverConfig";
import { buildWatchUrl } from "@/utils/watchUrl";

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
            backgroundColor: '#18181b',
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
  const servers = getServers();
  const myServerAlias = getMyServerAlias();
  const zoroServerUrl = getZoroServer()?.url || null;

  const { animeId: storedAnimeId, episodes: storedEpisodes, setEpisodes: setStoredEpisodes } = useEpisodeStore();
  const [loading, setloading] = useState(!(storedAnimeId === String(id) && storedEpisodes));

  const [providerChanged, setproviderChanged] = useState(false);
  const [refreshloading, setrefreshloading] = useState(false);
  const [metaLoading, setMetaLoading] = useState(false);
  const [reversed, setReversed] = useState(false);
  const [filteredEpisodes, setFilteredEpisodes] = useState([]);
  const [selectedRange, setSelectedRange] = useState("1-100");

  const [eplisttype, setEplistType] = useState(2);
  const [showSelect, setShowSelect] = useState(false);

  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [episodeData, setEpisodeData] = useState([]);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);
  const [tmdbId, setTmdbId] = useState(null);
  const fetchedRangesRef = useRef(new Set());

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

  // Helper to fetch metadata for a range and update state
  const fetchMetadataForRange = useCallback(async (rangeStr, episodesToUpdate, currentTmdbId) => {
    if (!currentTmdbId || fetchedRangesRef.current.has(rangeStr)) return;

    // Check if any episode in this range is missing an image
    const missingImages = episodesToUpdate.filter(ep => isDefaultImage(ep.img)).map(ep => ep.number);

    if (missingImages.length === 0) {
      fetchedRangesRef.current = new Set(fetchedRangesRef.current).add(rangeStr);
      return;
    }

    setMetaLoading(true);
    try {
      const title = data?.title?.english || data?.title?.romaji || data?.title?.native;
      const response = await getEpisodesMetadata(title, currentTmdbId, missingImages);

      if (response.success && response.metadata) {
        // Update episodeData state by merging metadata
        setEpisodeData(prev => {
          if (!prev) return prev;
          return prev.map(provider => ({
            ...provider,
            episodes: Array.isArray(provider.episodes)
              ? provider.episodes.map(ep => {
                const meta = response.metadata[ep.number.toString()];
                if (meta) {
                  const metaRating = Number.isFinite(Number(meta.rating)) ? Number(meta.rating) : null;
                  return {
                    ...ep,
                    img: meta.thumbnail || ep.img,
                    description: meta.synopsis || ep.description,
                    title: (ep.title && !ep.title.toUpperCase().startsWith('EPISODE')) ? ep.title : meta.title,
                    rating: ep.rating ?? metaRating,
                    source: 'tmdb-stitch'
                  };
                }
                return ep;
              })
              : {
                sub: provider.episodes.sub?.map(ep => {
                  const meta = response.metadata[ep.number.toString()];
                  if (meta) {
                    const metaRating = Number.isFinite(Number(meta.rating)) ? Number(meta.rating) : null;
                    return { ...ep, img: meta.thumbnail || ep.img, description: meta.synopsis || ep.description, title: (ep.title && !ep.title.toUpperCase().startsWith('EPISODE')) ? ep.title : meta.title, rating: ep.rating ?? metaRating, source: 'tmdb-stitch' };
                  }
                  return ep;
                }),
                dub: provider.episodes.dub?.map(ep => {
                  const meta = response.metadata[ep.number.toString()];
                  if (meta) {
                    const metaRating = Number.isFinite(Number(meta.rating)) ? Number(meta.rating) : null;
                    return { ...ep, img: meta.thumbnail || ep.img, description: meta.synopsis || ep.description, title: (ep.title && !ep.title.toUpperCase().startsWith('EPISODE')) ? ep.title : meta.title, rating: ep.rating ?? metaRating, source: 'tmdb-stitch' };
                  }
                  return ep;
                })
              }
          }));
        });

        fetchedRangesRef.current = new Set(fetchedRangesRef.current).add(rangeStr);
      }
    } catch (err) {
      console.error("Metadata fetch error:", err);
    } finally {
      setMetaLoading(false);
    }
  }, [data?.title?.english, data?.title?.native, data?.title?.romaji]);

  useEffect(() => {
    // 1. Synchronously check store
    if (storedAnimeId === String(id) && storedEpisodes) {
      console.log('[Episodesection] Using stored episodes for', id);
      setEpisodeData(storedEpisodes);
      const { suboptions, dubLength } = ProvidersMap(storedEpisodes);
      setSuboptions(suboptions);
      setDubcount(dubLength);
      setloading(false);
      // Still fetch in background if RELEASING to ensure latest info
      if (data?.status !== 'RELEASING') return;
    }

    const fetchepisodes = async () => {
      setloading(true);
      fetchedRangesRef.current = new Set();

      // Aniflix-only anime: build synthetic episode list from total_episodes
      const isAniflixOnly = String(id).startsWith('a');
      if (isAniflixOnly) {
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
          setStoredEpisodes(id, syntheticProvider); // Store synthetic episodes
          setdefaultProvider('aniflix');
          setCurrentEpisodes(syntheticEps);
        }
        setloading(false);
        return;
      }

      try {
        const title = data?.title?.english || data?.title?.romaji || data?.title?.native;

        const extraParams = {
          type: data?.type,
          status: data?.status,
          season: data?.season,
          genres: data?.genres?.join(','),
          start_date: data?.startDate?.year ? `${data.startDate.year}-${String(data.startDate.month || 1).padStart(2, '0')}-${String(data.startDate.day || 1).padStart(2, '0')}` : null
        };

        const response = await getEpisodes(id, data?.status === "RELEASING", false, title, zoroServerUrl, extraParams);

        const epList = response?.episodes || [];
        const debugLogs = response?.debugLogs;

        if (debugLogs) {
          setTmdbId(debugLogs.tmdbId);
        }

        setEpisodeData(epList);
        setStoredEpisodes(id, epList); // Store fetched episodes

        if (epList && epList.length > 0) {
          const { suboptions, dubLength } = ProvidersMap(epList, defaultProvider, setdefaultProvider);
          setSuboptions(suboptions);
          setDubcount(dubLength);
          if (!suboptions?.includes(subtype)) {
            useSubtype.setState({ subtype: suboptions?.[0] || 'sub' });
          }
        }
        setloading(false);
      } catch (error) {
        console.log(error)
        setloading(false)
      }
    }
    if (String(id).startsWith('a') || (data?.type !== 'MANGA' && data?.status !== 'NOT_YET_RELEASED')) {
      fetchepisodes();
    }
  }, [
    data,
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
    defaultProvider,
    id,
    subtype,
    zoroServerUrl,
  ])

  const handleProviderChange = (event) => {
    setdefaultProvider(event.target.value);
  };

  useEffect(() => {
    const provider = episodeData?.find((i) => i.providerId === defaultProvider);
    const filteredEp = provider?.episodes?.sub
      ? (subtype === 'sub' ? provider?.episodes?.sub : provider?.episodes?.dub)
      : (subtype === 'dub' ? provider?.episodes?.slice(0, dubcount) : provider?.episodes);

    setCurrentEpisodes(filteredEp ?? []);
  }, [subtype, episodeData, defaultProvider, dubcount]);

  const totalEpisodes = currentEpisodes?.length || 0;

  const episodeRangeOptions = [];
  if (totalEpisodes <= 100) {
    episodeRangeOptions.push({ label: `1-${totalEpisodes}`, value: `1-${totalEpisodes}` });
  } else {
    for (let i = 0; i < totalEpisodes; i += 100) {
      const start = i + 1;
      const end = Math.min(i + 100, totalEpisodes);
      const label = `${start}-${end}`;
      episodeRangeOptions.push({ label, value: `${start}-${end}` });
    }
  }

  const handleRangeChange = (e) => {
    const rangeStr = e.target.value;
    const [start, end] = rangeStr.split('-').map(Number);
    const selectedEpisodes = currentEpisodes?.slice(start - 1, end);
    setFilteredEpisodes(selectedEpisodes);
    setSelectedRange(rangeStr);

    // Trigger smart metadata fetch for this range
    if (tmdbId && selectedEpisodes) {
      fetchMetadataForRange(rangeStr, selectedEpisodes, tmdbId);
    }
  };

  // Fix: Only reset to 1-100 when currentEpisodes changes (new anime/provider)
  // and not when episodeData is updated with metadata
  useEffect(() => {
    if (currentEpisodes) {
      const [start, end] = selectedRange.split('-').map(Number);
      // If the range is still valid for the new currentEpisodes, maintain it
      if (start <= currentEpisodes.length) {
        const selectedEpisodes = currentEpisodes.slice(start - 1, end);
        setFilteredEpisodes(selectedEpisodes);

        // Trigger fetch for the current range (handles both initial 1-100 and subsequent ranges)
        if (tmdbId && selectedEpisodes && !fetchedRangesRef.current.has(selectedRange)) {
          fetchMetadataForRange(selectedRange, selectedEpisodes, tmdbId);
        }
      } else {
        const initialEpisodes = currentEpisodes.slice(0, 100);
        setFilteredEpisodes(initialEpisodes || null);
        setSelectedRange("1-100");
        if (tmdbId && initialEpisodes && !fetchedRangesRef.current.has("1-100")) {
          fetchMetadataForRange("1-100", initialEpisodes, tmdbId);
        }
      }
    }
  }, [currentEpisodes, fetchMetadataForRange, selectedRange, tmdbId]); // Added tmdbId to ensure it triggers after it's loaded

  const reverseOrder = () => {
    setReversed(!reversed)
  }

  const refreshEpisodes = async () => {
    setloading(true);
    fetchedRangesRef.current = new Set();
    try {
      const title = data?.title?.english || data?.title?.romaji || data?.title?.native;

      const extraParams = {
        type: data?.type,
        status: data?.status,
        season: data?.season,
        genres: data?.genres?.join(','),
        start_date: data?.startDate?.year ? `${data.startDate.year}-${String(data.startDate.month || 1).padStart(2, '0')}-${String(data.startDate.day || 1).padStart(2, '0')}` : null
      };

      const response = await getEpisodes(id, data?.status === "RELEASING", true, title, zoroServerUrl, extraParams);

      const epList = response?.episodes || [];
      const debugLogs = response?.debugLogs;

      if (debugLogs) {
        setTmdbId(debugLogs.tmdbId);
        console.log("%c[EPISODE REFRESH DEBUG]", "color: #00ff00; font-weight: bold;", {
          anime: title,
          tmdbId: debugLogs.tmdbId,
          initialRangeFilled: debugLogs.filledFromTMDB
        });
        if (debugLogs.filledFromTMDB > 0) {
          fetchedRangesRef.current = new Set(["1-100"]);
        }
      }

      setEpisodeData(epList);
      if (epList && epList.length > 0) {
        const { suboptions, dubLength } = ProvidersMap(epList, defaultProvider, setdefaultProvider);
        setSuboptions(suboptions);
        setDubcount(dubLength);
      }
      setloading(false);
      toast.success("Episodes refreshed successfully!");
    } catch (error) {
      console.error("Error refreshing episodes:", error);
      toast.error("Oops! Something went wrong. If episodes don't appear, please refresh the page.");
      setloading(false);
    }
  };

  useEffect(() => {
    const isAniflixOnly = String(id).startsWith('a');
    if (isAniflixOnly) {
      // For aniflix-only: link to episode 1 (or resume from progress)
      const epNum = progress > 0 ? progress + 1 : 1;
      setUrl(buildWatchUrl({ animeId: id, episodeNumber: epNum, type: 'hindi', server: 'filemoon' }));
      return;
    }
    if (currentEpisodes) {
      const episode = data?.nextAiringEpisode ? currentEpisodes?.find((i) => i.number === progress + 1) : currentEpisodes[0]
      if (episode) {
        const effectiveSubtype = episode?.isHindi ? 'hindi' : subtype;
        const watchurl = buildWatchUrl({
          animeId: data?.id,
          episodeNumber: episode?.number,
          type: effectiveSubtype,
          server: effectiveSubtype === 'hindi' ? defaultProvider : null,
          episodeId: episode?.id || episode?.episodeId || null,
        });
        setUrl(watchurl);
      } else {
        setUrl(null);
      }
    }
  }, [currentEpisodes, progress, defaultProvider, data?.id, data?.nextAiringEpisode, subtype, setUrl, id]);


  return (
    <div className={styles.episodesection}>
      <div className={styles.eptopsection}>
        <div className={styles.epleft}>
          <div className={styles.cardhead}>
            <span className={styles.bar}></span>
            <h1 className={styles.headtitle}>Episodes</h1>
          </div>
          {data?.status !== 'NOT_YET_RELEASED' && data?.type !== 'MANGA' &&
            <Tooltip content="Refresh Episodes">
              <button className={styles.refresh} onClick={refreshEpisodes}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-[22px] h-[22px] ${loading ? "animate-spin" : ""}`}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
              </button>
            </Tooltip>
          }
        </div>
        {!loading && <>
          {<>
            <div className={styles.epright}>
              <div className={styles.selects}>
                {totalEpisodes > 100 && (
                  <div className="flex flex-col w-[120px] mr-2">
                    <Select
                      label=""
                      aria-label="Episode Range"
                      placeholder={`Episodes`}
                      labelPlacement="outside"
                      selectedKeys={[selectedRange.toString()]}
                      disallowEmptySelection={true}
                      classNames={{
                        base: "!m-0 !p-0 ",
                        mainWrapper: "p-0 m-0 h-[34px]",
                        trigger: "m-0 !min-h-[34px] !max-w-[115px] pr-0",
                        value: "",
                        listbox: "m-0 p-0",
                      }}
                      radius="sm"
                      onChange={handleRangeChange}
                    >
                      {episodeRangeOptions?.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
              <div className={styles.epchangeicons}>
                <div className={styles.epchangeopt}>
                  <span
                    className={`mx-[6px] cursor-pointer ${eplisttype === 1 ? 'selected' : ''}`}
                    onClick={() => handleOptionClick(1)}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke={`${eplisttype === 1 ? '#ca1313' : 'currentColor'}`} className="w-6 h-6">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                    </svg>
                  </span>
                  <span
                    className={`mx-[6px] cursor-pointer ${eplisttype === 2 ? 'selected' : ''}`}
                    onClick={() => handleOptionClick(2)}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke={`${eplisttype === 2 ? '#ca1313' : 'currentColor'}`} className="w-6 h-6">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122" />
                    </svg>

                  </span>
                  <span
                    className={`mx-[6px] cursor-pointer ${eplisttype === 3 ? 'selected' : ''}`}
                    onClick={() => handleOptionClick(3)}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke={`${eplisttype === 3 ? '#ca1313' : 'currentColor'}`} className="w-6 h-6">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
                    </svg>

                  </span>
                </div>
                <button className={styles.refresh} onClick={reverseOrder}>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-[22px] h-[22px]">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5L7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" />
                  </svg>
                </button>
                <span className={styles.toggleicons} onClick={toggleShowSelect}>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 0 1 1.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.559.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.894.149c-.424.07-.764.383-.929.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 0 1-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.398.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 0 1-.12-1.45l.527-.737c.25-.35.272-.806.108-1.204-.165-.397-.506-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.108-1.204l-.526-.738a1.125 1.125 0 0 1 .12-1.45l.773-.773a1.125 1.125 0 0 1 1.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                  </svg>
                </span>
              </div>
            </div>
          </>
          }
        </>}
      </div>
      {showSelect && totalEpisodes > 100 && (
        <div className={styles.selectmobile}>
          <div className="flex flex-col w-[120px] mr-2">
            <Select
              label=""
              aria-label="Episode Range"
              placeholder={`Episodes`}
              labelPlacement="outside"
              selectedKeys={[selectedRange.toString()]}
              disallowEmptySelection={true}
              classNames={{
                base: "!m-0 !p-0 ",
                mainWrapper: "p-0 m-0 h-[34px]",
                trigger: "m-0 !min-h-[34px] !max-w-[115px] pr-0",
                value: "",
                listbox: "m-0 p-0",
              }}
              radius="sm"
              onChange={handleRangeChange}
            >
              {episodeRangeOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </Select>
          </div>
        </div>
      )}
      {loading && (
        <>
          {data?.type === 'MANGA' ? (
            <div className="text-[17px] font-semibold">
              <p className="text-center mt-4">Coming Soon! </p>
              <p className="text-center mb-4 ">Cannot Fetch Manga, Feature Coming Soon.</p>
            </div>
          ) : data?.status === 'NOT_YET_RELEASED' ? (
            <div className="text-[17px] font-semibold">
              <p className="text-center mt-4">Coming Soon! </p>
              <p className="text-center mb-4">Sorry, this anime isn't out yet. Keep an eye out for updates!</p>
            </div>
          ) : (
            <EpisodeSkeleton />
          )}
        </>
      )}

      {!loading && !filteredEpisodes && !String(id).startsWith('a') && (
        <div className="text-[17px] font-semibold">
          <>
            <p className="text-center mt-4">Oh no! </p>
            <p className="text-center mb-4">This anime is currently unavailable. Check back later for updates!</p>
          </>
        </div>
      )}
      {!loading && (
        <>
          {eplisttype === 3 && (
            <div className={styles.epnumlist}>
              <EpNumList data={data} epdata={filteredEpisodes} defaultProvider={defaultProvider} subtype={subtype} progress={progress} />
            </div>
          )}
          {eplisttype === 2 && (
            <div className={styles.epimgconist}>
              <EpImgContent data={data} epdata={filteredEpisodes} defaultProvider={defaultProvider} subtype={subtype} progress={progress} />
            </div>
          )}
          {eplisttype === 1 && (
            <div className={styles.epimagelist}>
              <EpImageList data={data} epdata={filteredEpisodes} defaultProvider={defaultProvider} subtype={subtype} progress={progress} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Episodesection;
