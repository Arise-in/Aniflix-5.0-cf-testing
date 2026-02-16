"use client"
import React, { useEffect, useState, useMemo, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { getAnimeSources } from '@/actions/source';
import PlayerEpisodeList from './PlayerEpisodeList';
import Player from './VidstackPlayer/player';
import { Spinner } from '@vidstack/react';
import { toast } from 'sonner';
import { useTitle, useNowPlaying, useDataInfo, useServerConfig } from '../../lib/store';
import { useStore } from "zustand";
import { getServers, getMyServerAlias } from '@/utils/serverConfig';
import { Select, SelectItem } from "@nextui-org/react";
import ShareButton from '@/components/ShareButton';

const PLAYER_TIPS = [
    "Press F for fullscreen",
    "Use arrow keys to seek",
    "Press M to mute/unmute",
    "Press Space to play/pause",
    "Double-click for fullscreen",
    "Press C for captions",
    "Scroll to adjust volume",
];

function PlayerComponent({ id, epId, provider, epNum, subdub, data, session, savedep }) {

    const router = useRouter();
    const searchParams = useSearchParams();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const { selectedServer, setSelectedServer } = useServerConfig();
    const myServerAlias = getMyServerAlias();
    const servers = getServers();

    const [episodeData, setepisodeData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [groupedEp, setGroupedEp] = useState(null);
    const [isSynopsisExpanded, setIsSynopsisExpanded] = useState(false);
    const [needsExpansion, setNeedsExpansion] = useState(false);
    const descriptionRef = useRef(null);

    useEffect(() => {
        if (descriptionRef.current) {
            // Check if content exceeds 2 lines (~42px for 13px leading-relaxed)
            // Using 45px as a threshold for 2 lines
            const isOverflowing = descriptionRef.current.scrollHeight > 45;
            setNeedsExpansion(isOverflowing);
        }
    }, [groupedEp?.currentep?.description]);

    const [src, setSrc] = useState(null);
    const [subtitles, setSubtitles] = useState(null);
    const [thumbnails, setThumbnails] = useState(null);
    const [skiptimes, setSkipTimes] = useState(null);
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const [currentQuality, setCurrentQuality] = useState('hd-2');
    const [isPlayerReady, setIsPlayerReady] = useState(false);

    const randomTip = useMemo(() => PLAYER_TIPS[Math.floor(Math.random() * PLAYER_TIPS.length)], [epId]);
    const serverTheme = selectedServer?.theme || servers.find(s => s.name === 'igris')?.theme || '#ff0000';

    const [currentSubdub, setCurrentSubdub] = useState(subdub || 'sub');
    const [resolvedEpId, setResolvedEpId] = useState(epId);

    useEffect(() => {
        if (!epId && episodeData && epNum) {
            const currentEp = episodeData.find(e => e.number === parseInt(epNum));
            if (currentEp) {
                setResolvedEpId(currentEp.id || currentEp.episodeId);
            }
        } else {
            setResolvedEpId(epId);
        }
    }, [epId, episodeData, epNum]);

    useEffect(() => {
        useDataInfo.setState({ dataInfo: data });
        const fetchSources = async () => {
            if (!id || !resolvedEpId) {
                setLoading(true);
                return;
            }
            setError(false);
            setLoading(true);
            
            const effectiveSubdub = subdub || 'sub';
            const effectiveProvider = provider || 'ZORO';
            
            const flow = ['hd-2', 'hd-3', 'hd-1', 'raw'];
            const categoriesToTry = effectiveSubdub === 'dub' ? ['dub', 'sub'] : [effectiveSubdub];
            
            let success = false;
            let usedCategory = effectiveSubdub;

            for (const category of categoriesToTry) {
                if (success) break;
                
                let currentFlowIndex = 0;
                
                if (category !== effectiveSubdub) {
                    console.log(`[DUB FALLBACK] Dub unavailable, falling back to sub`);
                    toast.info('Dub not available, switching to sub', { duration: 3000 });
                }

                while (!success && currentFlowIndex < flow.length) {
                    const quality = flow[currentFlowIndex];
                    let attempts = 0;
                    const maxAttempts = 3;
                    
                    while (!success && attempts < maxAttempts) {
                        attempts++;
                        setRetryCount(attempts);
                        setCurrentQuality(quality.toUpperCase());
                        
                        try {
                            console.log(`[FETCH ATTEMPT] Category: ${category}, Quality: ${quality}, Attempt: ${attempts}/3`);
                            const serverUrl = selectedServer?.url || null;
                            let response = await getAnimeSources(id, effectiveProvider, resolvedEpId, epNum, category, quality, serverUrl);

                            if (response?.sources && response.sources.length > 0) {
                                const sources = response?.sources?.find(i => i.quality === "default" || i.quality === "auto")?.url || 
                                               response?.sources?.find(i => i.quality === "1080p")?.url || 
                                               response?.sources?.find(i => i.type === "hls" || i.isM3U8)?.url ||
                                               response?.sources?.[0]?.url;
                                               
                                if (sources) {
                                    setSrc(sources);
                                    setCurrentSubdub(category);
                                    usedCategory = category;
                                    const download = response?.download;

                                    let subtitlesArray = response.tracks || response.subtitles || [];
                                    const reFormSubtitles = subtitlesArray?.map((i) => ({
                                        src: i?.file || i?.url,
                                        label: i?.label || i?.lang,
                                        kind: i?.kind || (i?.lang?.toLowerCase() === "thumbnails" ? "thumbnails" : "subtitles"),
                                        default: i?.default || (i?.lang === "English"),
                                    }));

                                    setSubtitles(reFormSubtitles?.filter((s) => s.kind !== 'thumbnails'));
                                    
                                    const processedThumbnails = reFormSubtitles?.filter((s) => s.kind === 'thumbnails');
                                    setThumbnails(processedThumbnails);

                                    let skiptime = [];
                                    const intro = response?.intro;
                                    const outro = response?.outro;

                                    if (intro && intro.start !== undefined && intro.end !== undefined && intro.end > 0) {
                                        skiptime.push({
                                            startTime: intro.start,
                                            endTime: intro.end,
                                            text: 'Opening',
                                        });
                                    }
                                    if (outro && outro.start !== undefined && outro.end !== undefined && outro.end > 0) {
                                        skiptime.push({
                                            startTime: outro.start,
                                            endTime: outro.end,
                                            text: 'Ending',
                                        });
                                    }

                                    const episode = {
                                        download: download || null,
                                        skiptimes: skiptime || [],
                                        epId: epId || null,
                                        provider: provider || null,
                                        epNum: epNum || null,
                                        subtype: category,
                                        src: sources,
                                    };

                                    useNowPlaying.setState({ nowPlaying: episode });
                                    setSkipTimes(skiptime);
                                    setLoading(false);
                                    success = true;
                                    break;
                                }
                            }
                        } catch (err) {
                            console.error(`Attempt ${attempts} failed for ${category}/${quality}:`, err);
                        }
                        
                        if (!success && attempts < maxAttempts) {
                            await new Promise(resolve => setTimeout(resolve, 1000));
                        }
                    }
                    
                    if (!success) {
                        currentFlowIndex++;
                        if (currentFlowIndex < flow.length) {
                            console.log(`[FALLBACK] Switching to ${flow[currentFlowIndex]}`);
                        }
                    }
                }
            }

            if (!success) {
                setError(true);
                setLoading(false);
                const episode = {
                    download: null,
                    skiptimes: [],
                    epId: epId || null,
                    provider: provider || null,
                    epNum: epNum || null,
                    subtype: subdub || null,
                };
                useNowPlaying.setState({ nowPlaying: episode });
            }
        };
        fetchSources();
    }, [id, provider, resolvedEpId, epNum, subdub, selectedServer]);

    useEffect(() => {
        if (episodeData) {
            const previousep = episodeData?.find(
                (i) => i.number === parseInt(epNum) - 1
            );
            const nextep = episodeData?.find(
                (i) => i.number === parseInt(epNum) + 1
            );
            const currentep = episodeData?.find(
                (i) => i.number === parseInt(epNum)
            );
            const epdata = {
                previousep,
                currentep,
                nextep,
            }
            setGroupedEp(epdata);
        }
    }, [episodeData, epId, provider, epNum, subdub]);

    const thumbnail = useMemo(() => {
        let thumb = groupedEp?.currentep?.img || groupedEp?.currentep?.image || data?.bannerImage || data?.coverImage?.extraLarge;
        return thumb;
    }, [groupedEp?.currentep?.img, groupedEp?.currentep?.image, data?.bannerImage, data?.coverImage?.extraLarge]);

    return (
        <div className='xl:w-[99%]'>
            <div>
                <div className="mb-2 relative w-full aspect-video rounded-[8px] overflow-hidden bg-black shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
                    {!error && (
                        <div className={`h-full w-full ${!loading && src ? 'block' : 'hidden'}`}>
                            <Player 
                                dataInfo={data} 
                                id={id} 
                                groupedEp={groupedEp} 
                                session={session} 
                                savedep={savedep} 
                                src={src} 
                                subtitles={subtitles} 
                                thumbnails={thumbnails} 
                                skiptimes={skiptimes} 
                                poster={thumbnail}
                                onReady={() => setIsPlayerReady(true)}
                            />
                        </div>
                    )}

                    <AnimatePresence>
                        {(loading || !isPlayerReady || error) && (
                            <motion.div 
                                initial={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.5 }}
                                className="absolute inset-0 z-20 h-full w-full flex items-center justify-center"
                            >
                                {thumbnail && (
                                    <div 
                                        className="absolute inset-0 bg-cover bg-center transition-all duration-700" 
                                        style={{ 
                                            backgroundImage: `url(${thumbnail})`,
                                            filter: error ? 'blur(20px) brightness(0.5)' : 'blur(10px) brightness(0.7)'
                                        }} 
                                    />
                                )}
                                
                                {!loading && error ? (
                                    <div className='relative z-30 w-full h-full flex items-center justify-center p-4'>
                                        <div className="bg-white/10 backdrop-blur-md border border-white/20 p-8 rounded-2xl shadow-2xl max-w-md w-full text-center space-y-4">
                                            <div className="flex justify-center">
                                                <div className="bg-red-500/20 p-4 rounded-full">
                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-10 h-10 text-red-500">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                                                    </svg>
                                                </div>
                                            </div>
                                            <h2 className="text-2xl font-bold text-white tracking-tight">Stream Unavailable</h2>
                                            <p className="text-white/70 text-sm leading-relaxed">
                                                All servers (HD-1, HD-2, HD-3) failed to respond after multiple retries. 
                                                The source might be down or restricted.
                                            </p>
                                            <div className="pt-4">
                                                <button 
                                                    onClick={() => window.location.reload()}
                                                    className="bg-white text-black px-6 py-2.5 rounded-full font-semibold hover:bg-white/90 transition-all active:scale-95 text-sm"
                                                >
                                                    Refresh Page
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="relative z-30 flex flex-col items-center gap-6">
                                        <div className="relative">
                                            <Spinner.Root className="animate-spin" style={{ color: serverTheme }} size={64}>
                                                <Spinner.Track className="opacity-25" width={6} />
                                                <Spinner.TrackFill className="opacity-100" width={6} />
                                            </Spinner.Root>
                                        </div>
                                        <div className="text-center space-y-2">
                                            <p className="text-white font-medium text-lg animate-pulse">
                                                {retryCount > 0 ? `Initializing Player (${retryCount}/3)...` : 'Initializing Player...'}
                                            </p>
                                            {groupedEp?.currentep?.title && (
                                                <p className="text-white/60 text-sm max-w-[300px] truncate">
                                                    {groupedEp.currentep.title}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-center gap-2 w-full mt-2 px-4">
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 flex-shrink-0" style={{ color: serverTheme }}>
                                                <path d="M12 2a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7ZM9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1Zm0-2h6v-1H9v1Z"/>
                                            </svg>
                                            <p className="text-white/50 text-xs italic whitespace-nowrap">
                                                {randomTip}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
                <div className='mt-4 mb-4 mx-2 sm:mx-1 px-1 lg:px-0'>
                    <div className='p-1'>
                        <div className="flex justify-between items-start gap-4">
                            <h2 className={`text-lg sm:text-xl font-bold ${groupedEp?.currentep?.isFiller ? 'text-amber-50' : 'text-white'}`}>{data?.title?.[animetitle] || data?.title?.romaji}</h2>
                            <ShareButton 
                                animeData={data} 
                                episodeData={groupedEp?.currentep ? { epNum: epNum, epId: epId, title: groupedEp.currentep.title } : null}
                                className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors text-white/70 hover:text-white"
                            />
                        </div>
                        <div className='flex items-center gap-2 flex-wrap mt-1'>
                            <span className={`text-sm font-semibold ${groupedEp?.currentep?.isFiller ? 'text-amber-100/70' : 'text-white/70'}`}>{`Episode ${epNum}`}</span>
                            {groupedEp?.currentep?.isFiller && (
                                <span className='text-xs px-2 py-0.5 rounded bg-amber-500 text-black font-bold'>FILLER</span>
                            )}
                            {groupedEp?.currentep?.title && (
                                <span className={`text-sm font-medium ${groupedEp?.currentep?.isFiller ? 'text-amber-100/60' : 'text-white/60'}`}>• {groupedEp?.currentep?.title}</span>
                            )}
                        </div>

                        {groupedEp?.currentep?.description && (
                            <div className='mt-3'>
                                <motion.div
                                    initial={false}
                                    animate={{ 
                                        height: isSynopsisExpanded || !needsExpansion ? 'auto' : '2.6rem',
                                        maskImage: (isSynopsisExpanded || !needsExpansion) 
                                            ? 'none' 
                                            : 'linear-gradient(to bottom, black 0%, black 30%, transparent 100%)',
                                        WebkitMaskImage: (isSynopsisExpanded || !needsExpansion) 
                                            ? 'none' 
                                            : 'linear-gradient(to bottom, black 0%, black 30%, transparent 100%)'
                                    }}
                                    transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
                                    className='relative overflow-hidden'
                                >
                                    <p 
                                        ref={descriptionRef}
                                        className={`text-[13px] leading-relaxed ${groupedEp?.currentep?.isFiller ? 'text-amber-100/60' : 'text-white/60'}`}
                                    >
                                        {groupedEp?.currentep?.description}
                                    </p>
                                </motion.div>
                                
                                {needsExpansion && (
                                    <button 
                                        onClick={() => setIsSynopsisExpanded(!isSynopsisExpanded)}
                                        className={`flex items-center gap-1 mt-1.5 text-[11px] hover:text-white/80 transition-colors font-medium ${groupedEp?.currentep?.isFiller ? 'text-amber-200/40' : 'text-white/40'}`}
                                    >
                                        <span>{isSynopsisExpanded ? 'Show Less' : 'Read More'}</span>
                                        <motion.div
                                            animate={{ rotate: isSynopsisExpanded ? 180 : 0 }}
                                            transition={{ duration: 0.25 }}
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-2.5 h-2.5">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                                            </svg>
                                        </motion.div>
                                    </button>
                                )}
                            </div>
                        )}


                    </div>
                </div>
            </div>
            <div className='w-[98%] mx-auto lg:w-full'>
                <PlayerEpisodeList id={id} data={data} setwatchepdata={setepisodeData} onprovider={provider} epnum={epNum} />
            </div>
        </div>
    )
}

export default PlayerComponent
