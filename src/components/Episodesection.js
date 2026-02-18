"use client"
import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectItem, Tooltip } from "@nextui-org/react";
import styles from '../styles/Episodesection.module.css'
import { getEpisodes, getEpisodesMetadata } from "@/actions/episode";
import { ProvidersMap, isDefaultImage } from "@/utils/EpisodeFunctions";
import EpImageList from "./Episodelists/EpImageList";
import EpNumList from "./Episodelists/EpNumList";
import EpImgContent from "./Episodelists/EpImgContent";
import { toast } from "sonner";
import { useSubtype, useServerConfig } from '@/lib/store';
import { useStore } from 'zustand';
import { getServers, getMyServerAlias } from "@/utils/serverConfig";

  function Episodesection({ data, id, progress, setUrl }) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const subtype = useStore(useSubtype, (state) => state.subtype);
  const { selectedServer, setSelectedServer } = useServerConfig();
  const servers = getServers();
  const myServerAlias = getMyServerAlias();

  // Reset stale persisted server if it no longer exists in the current server list
  useEffect(() => {
    if (selectedServer && !servers.find(s => s.name === selectedServer.name)) {
      setSelectedServer(null);
    }
  }, []);

  const [loading, setloading] = useState(true);
  const [metaLoading, setMetaLoading] = useState(false);
  const [reversed, setReversed] = useState(false);
  const [filteredEpisodes, setFilteredEpisodes] = useState([]);
  const [selectedRange, setSelectedRange] = useState("1-100");

  const [eplisttype, setEplistType] = useState(2);
  const [showSelect, setShowSelect] = useState(false);

  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [episodeData, setEpisodeData] = useState(null);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);  
  const [tmdbId, setTmdbId] = useState(null);
  const [fetchedRanges, setFetchedRanges] = useState(new Set());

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
  const fetchMetadataForRange = async (rangeStr, episodesToUpdate, currentTmdbId) => {
    if (!currentTmdbId || fetchedRanges.has(rangeStr)) return;
    
    // Check if any episode in this range is missing an image
    const missingImages = episodesToUpdate.filter(ep => isDefaultImage(ep.img)).map(ep => ep.number);
    
    if (missingImages.length === 0) {
      setFetchedRanges(prev => new Set(prev).add(rangeStr));
      return;
    }

    setMetaLoading(true);
    try {
      const title = data?.title?.english || data?.title?.romaji || data?.title?.native;
      const response = await getEpisodesMetadata(title, currentTmdbId, missingImages);
      
            if (response.success && response.metadata) {
              const filledCount = Object.keys(response.metadata).length;
              
              // Update episodeData state by merging metadata
        setEpisodeData(prev => {
          if (!prev) return prev;
          return prev.map(provider => ({
            ...provider,
            episodes: Array.isArray(provider.episodes) 
              ? provider.episodes.map(ep => {
                  const meta = response.metadata[ep.number.toString()];
                  if (meta) {
                    return {
                      ...ep,
                      img: meta.thumbnail || ep.img,
                      description: meta.synopsis || ep.description,
                      title: (ep.title && !ep.title.toUpperCase().startsWith('EPISODE')) ? ep.title : meta.title,
                      source: 'tmdb-stitch'
                    };
                  }
                  return ep;
                })
              : {
                  sub: provider.episodes.sub?.map(ep => {
                    const meta = response.metadata[ep.number.toString()];
                    if (meta) return { ...ep, img: meta.thumbnail || ep.img, description: meta.synopsis || ep.description, title: (ep.title && !ep.title.toUpperCase().startsWith('EPISODE')) ? ep.title : meta.title, source: 'tmdb-stitch' };
                    return ep;
                  }),
                  dub: provider.episodes.dub?.map(ep => {
                    const meta = response.metadata[ep.number.toString()];
                    if (meta) return { ...ep, img: meta.thumbnail || ep.img, description: meta.synopsis || ep.description, title: (ep.title && !ep.title.toUpperCase().startsWith('EPISODE')) ? ep.title : meta.title, source: 'tmdb-stitch' };
                    return ep;
                  })
                }
          }));
        });
        
        setFetchedRanges(prev => new Set(prev).add(rangeStr));
      }
    } catch (err) {
      console.error("Metadata fetch error:", err);
    } finally {
      setMetaLoading(false);
    }
  };

      useEffect(() => {
        const fetchepisodes = async () => {
          setloading(true);
          setFetchedRanges(new Set());
          try {
            const title = data?.title?.english || data?.title?.romaji || data?.title?.native;
            const serverUrl = selectedServer?.url || null;
            
            const extraParams = {
              type: data?.type,
              status: data?.status,
              season: data?.season,
              genres: data?.genres?.join(','),
              start_date: data?.startDate?.year ? `${data.startDate.year}-${String(data.startDate.month || 1).padStart(2, '0')}-${String(data.startDate.day || 1).padStart(2, '0')}` : null
            };

            const response = await getEpisodes(id, data?.status === "RELEASING", false, title, serverUrl, extraParams);
            
            const epList = response?.episodes || [];
            const debugLogs = response?.debugLogs;
            
            if (debugLogs) {
              setTmdbId(debugLogs.tmdbId);
            }

            setEpisodeData(epList);

            if (epList && epList.length > 0) {
                const {suboptions, dubLength} = ProvidersMap(epList, defaultProvider, setdefaultProvider);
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
      if (data?.type !== 'MANGA' && data?.status !== 'NOT_YET_RELEASED') {
        fetchepisodes();
      }
    }, [data?.id, selectedServer])

    const handleProviderChange = (event) => {
      setdefaultProvider(event.target.value);
    };

    useEffect(() => {
      const provider = episodeData?.find((i) => i.providerId === defaultProvider);
      const filteredEp = provider?.episodes?.sub 
          ? (subtype === 'sub' ? provider?.episodes?.sub : provider?.episodes?.dub)
          : (subtype === 'dub' ? provider?.episodes?.slice(0, dubcount) : provider?.episodes);
      
      setCurrentEpisodes(filteredEp ?? []);
    }, [subtype, episodeData, defaultProvider]);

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
          if (tmdbId && selectedEpisodes && !fetchedRanges.has(selectedRange)) {
            fetchMetadataForRange(selectedRange, selectedEpisodes, tmdbId);
          }
        } else {
          const initialEpisodes = currentEpisodes.slice(0, 100);
          setFilteredEpisodes(initialEpisodes || null);
          setSelectedRange("1-100");
          if (tmdbId && initialEpisodes && !fetchedRanges.has("1-100")) {
            fetchMetadataForRange("1-100", initialEpisodes, tmdbId);
          }
        }
      }
    }, [currentEpisodes, tmdbId]); // Added tmdbId to ensure it triggers after it's loaded

    const reverseOrder = () => {
      setReversed(!reversed)
    }

    const refreshEpisodes = async () => {
      setloading(true);
      setFetchedRanges(new Set());
      try {
        const title = data?.title?.english || data?.title?.romaji || data?.title?.native;
        const serverUrl = selectedServer?.url || null;
        
        const extraParams = {
          type: data?.type,
          status: data?.status,
          season: data?.season,
          genres: data?.genres?.join(','),
          start_date: data?.startDate?.year ? `${data.startDate.year}-${String(data.startDate.month || 1).padStart(2, '0')}-${String(data.startDate.day || 1).padStart(2, '0')}` : null
        };

        const response = await getEpisodes(id, data?.status === "RELEASING", true, title, serverUrl, extraParams);
        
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
            setFetchedRanges(new Set(["1-100"]));
          }
        }

        setEpisodeData(epList);
        if (epList && epList.length > 0) {
          const {suboptions, dubLength} = ProvidersMap(epList, defaultProvider, setdefaultProvider);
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
      if (currentEpisodes) {
        const episode = data?.nextAiringEpisode ? currentEpisodes?.find((i) => i.number === progress + 1) : currentEpisodes[0]
        if (episode) {
          const watchurl = `/anime/watch/${data?.id}/${episode?.number}?host=${defaultProvider.toUpperCase()}&type=${subtype}`;
          setUrl(watchurl);
        } else {
          setUrl(null);
        }
      }
    }, [currentEpisodes, progress, defaultProvider]);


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
                  <div className='flex items-center gap-2 min-w-[130px] mr-2'>
                      <Select
                          label=""
                          aria-label="API Server"
                          placeholder="Select Server"
                          size="sm"
                          selectedKeys={selectedServer ? [selectedServer.name] : ["auto"]}
                          classNames={{
                            base: "!m-0 !p-0 ",
                            mainWrapper: "p-0 m-0 h-[34px]",
                            trigger: "m-0 !min-h-[34px] !max-w-[125px] pr-0",
                            value: "text-[12px] uppercase font-bold",
                            listbox: "m-0 p-0",
                          }}
                                  renderValue={(items) => {
                                    return items.map((item) => {
                                      const server = servers.find(s => s.name === item.key);
                                        return (
                                          <div key={item.key} className="flex items-center gap-2">
                                            {server?.icon ? (
                                              <div className="w-7 h-7 flex-shrink-0 flex items-center justify-center" dangerouslySetInnerHTML={{ __html: server.icon }} />
                                            ) : null}
                                            <span className="uppercase font-bold whitespace-nowrap text-[12px]">{item.key === "auto" ? "Auto" : item.key}</span>
                                          </div>
                                        );

                                    });
                                  }}
                                  radius="sm"
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const params = new URLSearchParams(searchParams);
                                    
                                    if (val === "auto") {
                                        setSelectedServer(null);
                                        params.set('host', 'ZORO');
                                        toast.success("Switched to Auto Load Balancing");
                                    } else {
                                        const server = servers.find(s => s.name === val);
                                        if (server) {
                                            setSelectedServer(server);
                                            params.set('host', server.name.toUpperCase());
                                            toast.success(`Switched to ${server.name} server`);
                                        }
                                    }
                                    router.replace(`?${params.toString()}`, { scroll: false });
                                }}
                          >
                              <SelectItem key="auto" value="auto">
                                  Auto
                              </SelectItem>
                              {servers.map((server) => (
                                  <SelectItem 
                                    key={server.name} 
                                    value={server.name}
                                    textValue={server.name}
                                  >
                                      <div className="flex items-center gap-2">
                                        {server.icon ? <div className="w-5 h-5 flex-shrink-0 flex items-center justify-center" dangerouslySetInnerHTML={{ __html: server.icon }} /> : null}
                                        <span className="font-bold">{server.name.toUpperCase()} {server.name === myServerAlias ? "(ME)" : ""}</span>
                                      </div>
                                  </SelectItem>
                              ))}
                        </Select>
                  </div>
                  {totalEpisodes > 100 && (
                    <div className="flex flex-col w-[120px] mr-2">
                      <Select
                        label=""
                        aria-label="Episode Range"
                        placeholder={`Episodes`}
                        labelPlacement="outside"
                        selectedKeys={[selectedRange.toString()]}
                        disallowEmptySelection={true}
                        // className="w-[130px] !h-[40px] !py-0"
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
                    <div className="flex w-[100px] flex-col gap-2 mr-2">
                        <Select
                          label=""
                          aria-label="SUB/DUB"
                          placeholder={`SUB/DUB`}
                          labelPlacement="outside"
                          selectedKeys={suboptions?.includes(subtype) ? [subtype] : [suboptions?.[0] || 'sub']}
                          classNames={{
                            base: "!m-0 !p-0 ",
                            mainWrapper: "p-0 m-0 !h-[34px]",
                            trigger: "m-0 !min-h-[34px] !max-w-[100px] pr-0",
                            value: "uppercase text-[12px] font-bold",
                            listbox: "m-0 p-0",
                          }}
                          renderValue={(items) => {
                            return items.map((item) => (
                              <div key={item.key} className="flex items-center gap-1.5">
                                {item.key === 'sub' ? (
                                  <svg viewBox="0 0 32 32" className="w-3.5 h-3.5" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4.6661 6.66699C4.29791 6.66699 3.99943 6.96547 3.99943 7.33366V24.667C3.99943 25.0352 4.29791 25.3337 4.6661 25.3337H27.3328C27.701 25.3337 27.9994 25.0352 27.9994 24.667V7.33366C27.9994 6.96547 27.701 6.66699 27.3328 6.66699H4.6661ZM8.66667 21.3333C8.29848 21.3333 8 21.0349 8 20.6667V11.3333C8 10.9651 8.29848 10.6667 8.66667 10.6667H14C14.3682 10.6667 14.6667 10.9651 14.6667 11.3333V12.6667C14.6667 13.0349 14.3682 13.3333 14 13.3333H10.8C10.7264 13.3333 10.6667 13.393 10.6667 13.4667V18.5333C10.6667 18.607 10.7264 18.6667 10.8 18.6667H14C14.3682 18.6667 14.6667 18.9651 14.6667 19.3333V20.6667C14.6667 21.0349 14.3682 21.3333 14 21.3333H8.66667ZM18 21.3333C17.6318 21.3333 17.3333 21.0349 17.3333 20.6667V11.3333C17.3333 10.9651 17.6318 10.6667 18 10.6667H23.3333C23.7015 10.6667 24 10.9651 24 11.3333V12.6667C24 13.0349 23.7015 13.3333 23.3333 13.3333H20.1333C20.0597 13.3333 20 13.393 20 13.4667V18.5333C20 18.607 20.0597 18.6667 20.1333 18.6667H23.3333C23.7015 18.6667 24 18.9651 24 19.3333V20.6667C24 21.0349 23.7015 21.3333 23.3333 21.3333H18Z" fill="currentColor"></path></svg>
                                ) : (
                                  <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3m7 9c0 3.53-2.61 6.44-6 6.93V21h-2v-3.07c-3.39-.49-6-3.4-6-6.93h2a5 5 0 0 0 5 5a5 5 0 0 0 5-5z" /></svg>
                                )}
                                <span className="uppercase">{item.key}</span>
                              </div>
                            ));
                          }}
                          radius="sm"

                        onChange={handleSubDub}
                        disallowEmptySelection={true}
                      >
                        {suboptions?.map((type) => (
                          <SelectItem 
                            key={type} 
                            value={type} 
                            className="uppercase font-bold"
                            startContent={
                              type === 'sub' ? (
                                <svg viewBox="0 0 32 32" className="w-4 h-4" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4.6661 6.66699C4.29791 6.66699 3.99943 6.96547 3.99943 7.33366V24.667C3.99943 25.0352 4.29791 25.3337 4.6661 25.3337H27.3328C27.701 25.3337 27.9994 25.0352 27.9994 24.667V7.33366C27.9994 6.96547 27.701 6.66699 27.3328 6.66699H4.6661ZM8.66667 21.3333C8.29848 21.3333 8 21.0349 8 20.6667V11.3333C8 10.9651 8.29848 10.6667 8.66667 10.6667H14C14.3682 10.6667 14.6667 10.9651 14.6667 11.3333V12.6667C14.6667 13.0349 14.3682 13.3333 14 13.3333H10.8C10.7264 13.3333 10.6667 13.393 10.6667 13.4667V18.5333C10.6667 18.607 10.7264 18.6667 10.8 18.6667H14C14.3682 18.6667 14.6667 18.9651 14.6667 19.3333V20.6667C14.6667 21.0349 14.3682 21.3333 14 21.3333H8.66667ZM18 21.3333C17.6318 21.3333 17.3333 21.0349 17.3333 20.6667V11.3333C17.3333 10.9651 17.6318 10.6667 18 10.6667H23.3333C23.7015 10.6667 24 10.9651 24 11.3333V12.6667C24 13.0349 23.7015 13.3333 23.3333 13.3333H20.1333C20.0597 13.3333 20 13.393 20 13.4667V18.5333C20 18.607 20.0597 18.6667 20.1333 18.6667H23.3333C23.7015 18.6667 24 18.9651 24 19.3333V20.6667C24 21.0349 23.7015 21.3333 23.3333 21.3333H18Z" fill="currentColor"></path></svg>
                              ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3m7 9c0 3.53-2.61 6.44-6 6.93V21h-2v-3.07c-3.39-.49-6-3.4-6-6.93h2a5 5 0 0 0 5 5a5 5 0 0 0 5-5z" /></svg>
                              )
                            }
                          >
                            {type}
                          </SelectItem>
                        ))}
                      </Select>
                    </div>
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
      {showSelect && (
        <div className={styles.selectmobile}>
            <div className="flex w-[75px] flex-col gap-2 mr-2">
              <Select
                label=""
                aria-label="Switch"
                placeholder={`Switch`}
                labelPlacement="outside"
                selectedKeys={suboptions?.includes(subtype) ? [subtype] : [suboptions?.[0] || 'sub']}
                classNames={{
                  base: "!m-0 !p-0 ",
                  mainWrapper: "p-0 m-0 !h-[34px]",
                  trigger: "m-0 !min-h-[34px] !max-w-[70px] pr-0",
                  value: "",
                  listbox: "m-0 p-0",
                }}
                radius="sm"
                onChange={handleSubDub}
                disallowEmptySelection={true}
              >
                {suboptions?.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </Select>
            </div>
          {totalEpisodes > 100 && (
            <div className="flex flex-col w-[120px] mr-2">
              <Select
                label=""
                aria-label="Episode Range"
                placeholder={`Episodes`}
                labelPlacement="outside"
                selectedKeys={[selectedRange.toString()]}
                disallowEmptySelection={true}
                // className="w-[130px] !h-[40px] !py-0"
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
          )}
          <div className="flex w-[133px] flex-col gap-2 mr-3">
            <Select
              label=""
              aria-label="Switch"
              placeholder={`Switch`}
              labelPlacement="outside"
              selectedKeys={[defaultProvider]}
              // className="max-w-[150px] !h-[40px] !py-0"
              classNames={{
                base: "!m-0 !p-0 ",
                mainWrapper: "p-0 m-0 h-[34px]",
                trigger: "m-0 !min-h-[34px] !max-w-[128px] pr-0",
                value: "",
                listbox: "m-0 p-0",
              }}
              radius="sm"
              onChange={handleProviderChange}
              disallowEmptySelection={true}
            >
              {episodeData?.map((item) => (
                <SelectItem key={item.providerId} value={item.providerId}>
                  {item.providerId}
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
            <div className="text-[17px] font-semibold">
              <p className="text-center mt-4 mb-1">Please Wait... </p>
              <p className="text-center mb-4">Loading Episode Data</p>
            </div>
          )}
        </>
      )}

      {!loading && !filteredEpisodes && (
        <div className="text-[17px] font-semibold">
          <p className="text-center mt-4">Oh no! </p>
          <p className="text-center mb-4">This anime is currently unavailable. Check back later for updates!</p>
        </div>
      )}
      {!loading && (
        <>
          {eplisttype === 3 && (
            <div className={styles.epnumlist}>
              <EpNumList data={data} epdata={filteredEpisodes} defaultProvider={defaultProvider} subtype={subtype} progress={progress}/>
            </div>
          )}
          {eplisttype === 2 && (
            <div className={styles.epimgconist}>
              <EpImgContent data={data} epdata={filteredEpisodes} defaultProvider={defaultProvider} subtype={subtype} progress={progress}/>
            </div>
          )}
          {eplisttype === 1 && (
            <div className={styles.epimagelist}>
              <EpImageList data={data} epdata={filteredEpisodes} defaultProvider={defaultProvider} subtype={subtype} progress={progress}/>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Episodesection;
