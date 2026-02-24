"use client"
import React, { useEffect, useState, useMemo, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { resolveSource } from '@/actions/source';
import { findAniflixMatchByTitles } from '@/utils/aniflixFetcher';
import Player from './VidstackPlayer/player';
import { Spinner } from '@vidstack/react';
import { toast } from 'sonner';
import { useTitle, useNowPlaying, useDataInfo, useServerConfig, useSettings } from '../../lib/store';
import { useStore } from "zustand";
import { getServers, getMyServerAlias } from '@/utils/serverConfig';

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
    const dubLanguage = useServerConfig(s => s.dubLanguage || 'sub');
    const settings = useStore(useSettings, (state) => state.settings);
    const myServerAlias = getMyServerAlias();
    const servers = getServers();

    const [episodeData, setepisodeData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [groupedEp, setGroupedEp] = useState(null);


    // Zoro mode
    const [src, setSrc] = useState(null);
    const [subtitles, setSubtitles] = useState(null);
    const [thumbnails, setThumbnails] = useState(null);
    const [skiptimes, setSkipTimes] = useState(null);

    // Aniflix (iframe) mode
    const [aniflixEmbedUrl, setAniflixEmbedUrl] = useState(null);
    const [aniflixServerName, setAniflixServerName] = useState(null);

    // Cloudio HLS mode — shows a badge over Vidstack player
    const [cloudioMode, setCloudioMode] = useState(false);

    // Shared state
    const [playerMode, setPlayerMode] = useState('zoro'); // 'zoro' | 'aniflix'
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const [currentQuality, setCurrentQuality] = useState('hd-2');
    const [isPlayerReady, setIsPlayerReady] = useState(false);

    // Aniflix match (resolve once per id)
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const aniflixMatchRef = useRef(null);
    const aniflixMatchPromiseRef = useRef(null);

    useEffect(() => {
        let cancelled = false;
        const fetchMatch = async () => {
            const titles = [
                data?.title?.english,
                data?.title?.romaji,
                data?.title?.native,
            ].filter(Boolean);
            const promise = findAniflixMatchByTitles(titles);
            aniflixMatchPromiseRef.current = promise;
            const match = await promise;
            if (!cancelled) {
                setAniflixMatch(match || null);
                aniflixMatchRef.current = match || null;
                aniflixMatchPromiseRef.current = null;
            }
        };
        fetchMatch();
        return () => { cancelled = true; };
    }, [id]);

    const randomTip = useMemo(() => PLAYER_TIPS[Math.floor(Math.random() * PLAYER_TIPS.length)], [epId]);

    // Determine active server theme
    const activeServerTheme = useMemo(() => {
        if (selectedServer?.type === 'aniflix') {
            const srv = servers.find(s => s.name === selectedServer.name);
            return srv?.theme || '#ff9933';
        }
        const zoroSrv = servers.find(s => s.type === 'zoro');
        return zoroSrv?.theme || '#ff0000';
    }, [selectedServer, servers]);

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

    // ── Main source resolution effect ────────────────────────────────────────
    useEffect(() => {
        useDataInfo.setState({ dataInfo: data });

        const fetchSources = async () => {
            if (!id || (!resolvedEpId && selectedServer?.type !== 'aniflix')) {
                setLoading(true);
                return;
            }

            setError(false);
            setLoading(true);
            setIsPlayerReady(false);
            setSrc(null);
            setAniflixEmbedUrl(null);
            setCloudioMode(false);

            const isAniflixServer = selectedServer?.type === 'aniflix';
            const serverName = selectedServer?.name || null;

            // Determine language from subdub / searchParams / selectedServer
            const typeParam = searchParams?.get('type') || subdub || 'sub';
            const language = isAniflixServer
                ? 'hindi'
                : typeParam === 'dub'
                    ? 'english'
                    : typeParam === 'hindi'
                        ? 'hindi'
                        : 'sub';

            // ── Aniflix path ─────────────────────────────────────────────────
            console.log(`[PlayerComponent] Started resolving source.`);
            console.log(`[PlayerComponent] Server:`, serverName, `Is Aniflix:`, isAniflixServer, `Language Param:`, language);

            // For Aniflix path we need the aniflixMatch — reuse already-running fetch if available
            let localMatch = aniflixMatchRef.current;
            if (isAniflixServer && !localMatch) {
                console.log(`[PlayerComponent] Aniflix match missing. Awaiting match fetch...`);
                try {
                    // Reuse the existing promise if it's already running (avoids duplicate fetch)
                    if (aniflixMatchPromiseRef.current) {
                        localMatch = await aniflixMatchPromiseRef.current;
                    } else {
                        const titles = [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);
                        localMatch = await findAniflixMatchByTitles(titles);
                    }
                    aniflixMatchRef.current = localMatch;
                    setAniflixMatch(localMatch);
                    console.log(`[PlayerComponent] Resolved aniflix match:`, localMatch);
                } catch (e) {
                    console.error(`[PlayerComponent] Failed to fetch Aniflix Match:`, e);
                }
            }

            // ── Aniflix path ─────────────────────────────────────────────────
            if (isAniflixServer) {
                setPlayerMode('aniflix');
                try {
                    console.log(`[PlayerComponent] Calling resolveSource with:`, {
                        zoroEpisodeId: resolvedEpId,
                        aniflixMatch: localMatch,
                        episodeNumber: parseInt(epNum),
                        language: 'hindi',
                        server: serverName,
                        quality: 'hd-2',
                    });

                    const result = await resolveSource({
                        zoroEpisodeId: resolvedEpId || null,
                        aniflixMatch: localMatch,
                        episodeNumber: parseInt(epNum),
                        language: 'hindi',
                        server: serverName,
                        quality: 'hd-2',
                    });

                    console.log(`[PlayerComponent] Output of resolveSource for Aniflix:`, result);

                    // ── Cloudio HLS: feed directly into Vidstack (ambient effects work!) ──
                    if (result?.type === 'cloudio-hls' && result.src) {
                        console.log(`[PlayerComponent] Successfully resolved Cloudio HLS:`, result.src);
                        setPlayerMode('zoro'); // use Vidstack player
                        setSrc(result.src);
                        setSubtitles([]);
                        setThumbnails([]);
                        setSkipTimes([]);
                        setCurrentSubdub('dub');
                        setCloudioMode(true); // show Cloudio badge over Vidstack
                        useNowPlaying.setState({
                            nowPlaying: {
                                epId: epId || null,
                                provider: provider || null,
                                epNum: epNum || null,
                                subtype: 'hindi',
                                src: result.src,
                                isAniflix: false,
                                download: result.downloadUrl || null,
                                skiptimes: [],
                            },
                        });
                        setLoading(false);
                        return;
                    }

                    // ── Filemoon / RpmShare: iframe embed ──────────────────────────────
                    if (result?.type === 'aniflix' && result.embedUrl) {
                        console.log(`[PlayerComponent] Successfully resolved Aniflix iframe:`, result.embedUrl);
                        setAniflixEmbedUrl(result.embedUrl);
                        setAniflixServerName(result.serverName);
                        setCurrentSubdub('dub');
                        setIsPlayerReady(true); // no Vidstack — skip the isPlayerReady gate
                        useNowPlaying.setState({
                            nowPlaying: {
                                epId: epId || null,
                                provider: provider || null,
                                epNum: epNum || null,
                                subtype: 'hindi',
                                src: null,       // null prevents VisualEngine from trying HLS on iframe URL
                                isAniflix: true,
                            },
                        });
                        setLoading(false);
                        return;
                    }

                    // Aniflix failed — try Zoro sub as fallback
                    console.warn(`[PlayerComponent] resolveSource returned without valid Cloudio or iframe embed for Aniflix. Trying Zoro fallback.`);
                    toast.error(`${serverName} unavailable, trying Zoro...`, { duration: 3000 });
                } catch (err) {
                    console.error('[PlayerComponent] Error resolving Aniflix source:', err);
                    toast.error(`${serverName} failed, trying Zoro...`, { duration: 3000 });
                }
            }

            // ── Zoro path (default or Aniflix fallback) ──────────────────────
            setPlayerMode('zoro');

            // Use store dubLanguage (set by Dub picker) or fall back to URL param / prop
            const effectiveSubdub = dubLanguage !== 'sub'
                ? (dubLanguage === 'english' ? 'dub' : dubLanguage)
                : (subdub || 'sub');
            const flow = ['hd-2', 'hd-3', 'hd-1', 'raw'];
            const categoriesToTry = effectiveSubdub === 'dub' ? ['dub', 'sub'] : [effectiveSubdub];

            let success = false;
            let usedCategory = effectiveSubdub;

            for (const category of categoriesToTry) {
                if (success) break;

                if (category !== effectiveSubdub) {
                    console.log(`[DUB FALLBACK] Dub unavailable, falling back to sub`);
                    toast.info('Dub not available, switching to sub', { duration: 3000 });
                }

                  let currentFlowIndex = 0;

                  while (!success && currentFlowIndex < flow.length) {
                      const quality = flow[currentFlowIndex];
                      let attempts = 0;
                      const maxAttempts = 2;

                      while (!success && attempts < maxAttempts) {
                          attempts++;
                          setRetryCount(attempts);
                          setCurrentQuality(quality.toUpperCase());

                          try {
                              console.log(`[FETCH ATTEMPT] Category: ${category}, Quality: ${quality}, Attempt: ${attempts}/2`);

                              const result = await resolveSource({
                                  zoroEpisodeId: resolvedEpId,
                                  aniflixMatch: aniflixMatchRef.current,
                                  episodeNumber: parseInt(epNum),
                                  language: category === 'dub' ? 'english' : 'sub',
                                  server: 'Zoro',
                                  quality,
                              });

                            const response = result?.data || result;

                            if (response?.sources && response.sources.length > 0) {
                                const sources =
                                    response.sources.find(i => i.quality === "default" || i.quality === "auto")?.url ||
                                    response.sources.find(i => i.quality === "1080p")?.url ||
                                    response.sources.find(i => i.type === "hls" || i.isM3U8)?.url ||
                                    response.sources[0]?.url;

                                if (sources) {
                                    setSrc(sources);
                                    setCurrentSubdub(category);
                                    usedCategory = category;

                                    const download = response?.download;
                                    let subtitlesArray = response.tracks || response.subtitles || [];
                                    const reFormSubtitles = subtitlesArray.map((i) => ({
                                        src: i?.file || i?.url,
                                        label: i?.label || i?.lang,
                                        kind: i?.kind || (i?.lang?.toLowerCase() === "thumbnails" ? "thumbnails" : "subtitles"),
                                        default: i?.default || (i?.lang === "English"),
                                    }));

                                    setSubtitles(reFormSubtitles.filter((s) => s.kind !== 'thumbnails'));
                                    setThumbnails(reFormSubtitles.filter((s) => s.kind === 'thumbnails'));

                                    let skiptime = [];
                                    const intro = response?.intro;
                                    const outro = response?.outro;

                                    if (intro && intro.start !== undefined && intro.end !== undefined && intro.end > 0) {
                                        skiptime.push({ startTime: intro.start, endTime: intro.end, text: 'Opening' });
                                    }
                                    if (outro && outro.start !== undefined && outro.end !== undefined && outro.end > 0) {
                                        skiptime.push({ startTime: outro.start, endTime: outro.end, text: 'Ending' });
                                    }

                                    useNowPlaying.setState({
                                        nowPlaying: {
                                            download: download || null,
                                            skiptimes: skiptime || [],
                                            epId: epId || null,
                                            provider: provider || null,
                                            epNum: epNum || null,
                                            subtype: category,
                                            src: sources,
                                            isAniflix: false,
                                        },
                                    });

                                    setSkipTimes(skiptime);
                                    setLoading(false);
                                    success = true;
                                    break;
                                }
                            }
                        } catch (err) {
                            console.error(`Attempt ${attempts} failed for ${category}/${quality}:`, err);
                        }
                    }

                    if (!success) {
                        currentFlowIndex++;
                    }
                }
            }

            if (!success) {
                setError(true);
                setLoading(false);
                useNowPlaying.setState({
                    nowPlaying: {
                        download: null,
                        skiptimes: [],
                        epId: epId || null,
                        provider: provider || null,
                        epNum: epNum || null,
                        subtype: subdub || null,
                    },
                });
            }
        };

        fetchSources();
    }, [id, provider, resolvedEpId, epNum, subdub, selectedServer, dubLanguage]);

    useEffect(() => {
        if (episodeData) {
            const previousep = episodeData.find(i => i.number === parseInt(epNum) - 1);
            const nextep = episodeData.find(i => i.number === parseInt(epNum) + 1);
            const currentep = episodeData.find(i => i.number === parseInt(epNum));
            setGroupedEp({ previousep, currentep, nextep });
        }
    }, [episodeData, epId, provider, epNum, subdub]);

    const thumbnail = useMemo(() => {
        return groupedEp?.currentep?.img || groupedEp?.currentep?.image || data?.bannerImage || data?.coverImage?.extraLarge;
    }, [groupedEp?.currentep?.img, groupedEp?.currentep?.image, data?.bannerImage, data?.coverImage?.extraLarge]);

    return (
        <div className='xl:w-[99%]' id="player-container">
            <div>
                <div className="relative w-full aspect-video rounded-[8px] overflow-hidden bg-black shadow-[0_12px_32px_rgba(0,0,0,0.6)]">

                    {/* ── Zoro Vidstack player ──────────────────────────────── */}
                    {!error && playerMode === 'zoro' && (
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
                            {/* Cloudio Hindi Dub badge — shown when stream came from Cloudio HLS */}
                            {cloudioMode && !loading && (
                                <div
                                    className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border pointer-events-none"
                                    style={{ background: '#a855f733', borderColor: '#a855f755' }}
                                >
                                    Cloudio · Hindi Dub
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── Aniflix iframe embed ──────────────────────────────── */}
                    {!error && playerMode === 'aniflix' && !loading && aniflixEmbedUrl && (
                        <div className="h-full w-full relative">
                            <iframe
                                src={aniflixEmbedUrl}
                                className="w-full h-full border-0"
                                allowFullScreen
                                allow="autoplay; fullscreen; picture-in-picture"
                                title={`Episode ${epNum} - Hindi Dub (${aniflixServerName})`}
                                onLoad={() => setIsPlayerReady(true)}
                            />
                            {/* Server badge */}
                            <div
                                className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border"
                                style={{ background: `${activeServerTheme}33`, borderColor: `${activeServerTheme}55` }}
                            >
                                {aniflixServerName} · Hindi Dub
                            </div>
                        </div>
                    )}

                    {/* ── Loading / Error overlay ───────────────────────────── */}
                    <AnimatePresence>
                        {(loading || (playerMode === 'zoro' && !isPlayerReady && !error) || error) && (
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
                                                {playerMode === 'aniflix'
                                                    ? 'Hindi dub is not available for this episode. Please try a different server or switch to Sub/English dub.'
                                                    : 'All servers (HD-1, HD-2, HD-3) failed to respond after multiple retries. The source might be down or restricted.'}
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
                                            <Spinner.Root className="animate-spin" style={{ color: activeServerTheme }} size={64}>
                                                <Spinner.Track className="opacity-25" width={6} />
                                                <Spinner.TrackFill className="opacity-100" width={6} />
                                            </Spinner.Root>
                                        </div>
                                        <div className="text-center space-y-2">
                                            <p className="text-white font-medium text-lg animate-pulse">
                                                {playerMode === 'aniflix'
                                                    ? `Loading Hindi Dub...`
                                                    : cloudioMode
                                                        ? `Loading Cloudio HLS...`
                                                        : retryCount > 0
                                                            ? `Initializing Player (${retryCount}/3)...`
                                                            : 'Initializing Player...'}
                                            </p>
                                            {groupedEp?.currentep?.title && (
                                                <p className="text-white/60 text-sm max-w-[300px] truncate">
                                                    {groupedEp.currentep.title}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-center gap-2 w-full mt-2 px-4">
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 flex-shrink-0" style={{ color: activeServerTheme }}>
                                                <path d="M12 2a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7ZM9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1Zm0-2h6v-1H9v1Z" />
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
            </div>
        </div>
    )
}

export default PlayerComponent
