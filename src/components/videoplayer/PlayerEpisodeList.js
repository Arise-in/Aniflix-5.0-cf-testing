"use client"
import React, { useEffect, useState } from "react";
import styles from '../../styles/PlayerEpisodeList.module.css'
import { getEpisodes } from "@/actions/episode";
import { ProvidersMap } from "@/utils/EpisodeFunctions";
import { useRouter } from 'next-nprogress-bar';
import EpImgContent from "../Episodelists/EpImgContent";
import EpNumList from "../Episodelists/EpNumList";
import { Select, SelectItem, Tooltip } from "@nextui-org/react";
import Skeleton from "react-loading-skeleton";
import { useSubtype, useServerConfig } from '@/lib/store';
import { useStore } from 'zustand';
import { getServers, getMyServerAlias } from '@/utils/serverConfig';
import { toast } from 'sonner';

function PlayerEpisodeList({ id, data, onprovider, setwatchepdata, epnum }) {
  const subtype = useStore(useSubtype, (state) => state.subtype);
  const { selectedServer, setSelectedServer } = useServerConfig();
  const servers = getServers();
  const myServerAlias = getMyServerAlias();
  const router = useRouter();

  // Reset stale persisted server if it no longer exists in the current server list
  useEffect(() => {
    if (selectedServer && !servers.find(s => s.name === selectedServer.name)) {
      setSelectedServer(null);
    }
  }, []);

    const [loading, setloading] = useState(true);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [showServerMobile, setShowServerMobile] = useState(false);
    const [providerChanged, setProviderChanged] = useState(false);
  const [refreshloading, setRefreshLoading] = useState(false);
  const [eplisttype, setEplistType] = useState(2);
  const [currentPage, setCurrentPage] = useState(1);
  const [filteredEp, setFilteredEp] = useState([]);
  const itemsPerPage = 35;

  const [defaultProvider, setdefaultProvider] = useState("");
  const [suboptions, setSuboptions] = useState(null);
  const [episodeData, setEpisodeData] = useState(null);
  const [dubcount, setDubcount] = useState(0);
  const [currentEpisodes, setCurrentEpisodes] = useState(null);

  useEffect(() => {
    const startIndex = (parseInt(currentPage) - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const slicedep = currentEpisodes?.slice(startIndex, endIndex) || [];
    setFilteredEp(slicedep);
  }, [currentEpisodes, currentPage]);

  useEffect(() => {
    if (epnum) {
      const calculatedPage = Math.ceil(epnum / itemsPerPage);
      setCurrentPage(calculatedPage <= 0 ? 1 : calculatedPage);
    }
  }, [epnum])

  useEffect(() => {
    const listtype = localStorage.getItem('eplisttype');
    if (listtype) {
      if (parseInt(listtype, 10) === 1) {
        setEplistType(2);
      } else {
        setEplistType(parseInt(listtype, 10));
      }
    }
  }, []);


  const handleOptionClick = (option) => {
    setEplistType(option);
    localStorage.setItem('eplisttype', option.toString());
  };

    useEffect(() => {
      const fetchepisodes = async () => {
        try {
          const title = data?.title?.english || data?.title?.romaji || "";
          const serverUrl = selectedServer?.url || null;
          
          // Construct advanced search parameters
          const extraParams = {
            type: data?.type,
            status: data?.status,
            season: data?.season,
            genres: data?.genres?.join(','),
            start_date: data?.startDate?.year ? `${data.startDate.year}-${String(data.startDate.month || 1).padStart(2, '0')}-${String(data.startDate.day || 1).padStart(2, '0')}` : null
          };

            const response = await getEpisodes(id, data?.status === "RELEASING", false, title, serverUrl, extraParams);
            const epList = response?.episodes || [];
            setEpisodeData(epList);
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
          console.log(error)
          setloading(false)
        }
      }
      fetchepisodes();
    }, [id, selectedServer]);


  const handleServerChange = (serverName, subValue) => {
    if (serverName === "auto") {
      setSelectedServer(null);
      toast.success("Switched to Auto Load Balancing");
    } else {
      const server = servers.find(s => s.name === serverName);
      if (server) {
        setSelectedServer(server);
        toast.success(`Switched to ${server.name} server`);
      }
    }
    useSubtype.setState({ subtype: subValue });
  };

  const handleProviderChange = (provider, subvalue = "sub") => {
    setdefaultProvider(provider);
    useSubtype.setState({ subtype: subvalue });
    setProviderChanged(true);
  };

  useEffect(() => {
    setdefaultProvider(onprovider);
    setProviderChanged(true);
  }, [])


  useEffect(() => {
    if (!Array.isArray(episodeData) || episodeData.length === 0) return;
    
    // Find provider with case-insensitive check and fallback to first provider
    let provider = episodeData.find((i) => i.providerId?.toLowerCase() === defaultProvider?.toLowerCase());
    
    if (!provider && !defaultProvider) {
      provider = episodeData[0];
      setdefaultProvider(provider.providerId);
    } else if (!provider && defaultProvider) {
      // If defaultProvider was set but not found, also fallback to first one
      provider = episodeData[0];
    }

    // Simplified for Zoro-only
    const filteredEp = provider?.episodes?.sub 
        ? (subtype === 'sub' ? provider?.episodes?.sub : provider?.episodes?.dub)
        : (subtype === 'dub' ? provider?.episodes?.slice(0, dubcount) : provider?.episodes);

    setwatchepdata(filteredEp);
    setCurrentEpisodes(filteredEp);
    if (filteredEp) {
      setProviderChanged(false);
    }
  }, [episodeData, subtype, defaultProvider]);


  useEffect(() => {
    const currentEp = currentEpisodes?.find(e => e.number === parseInt(epnum));
    if (!providerChanged && currentEp) {
      const epId = currentEp.id || currentEp.episodeId;
      const typeParam = subtype === 'dub' ? `?type=dub` : '';
      const hostParam = defaultProvider && defaultProvider.toUpperCase() !== 'ZORO' ? `${typeParam ? '&' : '?'}host=${defaultProvider.toUpperCase()}` : '';
      const epidParam = epId ? `${(typeParam || hostParam) ? '&' : '?'}epid=${epId}` : '';
      
      router.push(`/anime/watch/${id}/${epnum}${typeParam}${hostParam}${epidParam}`);
    }
  }, [providerChanged, epnum, subtype, id, defaultProvider, currentEpisodes]);

    const refreshEpisodes = async () => {
      setRefreshLoading(true);
      try {
        const serverUrl = selectedServer?.url || null;
        const title = data?.title?.english || data?.title?.romaji || "";
        
        // Construct advanced search parameters
        const extraParams = {
          type: data?.type,
          status: data?.status,
          season: data?.season,
          genres: data?.genres?.join(','),
          start_date: data?.startDate?.year ? `${data.startDate.year}-${String(data.startDate.month || 1).padStart(2, '0')}-${String(data.startDate.day || 1).padStart(2, '0')}` : null
        };

        const response = await getEpisodes(id, data.status === "RELEASING", true, title, serverUrl, extraParams);
        const epList = response?.episodes || [];
        setEpisodeData(epList);

        if (epList) {
          const { suboptions, dubLength } = ProvidersMap(epList);
          setSuboptions(suboptions);
          setDubcount(dubLength);
        }
      setRefreshLoading(false);
    } catch (error) {
      console.error("Error refreshing episodes:", error);
      setRefreshLoading(false);
    }
  };

  const reversetoggle = () => {
    setCurrentPage(1)
    setCurrentEpisodes((prev) => [...prev].reverse());
  }

  return (
    <div className={styles.episodelist}>
      {loading ? (
        <>
          {[1].map((item) => (
            <Skeleton
              key={item}
              className="bg-[#18181b] flex w-full h-[100px] rounded-lg scale-100 transition-all duration-300 ease-out"
            />
          ))}
        </>
      ) : (
                <div className={styles.episodetop}>
                    <div 
                      className={`${styles.episodetopleft} ${currentEpisodes?.find(e => e.number === parseInt(epnum))?.isFiller ? styles.fillerEpisode : ''}`}
                      onClick={() => setIsCollapsed(!isCollapsed)}
                    >
                      <span className={`text-xs lg:text-xs ${currentEpisodes?.find(e => e.number === parseInt(epnum))?.isFiller ? 'opacity-80' : 'opacity-70'}`}>You are Watching</span>
                      <div className="flex flex-col items-center text-center gap-0.5 mt-0.5">
                        <span className={`font-bold text-base flex items-center justify-center gap-2 ${currentEpisodes?.find(e => e.number === parseInt(epnum))?.isFiller ? 'text-black' : 'text-white'}`}>
                          Episode {epnum}
                        </span>
                        <span className={`text-[10px] font-medium ${currentEpisodes?.find(e => e.number === parseInt(epnum))?.isFiller ? 'text-black/60' : 'text-white/50'}`}>
                          If current server doesn't work please try other servers beside.
                        </span>
                      </div>
                    </div>
                <div className={styles.episodetopright} onClick={(e) => e.stopPropagation()}>
                  <button 
                    className={styles.mobileServerToggle} 
                    onClick={() => setShowServerMobile(!showServerMobile)}
                  >
                    <span>{showServerMobile ? 'Hide Servers' : 'Change Server / Type'}</span>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className={`w-4 h-4 transition-transform ${showServerMobile ? 'rotate-180' : ''}`}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                    </svg>
                  </button>
                  <div className={`${styles.serverSectionContent} ${showServerMobile ? styles.showMobile : ''}`}>
                    {suboptions?.includes('sub') && (
                      <div className={styles.episodesub}>
                        <span className={styles.episodetypes}>
                          <svg viewBox="0 0 32 32" className="w-4 h-4" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4.6661 6.66699C4.29791 6.66699 3.99943 6.96547 3.99943 7.33366V24.667C3.99943 25.0352 4.29791 25.3337 4.6661 25.3337H27.3328C27.701 25.3337 27.9994 25.0352 27.9994 24.667V7.33366C27.9994 6.96547 27.701 6.66699 27.3328 6.66699H4.6661ZM8.66667 21.3333C8.29848 21.3333 8 21.0349 8 20.6667V11.3333C8 10.9651 8.29848 10.6667 8.66667 10.6667H14C14.3682 10.6667 14.6667 10.9651 14.6667 11.3333V12.6667C14.6667 13.0349 14.3682 13.3333 14 13.3333H10.8C10.7264 13.3333 10.6667 13.393 10.6667 13.4667V18.5333C10.6667 18.607 10.7264 18.6667 10.8 18.6667H14C14.3682 18.6667 14.6667 18.9651 14.6667 19.3333V20.6667C14.6667 21.0349 14.3682 21.3333 14 21.3333H8.66667ZM18 21.3333C17.6318 21.3333 17.3333 21.0349 17.3333 20.6667V11.3333C17.3333 10.9651 17.6318 10.6667 18 10.6667H23.3333C23.7015 10.6667 24 10.9651 24 11.3333V12.6667C24 13.0349 23.7015 13.3333 23.3333 13.3333H20.1333C20.0597 13.3333 20 13.393 20 13.4667V18.5333C20 18.607 20.0597 18.6667 20.1333 18.6667H23.3333C23.7015 18.6667 24 18.9651 24 19.3333V20.6667C24 21.0349 23.7015 21.3333 23.3333 21.3333H18Z" fill="currentColor"></path></svg>
                          SUB
                        </span>
                              <div className={styles.providerContainer}>
                                <div 
                                  className={`${!selectedServer && subtype === 'sub' ? styles.providerselected : styles.provider}`} 
                                  onClick={() => handleServerChange("auto", "sub")}
                                >
                                  AUTO
                                </div>
                                  {servers.map((server) => {
                                    const isActive = selectedServer?.name === server.name && subtype === 'sub';
                                    return (
                                      <div 
                                        key={server.name} 
                                        className={`${isActive ? styles.providerselected : styles.provider}`} 
                                        onClick={() => handleServerChange(server.name, "sub")}
                                        style={isActive ? { background: `linear-gradient(to right, black, ${server.theme})` } : {}}
                                        onMouseEnter={(e) => {
                                          if (!isActive) {
                                            e.currentTarget.style.background = `linear-gradient(to right, black, ${server.theme}66)`;
                                            e.currentTarget.style.boxShadow = `0 0 10px ${server.theme}44`;
                                          }
                                        }}
                                        onMouseLeave={(e) => {
                                          if (!isActive) {
                                            e.currentTarget.style.background = '';
                                            e.currentTarget.style.boxShadow = '';
                                          }
                                        }}
                                      >
                                              {server.icon ? (
                                                <div 
                                                  className={styles.serverIcon}
                                                  style={{ filter: isActive ? 'none' : 'grayscale(100%) brightness(1.5)' }}
                                                  dangerouslySetInnerHTML={{ __html: server.icon }} 
                                                />
                                          ) : null}
                                          <span className="whitespace-nowrap">{server.name.toUpperCase()} {server.name === myServerAlias ? "(ME)" : ""}</span>
                                        </div>
                                    );
                                  })}
                              </div>
                      </div>
                    )}
                    {suboptions?.includes('dub') && (
                      <div className={styles.episodedub}>
                        <span className={styles.episodetypes}>
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3m7 9c0 3.53-2.61 6.44-6 6.93V21h-2v-3.07c-3.39-.49-6-3.4-6-6.93h2a5 5 0 0 0 5 5a5 5 0 0 0 5-5z" /></svg>
                          DUB
                        </span>
                              <div className={styles.providerContainer}>
                                <div 
                                  className={`${!selectedServer && subtype === 'dub' ? styles.providerselected : styles.provider}`} 
                                  onClick={() => handleServerChange("auto", "dub")}
                                >
                                  AUTO
                                </div>
                                  {servers.map((server) => {
                                    const isActive = selectedServer?.name === server.name && subtype === 'dub';
                                    return (
                                      <div 
                                        key={server.name} 
                                        className={`${isActive ? styles.providerselected : styles.provider}`} 
                                        onClick={() => handleServerChange(server.name, "dub")}
                                        style={isActive ? { background: `linear-gradient(to right, black, ${server.theme})` } : {}}
                                        onMouseEnter={(e) => {
                                          if (!isActive) {
                                            e.currentTarget.style.background = `linear-gradient(to right, black, ${server.theme}66)`;
                                            e.currentTarget.style.boxShadow = `0 0 10px ${server.theme}44`;
                                          }
                                        }}
                                        onMouseLeave={(e) => {
                                          if (!isActive) {
                                            e.currentTarget.style.background = '';
                                            e.currentTarget.style.boxShadow = '';
                                          }
                                        }}
                                      >
                                              {server.icon ? (
                                                <div 
                                                  className={styles.serverIcon}
                                                  style={{ filter: isActive ? 'none' : 'grayscale(100%) brightness(1.5)' }}
                                                  dangerouslySetInnerHTML={{ __html: server.icon }} 
                                                />
                                          ) : null}
                                          <span className="whitespace-nowrap">{server.name.toUpperCase()} {server.name === myServerAlias ? "(ME)" : ""}</span>
                                        </div>
                                    );
                                  })}
                              </div>
                      </div>
                    )}
                  </div>
                </div>

              <div 
                className={`${styles.collapseicon} ${isCollapsed ? styles.collapsed : ''}`}
                onClick={() => setIsCollapsed(!isCollapsed)}
              >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            </div>
          </div>
        )}
        <div className={`${styles.episodebottom} ${isCollapsed ? styles.hidden : ''}`} style={{ maxHeight: isCollapsed ? '0' : '2000px' }}>
        {currentEpisodes?.length === 0 && !loading ? (
          <div className='text-center bg-[#18181b] py-2 rounded-lg'>No episodes found.</div>
        ) : (
          <>
            {loading ? (
              <>
                {[1].map((item) => (
                  <Skeleton
                    key={item}
                    className="bg-[#18181b] flex w-full h-[50px] rounded-lg scale-100 transition-all duration-300 ease-out"
                  />
                ))}
              </>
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
                      <>
                        <Select
                          label=""
                          aria-label="Episode Range"
                          placeholder={`Episodes`}
                          labelPlacement="outside"
                          selectedKeys={[currentPage.toString()]}
                          disallowEmptySelection={true}
                          classNames={{
                            base: "!m-0 !p-0 ",
                            mainWrapper: "p-0 m-0 h-[34px]",
                            trigger: "m-0 !min-h-[30px] w-[120px] pr-0",
                            value: "",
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
                            )
                          })}
                        </Select>
                      </>)}
                    <span
                      className={` cursor-pointer ${eplisttype === 2 ? 'selected' : ''}`}
                      onClick={() => handleOptionClick(2)}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke={`${eplisttype === 2 ? '#ca1313' : 'currentColor'}`} className="w-6 h-6">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122" />
                      </svg>

                    </span>
                    <span
                      className={` cursor-pointer ${eplisttype === 3 ? 'selected' : ''}`}
                      onClick={() => handleOptionClick(3)}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke={`${eplisttype === 3 ? '#ca1313' : 'currentColor'}`} className="w-6 h-6">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
                      </svg>
                    </span>
                    <span onClick={reversetoggle} className="cursor-pointer">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" />
                      </svg>
                    </span>
                  </div>
                </div>
                {eplisttype === 2 && (
                  <div className="mt-3">
                    <EpImgContent data={data} epdata={filteredEp} defaultProvider={defaultProvider} subtype={subtype} epnum={epnum} />
                  </div>
                )}
                {eplisttype === 3 && (
                  <div className={styles.epnumlist}>
                    <EpNumList data={data} epdata={filteredEp} defaultProvider={defaultProvider} subtype={subtype} epnum={epnum} />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default PlayerEpisodeList;
