"use client"
// ─────────────────────────────────────────────────────────────────────────────
// PlayerComponent — Optimized
// Strategy:
//   1. All multi-setter "mode switches" go through a single useReducer dispatch
//   2. Every async effect gets an AbortController / isCancelled guard
//   3. Episode list lookups use a Map (O(1)) built once per episodeData change
//   4. Module-level buffers are namespaced by a stable sessionKey to prevent
//      cross-anime / cross-HMR poisoning
//   5. Stale closure values read inside async callbacks use ref snapshots
// ─────────────────────────────────────────────────────────────────────────────

import React, {
    useEffect, useState, useMemo, useRef, useCallback, useReducer,
} from 'react'
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { resolveSource } from '@/actions/source';
import Player from './VidstackPlayer/player';
import BeruPlayer from './BeruPlayer';
import { toast } from 'sonner';
import { solveIgrisPow } from '@/utils/extractors/servers/igrisPow';
import {
    useTitle, useNowPlaying, useDataInfo, useServerConfig,
    useSettings, useServerAvailability, useWatchRoute,
    useEpisodeBundleStore, useSubtype
} from '../../lib/store';
import { useAuth } from '@/components/providers/AuthContext';
import useVideoProgressSave from '@/utils/VideoProgressSave';
import { getServers, getMyServerAlias } from '@/utils/serverConfig';
import { updateEp } from '@/lib/EpHistoryfunctions';
import {
    buildWatchUrl, isHindiServerName, isIgrisServerName,
    normalizeServerName, normalizeWatchType, parseWatchRoute,
} from '@/utils/watchUrl';
import { getBundleEpisode, buildServerAvailability } from '@/lib/episodeBundleClient';
import BrandSpinner from '@/components/BrandSpinner';
import { useEconomyStore } from '@/lib/store';
import { EconomyWatchBanner } from '@/components/economy/EconomyWidgets';
import { useMobilePortrait } from './useMobilePortrait';

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const PLAYER_TIPS = Object.freeze([
    "Press F for fullscreen",
    "Use arrow keys to seek",
    "Press M to mute/unmute",
    "Press Space to play/pause",
    "Double-click for fullscreen",
    "Press C for captions",
    "Scroll to adjust volume",
]);

const MAX_ZORO_RETRIES = 3;
const MAX_BUFFER_SIZE = 50;
const ANIFLIX_IFRAME_TIMEOUT_MS = 15_000;
const INTRO_SKIP_VISIBILITY_MS = 30_000;

// ─────────────────────────────────────────────────────────────────────────────
// Module-level buffer — scoped per sessionKey to prevent cross-anime poisoning
// ─────────────────────────────────────────────────────────────────────────────

const _serverBuffer = {};
const _prefetchPromises = {};

// Stable session key: regenerated on module load (survives HMR correctly)
const _sessionKey = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

function _makeBufferKey(animeId, epNum) {
    return `${_sessionKey}:${animeId}:${epNum}`;
}

function _evictStaleBuffers(buf) {
    const keys = Object.keys(buf);
    if (keys.length <= MAX_BUFFER_SIZE) return;
    const evictCount = Math.ceil(MAX_BUFFER_SIZE * 0.2);
    keys.slice(0, evictCount).forEach(k => delete buf[k]);
}

function getPrefetchKey(animeId, epNum) {
    _evictStaleBuffers(_serverBuffer);
    _evictStaleBuffers(_prefetchPromises);
    return _makeBufferKey(animeId, epNum);
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure normalizers — no side-effects, referentially transparent
// ─────────────────────────────────────────────────────────────────────────────

function normalizeImageSource(value) {
    if (!value) return null;
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return normalizeImageSource(value[0]);
    if (typeof value === 'object') {
        for (const key of ['extraLarge', 'large', 'medium', 'original', 'preview',
            'thumbnail', 'url', 'src', 'path', 'file', 'image', 'img']) {
            const result = normalizeImageSource(value[key]);
            if (result) return result;
        }
    }
    return null;
}

function getEpisodeNumber(episode) {
    if (!episode) return null;
    const raw = episode.number ?? episode.episode ?? episode.ep ??
        episode.episodeNumber ?? episode.ep_no ?? episode.epNo ?? episode.epNum;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
}

function resolveEpisodeTitle(title) {
    if (!title) return null;
    if (typeof title === 'string') return title;
    if (typeof title === 'number') return String(title);
    if (Array.isArray(title)) {
        for (const entry of title) {
            const r = resolveEpisodeTitle(entry);
            if (r) return r;
        }
        return null;
    }
    if (typeof title === 'object') {
        for (const key of ['en', 'x-jat', 'english', 'romaji', 'ja', 'jp', 'native',
            'userPreferred', 'title', 'name']) {
            const r = resolveEpisodeTitle(title[key]);
            if (r) return r;
        }
        for (const v of Object.values(title)) {
            const r = resolveEpisodeTitle(v);
            if (r) return r;
        }
    }
    return null;
}

function normalizeEpisode(entry) {
    if (!entry) return null;
    const img = normalizeImageSource(
        entry.img || entry.image || entry.thumbnail || entry.poster || entry.coverImage
    );
    const title = resolveEpisodeTitle(entry.title || entry.ep_title);
    const number = getEpisodeNumber(entry);
    return {
        ...entry,
        number: number ?? entry.number ?? entry.episode ?? entry.ep_no ?? null,
        img: img ?? null,
        image: img ?? null,
        title: title ?? entry.ep_title ?? null,
        description: entry.synopsis || entry.description || entry.overview ||
            entry.summary || entry.desc || null,
    };
}

function extractZoroEpisodeId(entry) {
    if (!entry) return null;
    const direct = entry.id || entry.episodeId || entry.zoro_episode_id ||
        entry.zoroEpisodeId || entry.zoroId;
    if (direct) return direct;
    const lists = [...(entry.servers?.jap ?? []), ...(entry.servers?.eng ?? [])];
    for (const srv of lists) {
        const name = normalizeServerName(srv.server_name || srv.server_alias || srv.name);
        if ((name === 'Anikai' || name === 'Zoro') && srv.link) return srv.link;
    }
    return null;
}

function normalizeDirectTrack(track) {
    return (track === 'dub' || track === 'hindi') ? 'dub' : 'sub';
}

// ─────────────────────────────────────────────────────────────────────────────
// Subtitle / source builders — extracted to prevent re-declaration on each render
// ─────────────────────────────────────────────────────────────────────────────

function buildSubtitleEntry(item) {
    const src = item?.url || item?.file || item?.src || null;
    if (!src) return null;
    return {
        src, file: src, url: src,
        label: item?.label || item?.lang || 'Subtitle',
        kind: item?.kind === 'thumbnails' ? 'thumbnails' : 'subtitles',
        default: item?.default === true,
        srcLang: item?.srcLang || item?.srclang || item?.lang || null,
        srclang: item?.srcLang || item?.srclang || item?.lang || null,
    };
}

function buildSkipEntry(range, text) {
    if (!range || !(Number(range.end) > Number(range.start))) return null;
    return {
        startTime: Number(range.start) || 0,
        endTime: Number(range.end) || 0,
        text,
    };
}

function buildDirectPlaybackPayload({ payload, serverLabel, track = 'sub', fallbackDownload = null }) {
    const directUrl = payload?.proxiedStreamUrl || payload?.streamUrl || payload?.url || null;
    if (!directUrl) return null;

    const isDub = normalizeDirectTrack(track) === 'dub';
    const subtitles = (payload?.subtitles ?? []).map(buildSubtitleEntry).filter(Boolean);
    const thumbnails = payload?.spritesheet
        ? [{
            src: payload.spritesheet, file: payload.spritesheet,
            url: payload.spritesheet, label: 'Thumbnails', kind: 'thumbnails'
        }]
        : [];

    const skipTimes = [
        buildSkipEntry(payload?.skipTimes?.intro || payload?.skipIntro, 'Opening'),
        buildSkipEntry(payload?.skipTimes?.outro || payload?.skipOutro, 'Ending'),
    ].filter(Boolean);

    const source = {
        streamUrl: directUrl,
        download: fallbackDownload || directUrl,
        link: fallbackDownload || directUrl,
        mp4: payload?.isM3U8 ? null : directUrl,
        resolution: payload?.resolution || 'auto',
        quality: payload?.quality || payload?.resolution || 'auto',
        type: payload?.isM3U8 ? 'hls' : 'auto',
        isM3U8: payload?.isM3U8 === true,
        isDub,
        serverLabel,
    };

    return {
        sources: [source],
        downloads: [{ ...source, download: fallbackDownload || directUrl, link: fallbackDownload || directUrl }],
        subtitles: subtitles.filter(s => s.kind !== 'thumbnails'),
        thumbnails: [...thumbnails, ...subtitles.filter(s => s.kind === 'thumbnails')],
        skiptimes: skipTimes,
        streamUrl: directUrl,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Player state reducer — eliminates sequential setState re-render cascades
// ─────────────────────────────────────────────────────────────────────────────

const INITIAL_PLAYER_STATE = {
    playerMode: 'zoro',       // 'zoro' | 'aniflix' | 'direct' | 'embed'
    src: null,
    aniflixEmbedUrl: null,
    aniflixServerName: null,
    directEmbedUrl: null,
    directSources: [],
    directDownloads: [],
    directServerLabel: null,
    subtitles: null,
    thumbnails: null,
    skiptimes: null,
    zoroDownloadUrl: null,
    zoroSources: [],
    isPlayerReady: false,
    loading: true,
    error: false,
    errorMessage: null,
    currentSubdub: 'sub',
    cloudioMode: false,
};

function playerReducer(state, action) {
    switch (action.type) {
        case 'RESET_FOR_FETCH':
            return {
                ...INITIAL_PLAYER_STATE,
                currentSubdub: action.subdub ?? state.currentSubdub,
                playerMode: action.playerMode ?? 'zoro',
            };

        case 'SET_ZORO_SOURCE':
            return {
                ...state,
                playerMode: 'zoro',
                src: action.src,
                subtitles: action.subtitles,
                thumbnails: action.thumbnails,
                skiptimes: action.skiptimes,
                zoroDownloadUrl: action.downloadUrl,
                zoroSources: action.qualitySources,
                currentSubdub: action.category,
                cloudioMode: false,
                loading: false,
                isPlayerReady: false, // Player fires onReady itself
                error: false,
                errorMessage: null,
            };

        case 'SET_CLOUDIO_SOURCE':
            return {
                ...state,
                playerMode: 'zoro',
                src: action.src,
                subtitles: [],
                thumbnails: [],
                cloudioMode: true,
                currentSubdub: 'dub',
                loading: false,
                isPlayerReady: false,
                error: false,
                errorMessage: null,
            };

        case 'SET_ANIFLIX_EMBED':
            return {
                ...state,
                playerMode: 'aniflix',
                aniflixEmbedUrl: action.embedUrl,
                aniflixServerName: action.serverName,
                currentSubdub: action.subdub ?? state.currentSubdub,
                isPlayerReady: true,
                loading: false,
                src: null,
                directEmbedUrl: null,
                cloudioMode: false,
                error: false,
                errorMessage: null,
            };

        case 'SET_DIRECT_PLAYBACK':
            return {
                ...state,
                playerMode: 'direct',
                directSources: action.sources,
                directDownloads: action.downloads,
                directServerLabel: action.serverLabel,
                subtitles: action.subtitles,
                thumbnails: action.thumbnails,
                skiptimes: action.skiptimes ?? state.skiptimes,
                currentSubdub: action.subdub ?? state.currentSubdub,
                src: null,
                aniflixEmbedUrl: null,
                directEmbedUrl: null,
                cloudioMode: false,
                loading: false,
                isPlayerReady: false,
                error: false,
                errorMessage: null,
            };

        case 'SET_EMBED_FALLBACK':
            return {
                ...state,
                playerMode: 'embed',
                directEmbedUrl: action.embedUrl,
                directSources: [],
                directDownloads: [],
                isPlayerReady: true,
                loading: false,
                error: false,
                errorMessage: null,
            };

        case 'SET_ERROR':
            return {
                ...state,
                error: true,
                errorMessage: action.message ?? null,
                loading: false,
            };

        case 'CLEAR_ERROR':
            return { ...state, error: false, errorMessage: null };

        case 'SET_LOADING':
            return { ...state, loading: action.value };

        case 'SET_PLAYER_READY':
            return { ...state, isPlayerReady: action.value };

        case 'SET_SUBDUB':
            return state.currentSubdub === action.subdub ? state : { ...state, currentSubdub: action.subdub };

        case 'SET_SRC':
            return { ...state, src: action.src };

        case 'SET_SKIPTIMES':
            // Only update if incoming is non-empty, preserving existing skip times
            if (!action.skiptimes?.length && state.skiptimes?.length) return state;
            return { ...state, skiptimes: action.skiptimes };

        case 'SET_ANIFLIX_EMBED_URL_ONLY':
            return { ...state, aniflixEmbedUrl: action.embedUrl };

        case 'CLEAR_ANIFLIX':
            return {
                ...state,
                aniflixEmbedUrl: null,
                aniflixServerName: null,
                playerMode: 'zoro',
            };

        default:
            return state;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Prefetch helpers
// ─────────────────────────────────────────────────────────────────────────────

function prefetchAllServers(titles, epNum, animeId) {
    const key = getPrefetchKey(animeId, epNum);
    if (_prefetchPromises[key]) return _prefetchPromises[key];

    const params = new URLSearchParams();
    const isAniflixOnly = typeof animeId === 'string' && animeId.startsWith('a') && !isNaN(animeId.slice(1));

    if (isAniflixOnly) {
        params.set('aid', animeId.slice(1));
    } else {
        titles.filter(Boolean).forEach(t => params.append('titles[]', t));
        if (!isNaN(Number(animeId))) params.set('anilistId', String(animeId));
    }
    params.set('ep', String(epNum));

    const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
    const apiUrl = workerUrl
        ? `${workerUrl}/api/aniflix/prefetch?${params}`
        : `/api/aniflix/prefetch?${params}`;

    const promise = fetch(apiUrl)
        .then(r => r.ok ? r.json() : null)
        .then(json => {
            if (!json) { delete _prefetchPromises[key]; return null; }
            if (!json.match) { _serverBuffer[key] = {}; delete _prefetchPromises[key]; return json; }
            _serverBuffer[key] = json.results || {};
            return json;
        })
        .catch(e => {
            console.error('[Prefetch] error:', e);
            delete _prefetchPromises[key];
            return null;
        });

    _prefetchPromises[key] = promise;
    return promise;
}

function getBufferedEmbed(animeId, epNum, serverName, track = null) {
    const key = getPrefetchKey(animeId, epNum);
    const entry = _serverBuffer[key]?.[serverName];
    if (!entry?.available) return null;
    if (track === 'hindi' && entry.hindi) return entry.hindi;
    if (track === 'dub' && entry.dub) return entry.dub;
    if (track === 'sub' && entry.sub) return entry.sub;
    return entry.embedUrl || null;
}

// ─────────────────────────────────────────────────────────────────────────────
// DownloadMenu — extracted, stable, no parent-state coupling
// ─────────────────────────────────────────────────────────────────────────────

const ExternalLinkIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-50 flex-shrink-0">
        <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Z" clipRule="evenodd" />
        <path fillRule="evenodd" d="M6.194 12.753a.75.75 0 0 0 1.06.053L16.5 4.44v2.81a.75.75 0 0 0 1.5 0v-4.5a.75.75 0 0 0-.75-.75h-4.5a.75.75 0 0 0 0 1.5h2.553l-9.056 8.194a.75.75 0 0 0-.053 1.06Z" clipRule="evenodd" />
    </svg>
);

function DownloadMenuItem({ item, prefix, onClose }) {
    return (
        <a
            href={item.download || item.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer no-underline block"
        >
            <span>
                {item.resolution
                    ? `${item.resolution}p${prefix === 'dub' ? ' · Dub' : ''}`
                    : item.quality || `Download${prefix === 'dub' ? ' · Dub' : ''}`}
            </span>
            <ExternalLinkIcon />
        </a>
    );
}

function DownloadMenu({ downloads = [], sources = [] }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return;
        const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [open]);

    const items = useMemo(() => {
        if (downloads.length > 0) return downloads;
        return sources
            .filter(s => s?.download || s?.streamUrl)
            .map(s => ({
                resolution: s.resolution,
                isDub: s.isDub,
                download: s.download || s.streamUrl,
                link: s.download || s.streamUrl,
            }));
    }, [downloads, sources]);

    if (items.length === 0) return null;

    const subItems = items.filter(d => !d.isDub);
    const dubItems = items.filter(d => d.isDub);
    const close = () => setOpen(false);

    return (
        <div ref={ref} className="relative inline-block">
            <button
                onClick={() => setOpen(v => !v)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer"
                style={{ background: 'rgba(59,130,246,0.2)', borderColor: 'rgba(59,130,246,0.4)' }}
                title="Download"
            >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-80">
                    <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z" />
                    <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
                </svg>
                <span>Download</span>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`}>
                    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z" clipRule="evenodd" />
                </svg>
            </button>

            {open && (
                <div
                    className="absolute top-full left-0 mt-1 min-w-[150px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)] z-30"
                    style={{ background: 'rgba(10,10,14,0.95)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}
                >
                    {subItems.length > 0 && (
                        <>
                            <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30">Sub</div>
                            {subItems.map((d, i) => <DownloadMenuItem key={`sub-${i}`} item={d} prefix="sub" onClose={close} />)}
                        </>
                    )}
                    {dubItems.length > 0 && (
                        <>
                            <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30 border-t border-white/5">Dub</div>
                            {dubItems.map((d, i) => <DownloadMenuItem key={`dub-${i}`} item={d} prefix="dub" onClose={close} />)}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// SkipIntroButton — extracted to prevent inline recreation
// ─────────────────────────────────────────────────────────────────────────────

function SkipIntroButton({ onSkip }) {
    return (
        <button
            type="button"
            onClick={onSkip}
            className="absolute right-4 top-16 z-30 rounded-full border border-white/10 bg-white/8 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/12 cursor-pointer active:scale-95 flex items-center gap-1.5"
        >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="5,4 15,12 5,20" fill="currentColor" stroke="none" />
                <line x1="19" y1="5" x2="19" y2="19" />
            </svg>
            Skip Intro
        </button>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// useEpisodeMap — O(1) episode lookup via Map, rebuilt only on episodeData change
// ─────────────────────────────────────────────────────────────────────────────

function useEpisodeMap(episodeData) {
    return useMemo(() => {
        if (!Array.isArray(episodeData)) return new Map();
        const map = new Map();
        for (const ep of episodeData) {
            const num = getEpisodeNumber(ep);
            if (num != null) map.set(num, ep);
        }
        return map;
    }, [episodeData]);
}

// ─────────────────────────────────────────────────────────────────────────────
// useGroupedEpisode — derives prev/current/next from the O(1) map
// ─────────────────────────────────────────────────────────────────────────────

function useGroupedEpisode(episodeMap, epNum) {
    return useMemo(() => {
        if (!episodeMap.size || !epNum) return null;
        const n = Number.parseInt(epNum, 10);
        return {
            previousep: normalizeEpisode(episodeMap.get(n - 1) ?? null),
            currentep: normalizeEpisode(episodeMap.get(n) ?? null),
            nextep: normalizeEpisode(episodeMap.get(n + 1) ?? null),
        };
    }, [episodeMap, epNum]);
}

// ─────────────────────────────────────────────────────────────────────────────
// useStableRef — keeps a ref in sync with a value without triggering effects
// ─────────────────────────────────────────────────────────────────────────────

function useStableRef(value) {
    const ref = useRef(value);
    ref.current = value;
    return ref;
}

// ─────────────────────────────────────────────────────────────────────────────
// PlayerComponent
// ─────────────────────────────────────────────────────────────────────────────

function PlayerComponent({
    id, epId: propEpId, provider: propProvider, epNum: propEpNum,
    subdub: propSubdub, data, episodeData: initialEpisodeData,
    session, savedep, prefetchSeed, directStreamData, isInstant,
}) {
    const { user, userProfile } = useAuth();
    const [, UpdateVideoProgress] = useVideoProgressSave();
    const watchSession = useEconomyStore(s => s.watchSession);
    const searchParams = useSearchParams();

    // ── Store selectors (stable references) ──
    const animetitle = useTitle(s => s.animetitle) ?? 'english';
    const selectedServer = useServerConfig(s => s.selectedServer) ?? null;
    const setSelectedServer = useServerConfig(s => s.setSelectedServer);
    const setDubLanguage = useServerConfig(s => s.setDubLanguage);
    const setSubtype = useSubtype(s => s.setSubType);
    const manualHindiServer = useServerConfig(s => s.manualHindiServer);
    const setManualHindiServer = useServerConfig(s => s.setManualHindiServer);
    const clearManualHindiServer = useServerConfig(s => s.clearManualHindiServer);
    const routeAnimeId = useWatchRoute(s => s.animeId);
    const routeEpNum = useWatchRoute(s => s.epNum);
    const routeEpId = useWatchRoute(s => s.epId);
    const routeType = useWatchRoute(s => s.type);
    const routeServer = useWatchRoute(s => s.server);
    const setWatchRoute = useWatchRoute(s => s.setRoute);
    const settings = useSettings(s => s.settings) ?? {};
    const servers = getServers();
    const isMobilePortrait = useMobilePortrait();
    const setGlobalAvailability = useServerAvailability(s => s.setAvailability);
    const resetGlobalAvailability = useServerAvailability(s => s.resetAvailability);

    // ── Player state (single reducer — no cascade re-renders) ──
    const [ps, dispatch] = useReducer(playerReducer, INITIAL_PLAYER_STATE);

    // ── Derived player flags ──
    const isDirectSharedPlayerMode = ps.playerMode === 'direct';
    const hasSharedBeruSource = isDirectSharedPlayerMode && ps.directSources.length > 0;
    const sharedBeruTrack = useMemo(() => normalizeDirectTrack(ps.currentSubdub), [ps.currentSubdub]);

    // ── Supplemental state (not part of playback pipeline) ──
    const [episodeData, setEpisodeData] = useState(initialEpisodeData ?? null);
    const [showBuffer, setShowBuffer] = useState(true);
    const [showZoroQualityMenu, setShowZoroQualityMenu] = useState(false);
    const [isIntroSkipVisible, setIsIntroSkipVisible] = useState(false);
    const [prefetchDone, setPrefetchDone] = useState(false);
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const [serverAvailability, setServerAvailability] = useState({});
    const [resolvedEpId, setResolvedEpId] = useState(propEpId ?? null);
    const [DotmLoaderComponent, setDotmLoaderComponent] = useState(null);

    // ── Stable refs (never trigger re-renders) ──
    const bufferTimerRef = useRef(null);
    const prefetchKeyRef = useRef(null);
    const aniflixIframeTimeoutRef = useRef(null);
    const aniflixReadyRef = useRef(false);
    const aniflixMatchRef = useRef(null);
    const autoSwitchedRef = useRef(null);
    const lastFetchKeyRef = useRef(null);
    const lastResolvedRef = useRef(null);
    const zoroRetryRef = useRef(0);
    const zoroRetryInFlightRef = useRef(false);
    const lastZoroKeyRef = useRef(null);
    const failedFallbackRef = useRef(new Set());
    const serverAvailabilityRef = useRef({});
    const lastDirectLoadRef = useRef(null);
    const mountedRef = useRef(true);
    const megaPlayTimeRef = useRef(0);
    const megaPlayDurationRef = useRef(0);
    const megaPlayStartTimeRef = useRef(Date.now());
    const introSkipTimerRef = useRef(null);
    const zoroQualityMenuRef = useRef(null);
    const fetchAbortRef = useRef(null); // AbortController for in-flight fetches

    // Stable refs for values read inside async closures
    const serverAvailabilitySnap = useStableRef(serverAvailability);
    const currentSubdubSnap = useStableRef(ps.currentSubdub);
    const thumbnailSnap = useStableRef(null); // populated below

    // ── Route derivation ──
    const isAniflixOnlyId = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
    const propRouteType = normalizeWatchType(propSubdub || 'sub');
    const propRouteServer = propRouteType === 'hindi'
        ? (isHindiServerName(propProvider) ? propProvider : null)
        : normalizeServerName(propProvider ?? null);
    const isRouteForCurrentAnime = routeAnimeId && String(routeAnimeId) === String(id);
    const routeTypeNormalized = normalizeWatchType(routeType || propRouteType);
    const routeServerNormalized = normalizeServerName(routeServer ?? null);

    const epNum = useMemo(() =>
        isRouteForCurrentAnime && routeEpNum ? String(routeEpNum) : String(propEpNum || 1),
        [isRouteForCurrentAnime, routeEpNum, propEpNum]
    );
    const epId = isRouteForCurrentAnime ? (routeEpId ?? null) : propEpId;
    const provider = isRouteForCurrentAnime ? (routeServer ?? null) : propProvider;
    const subdub = isRouteForCurrentAnime ? (routeType ?? propSubdub) : propSubdub;

    const bundle = useEpisodeBundleStore(s => s.bundle);
    const bundleAnilistId = useEpisodeBundleStore(s => s.anilistId);
    const bundleLoading = useEpisodeBundleStore(s => s.loading);
    const isBundleValid = bundleAnilistId && String(bundleAnilistId) === String(id);
    const bundleEpisode = useMemo(() => isBundleValid ? getBundleEpisode(bundle, epNum) : null, [bundle, epNum, isBundleValid]);

    // ── Episode data merging ──
    useEffect(() => { if (initialEpisodeData) setEpisodeData(initialEpisodeData); }, [initialEpisodeData]);
    useEffect(() => {
        if (!episodeData && !isAniflixOnlyId && bundle?.anime?.episodes?.length) {
            setEpisodeData(bundle.anime.episodes);
        }
    }, [episodeData, isAniflixOnlyId, bundle]);

    // ── O(1) episode lookups ──
    const episodeMap = useEpisodeMap(episodeData);
    const groupedEp = useGroupedEpisode(episodeMap, epNum);

    // ── Thumbnail derivation ──
    const thumbnail = useMemo(() => {
        const epImg = normalizeImageSource(
            groupedEp?.currentep?.img || groupedEp?.currentep?.image || groupedEp?.currentep?.thumbnail
        );
        const fallback = normalizeImageSource(data?.bannerImage || data?.coverImage || data?.coverImage?.extraLarge);
        return epImg || fallback || '/default-banner.svg';
    }, [groupedEp?.currentep, data?.bannerImage, data?.coverImage]);

    // Keep thumbnail ref in sync for async closures
    thumbnailSnap.current = thumbnail;

    // ── Dotm loader (deterministic per id+epNum) ──
    const { dotmShape, dotmVariant } = useMemo(() => {
        const seed = `${id ?? ''}${epNum ?? ''}`;
        let hash = 0;
        for (let i = 0; i < seed.length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash);
        const abs = Math.abs(hash);
        return { dotmShape: ['square', 'circular', 'triangle', 'hex'][abs % 4], dotmVariant: (abs % 10) + 1 };
    }, [id, epNum]);

    useEffect(() => {
        let alive = true;
        import(`@/components/ui/dotm-${dotmShape}-${dotmVariant}`)
            .then(mod => {
                if (!alive) return;
                const name = `Dotm${dotmShape.charAt(0).toUpperCase()}${dotmShape.slice(1)}${dotmVariant}`;
                setDotmLoaderComponent(() => mod[name] || mod.default);
            })
            .catch(console.error);
        return () => { alive = false; };
    }, [dotmShape, dotmVariant]);

    // ── Titles (stable, memoized) ──
    const titles = useMemo(() => {
        if (!data) return [];
        return [data.title?.english, data.title?.romaji, data.title?.native].filter(Boolean);
    }, [data]);

    const randomTip = useMemo(
        () => {
            let randomVal;
            if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
                randomVal = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
            } else {
                randomVal = Math.random();
            }
            return PLAYER_TIPS[Math.floor(randomVal * PLAYER_TIPS.length)];
        },
        [] // Intentionally empty — one random tip per mount
    );

    const currentEpisodeTitle = useMemo(
        () => resolveEpisodeTitle(groupedEp?.currentep?.title),
        [groupedEp?.currentep?.title]
    );

    // ── Unmount guard ──
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    // ── Keep availability ref in sync ──
    useEffect(() => { serverAvailabilityRef.current = serverAvailability; }, [serverAvailability]);
    useEffect(() => { aniflixReadyRef.current = ps.isPlayerReady; }, [ps.isPlayerReady]);

    // ── effectiveServer derivation (unchanged logic, same memo deps) ──
    const routeServerHint = routeServerNormalized || (normalizeServerName(propProvider ?? null) ?? null);

    const effectiveServer = useMemo(() => {
        if (selectedServer) {
            if (routeServerHint) {
                const selNorm = normalizeServerName(selectedServer.name);
                const selAlias = normalizeServerName(selectedServer.alias);
                if (selNorm !== routeServerHint && selAlias !== routeServerHint) {
                    // Route hint overrides stale selectedServer
                } else {
                    return selectedServer;
                }
            } else {
                return selectedServer;
            }
        }

        if (routeServerHint) {
            const hintSrv = servers.find(s =>
                normalizeServerName(s.name) === routeServerHint ||
                normalizeServerName(s.alias) === routeServerHint
            );
            if (hintSrv) return hintSrv;

            if (bundleEpisode?.servers) {
                const found = findBundleServer(bundleEpisode, routeServerHint);
                if (found) return buildMiruroServerObj(found);
            }
        }

        if (bundleEpisode?.servers) {
            const allBundle = flattenBundleServers(bundleEpisode);
            if (allBundle.length > 0) return buildMiruroServerObj(allBundle[0]);
        }

        return servers[0] ?? null;
    }, [selectedServer, routeServerHint, servers, bundleEpisode]);

    const serverName = effectiveServer?.name ?? null;
    const activeServerTheme = effectiveServer?.theme || '#ef4444';
    const aniflixServerDisplayName = effectiveServer?.alias || serverName || 'Aniflix';

    const isIgrisActiveServer = Boolean(
        isIgrisServerName(effectiveServer?.alias) ||
        isIgrisServerName(serverName) ||
        isIgrisServerName(routeServerHint)
    );

    const manualHindiNormalized = useMemo(() => normalizeServerName(manualHindiServer), [manualHindiServer]);
    const isManualHindiSelected = useMemo(() => {
        if (!serverName || !manualHindiNormalized) return false;
        return normalizeServerName(serverName) === manualHindiNormalized;
    }, [manualHindiNormalized, serverName]);

    const zoroServerConfig = useMemo(() => servers.find(s => s.type === 'zoro') ?? null, [servers]);
    const canUseZoroForEpisode = Boolean(zoroServerConfig && resolvedEpId);

    const routeTypeParam = normalizeWatchType(routeType || searchParams?.get('type') || subdub || 'sub');
    const wantsHindiRoute = routeTypeParam === 'hindi';
    const isExplicitNonHindiRoute = !wantsHindiRoute && Boolean(routeServerHint);
    const prefersHindiRoute = wantsHindiRoute || (effectiveServer?.type === 'aniflix' && isHindiServerName(serverName));

    const isAniflixServer = useMemo(() => {
        if (effectiveServer?.type !== 'aniflix' || !serverName) return false;
        if (!prefetchDone) return true;
        if (isIgrisActiveServer || serverAvailability[serverName] === true) return true;
        if (effectiveServer?.language === 'english') return true;
        return isManualHindiSelected;
    }, [effectiveServer, serverName, prefetchDone, serverAvailability, isManualHindiSelected, isIgrisActiveServer]);

    const iframeKey = useMemo(
        () => `${ps.playerMode}-${serverName}-${ps.aniflixEmbedUrl}`,
        [ps.playerMode, serverName, ps.aniflixEmbedUrl]
    );

    // ── overlayLoading — memoized to prevent effect loop ──
    const overlayLoading = useMemo(() => {
        if (ps.loading || !ps.isPlayerReady) return true;
        if (ps.playerMode === 'zoro' && !ps.src) return true;
        if (ps.playerMode === 'direct' && ps.directSources.length === 0) return true;
        if (ps.playerMode === 'embed' && !ps.directEmbedUrl) return true;
        return false;
    }, [ps.loading, ps.isPlayerReady, ps.playerMode, ps.src, ps.directSources.length, ps.directEmbedUrl]);

    const loadingMessage = useMemo(() => {
        // While bundle is loading or in error state, always show a friendly search message
        if (ps.error || (!bundleEpisode && bundleLoading && !isAniflixOnlyId)) {
            return 'Searching for configuration...';
        }
        if (!bundleEpisode && !isAniflixOnlyId && effectiveServer?.type === 'miruro') {
            return 'Finding perfect server...';
        }
        if (ps.playerMode === 'aniflix') {
            return isHindiServerName(serverName) ? `Loading ${serverName}...` : 'Loading English Player...';
        }
        if (ps.playerMode === 'direct' || ps.playerMode === 'embed') {
            const label = ps.directServerLabel || aniflixServerDisplayName;
            return label ? `Found server ${label}, making it ready for you, hold tight` : 'Loading player...';
        }
        return ps.cloudioMode ? 'Loading Cloudio HLS...' : 'Initializing Player...';
    }, [ps.playerMode, ps.cloudioMode, ps.directServerLabel, aniflixServerDisplayName, serverName, ps.error, bundleEpisode, bundleLoading, isAniflixOnlyId, effectiveServer?.type]);

    // ── Intro skip ──
    const introSkip = useMemo(() => ps.skiptimes?.find(s => s.text === 'Opening'), [ps.skiptimes]);

    useEffect(() => {
        setIsIntroSkipVisible(Boolean(introSkip));
    }, [introSkip, ps.aniflixEmbedUrl, ps.directEmbedUrl]);

    useEffect(() => {
        if (!isIntroSkipVisible) return;
        introSkipTimerRef.current = setTimeout(() => setIsIntroSkipVisible(false), INTRO_SKIP_VISIBILITY_MS);
        return () => clearTimeout(introSkipTimerRef.current);
    }, [isIntroSkipVisible]);

    // ── Igris error auto-clear ──
    useEffect(() => {
        if (isIgrisActiveServer && ps.error) dispatch({ type: 'CLEAR_ERROR' });
    }, [ps.error, isIgrisActiveServer]);

    // ── Reset retry counters on episode change ──
    useEffect(() => {
        zoroRetryRef.current = 0;
        zoroRetryInFlightRef.current = false;
        lastZoroKeyRef.current = null;
        lastDirectLoadRef.current = null;
        failedFallbackRef.current.clear();
        directSourceErrorIndexRef.current = 0;
        megaPlayStartTimeRef.current = Date.now(); // Fix: reset per-episode session timer
        megaPlayTimeRef.current = 0;
        megaPlayDurationRef.current = 0;
    }, [id, epNum, resolvedEpId]);

    // ── Route seeding ──
    useEffect(() => {
        if (isRouteForCurrentAnime) return;
        setWatchRoute({
            animeId: id,
            epNum: String(propEpNum || 1),
            epId: propEpId ?? null,
            type: propRouteType,
            server: propRouteServer,
        });
    }, [id, propEpId, propEpNum, propRouteServer, propRouteType, setWatchRoute, isRouteForCurrentAnime]);

    // ── URL sync ──
    useEffect(() => {
        if (!isRouteForCurrentAnime || typeof window === 'undefined') return;
        const currentUrl = buildWatchUrl({ animeId: id, episodeNumber: epNum, type: subdub, server: provider });
        if (window.location.pathname + window.location.search !== currentUrl) {
            const base = typeof window.history.state === 'object' && window.history.state !== null
                ? window.history.state : {};
            window.history.replaceState({ ...base, watch: true }, '', currentUrl);
        }
    }, [id, epNum, subdub, provider, isRouteForCurrentAnime]);

    // ── Popstate handler ──
    useEffect(() => {
        const handlePopState = () => {
            if (typeof window === 'undefined') return;
            const parts = window.location.pathname.split('/').filter(Boolean);
            const parsed = parseWatchRoute({
                watchSegments: parts.slice(2),
                searchParams: new URLSearchParams(window.location.search),
            });
            if (!parsed?.animeId || String(parsed.animeId) !== String(id)) return;
            setWatchRoute({
                animeId: parsed.animeId,
                epNum: String(parsed.episodeNumber || 1),
                epId: parsed.episodeId ?? null,
                type: normalizeWatchType(parsed.type || 'sub'),
                server: normalizeServerName(parsed.provider ?? null),
            });
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [id, setWatchRoute]);

    // ── Instant URL rewrite ──
    useEffect(() => {
        if (typeof window === 'undefined' || !isInstant || !id || !epNum) return;
        if (!window.location.pathname.includes('/instant/')) return;
        const cleanUrl = `/anime/watch/${id}/${epNum}/${ps.currentSubdub || 'sub'}/${routeServerHint || 'beru'}`;
        const base = typeof window.history.state === 'object' ? window.history.state : {};
        window.history.replaceState({ ...base, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
    }, [isInstant, id, epNum, ps.currentSubdub, routeServerHint]);

    // ── Arise player state event ──
    useEffect(() => {
        if (typeof window === 'undefined' || !ps.isPlayerReady) return;
        const iframeSource = ps.playerMode === 'aniflix'
            ? ps.aniflixEmbedUrl
            : ps.playerMode === 'embed' ? ps.directEmbedUrl : null;
        if (!iframeSource) return;
        window.dispatchEvent(new CustomEvent('arise-player-state', {
            detail: {
                source: iframeSource,
                track: ps.currentSubdub ?? null,
                currentTime: 0, duration: 0, paused: false,
                variant: ps.playerMode === 'aniflix' ? 'aniflix-iframe' : 'beru-iframe',
            },
        }));
    }, [ps.directEmbedUrl, ps.aniflixEmbedUrl, ps.currentSubdub, ps.isPlayerReady, ps.playerMode]);

    // ── Track sync from route ──
    useEffect(() => {
        if (!isRouteForCurrentAnime) return;
        const nextTrack = normalizeWatchType(routeTypeParam || 'sub');
        dispatch({ type: 'SET_SUBDUB', subdub: nextTrack });
        setDubLanguage(nextTrack === 'hindi' ? 'hindi' : nextTrack === 'dub' ? 'english' : 'sub');
    }, [routeTypeParam, isRouteForCurrentAnime, setDubLanguage]);

    // ── AniSkip fallback ──
    const skipTimesFetchedRef = useRef(null);
    useEffect(() => {
        const malId = data?.idMal;
        const skipKey = `${id}:${malId}:${epNum}`; // Fixed: include animeId to prevent cross-anime collision
        if (!malId || !epNum || skipTimesFetchedRef.current === skipKey) return;
        skipTimesFetchedRef.current = skipKey;
        let cancelled = false;
        fetch(`/api/aniskip?malId=${malId}&episode=${encodeURIComponent(epNum)}`)
            .then(r => r.ok ? r.json() : null)
            .then(json => {
                if (cancelled) return;
                const nextSkips = Array.isArray(json?.results)
                    ? json.results
                        .filter(e => Number(e?.endTime) > Number(e?.startTime))
                        .map(e => ({
                            startTime: Number(e.startTime) || 0,
                            endTime: Number(e.endTime) || 0,
                            text: e.text || (e.skipType === 'ed' ? 'Ending' : 'Opening'),
                        }))
                    : [];
                dispatch({ type: 'SET_SKIPTIMES', skiptimes: nextSkips });
            })
            .catch(() => { if (!cancelled) dispatch({ type: 'SET_SKIPTIMES', skiptimes: [] }); });
        return () => { cancelled = true; };
    }, [epNum, data?.idMal, id]);

    // ── resolvedEpId derivation ──
    const derivedResolvedEpId = useMemo(() => {
        if (epId) return epId;
        const bundleId = extractZoroEpisodeId(bundleEpisode);
        if (bundleId) return bundleId;
        if (!epNum) return null;
        const ep = episodeMap.get(Number.parseInt(epNum, 10));
        return extractZoroEpisodeId(ep ?? null);
    }, [bundleEpisode, epId, episodeMap, epNum]);

    useEffect(() => {
        const hasVisibleZoro =
            serverAvailabilityRef.current['Anikai'] === true ||
            serverAvailabilityRef.current['animekai'] === true ||
            serverAvailabilityRef.current['Zoro'] === true;
        if (derivedResolvedEpId) {
            if (derivedResolvedEpId !== resolvedEpId) setResolvedEpId(derivedResolvedEpId);
            return;
        }
        if (!hasVisibleZoro && resolvedEpId !== null) setResolvedEpId(null);
    }, [derivedResolvedEpId, resolvedEpId]);

    // ── Buffer overlay timer ──
    useEffect(() => {
        if (ps.error) { clearTimeout(bufferTimerRef.current); bufferTimerRef.current = null; setShowBuffer(true); return; }
        if (overlayLoading) {
            if (!bufferTimerRef.current) {
                bufferTimerRef.current = setTimeout(() => { bufferTimerRef.current = null; setShowBuffer(true); }, 220);
            }
            return;
        }
        clearTimeout(bufferTimerRef.current);
        bufferTimerRef.current = null;
        setShowBuffer(false);
    }, [ps.error, overlayLoading]);
    useEffect(() => () => { clearTimeout(bufferTimerRef.current); clearTimeout(introSkipTimerRef.current); }, []);

    // ── Quality menu outside click ──
    useEffect(() => {
        if (!showZoroQualityMenu) return;
        const close = e => { if (zoroQualityMenuRef.current && !zoroQualityMenuRef.current.contains(e.target)) setShowZoroQualityMenu(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [showZoroQualityMenu]);

    // ─────────────────────────────────────────────────────────────────────────
    // History save — stable, reads from refs, no re-creation on render
    // ─────────────────────────────────────────────────────────────────────────

    const saveIframeHistory = useCallback((srvAlias) => {
        const username = userProfile?.username || session?.user?.name || session?.user?.email || 'Guest';
        if (!id || !epNum) return;
        const historyData = {
            aniId: String(id),
            aniTitle: data?.title?.[animetitle] || data?.title?.romaji,
            epTitle: `EP ${epNum}`,
            image: thumbnailSnap.current || data?.bannerImage || '',
            epId: resolvedEpId,
            epNum: Number(epNum),
            timeWatched: 0,
            duration: 0,
            provider: srvAlias,
            subtype: currentSubdubSnap.current || 'sub',
            genres: data?.genres ?? [],
            isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
            createdAt: new Date().toISOString(),
        };
        try { updateEp(historyData, username); } catch { }
        try { UpdateVideoProgress(String(id), historyData); } catch { }
    }, [userProfile, session, id, epNum, data, animetitle, resolvedEpId, UpdateVideoProgress]);
    // thumbnailSnap and currentSubdubSnap are refs — intentionally not in deps

    // ── Aniflix iframe cleanup ──
    const clearAniflixIframeTimeout = useCallback(() => {
        clearTimeout(aniflixIframeTimeoutRef.current);
        aniflixIframeTimeoutRef.current = null;
    }, []);

    const handleAniflixIframeFailure = useCallback(() => {
        clearAniflixIframeTimeout();
        if (!mountedRef.current) return;
        if (isIgrisActiveServer) { dispatch({ type: 'SET_LOADING', value: false }); return; }
        const allServers = getServers();
        const currentSrv = allServers.find(s => s.name === serverName);
        const next = allServers.find(s =>
            s.type === 'aniflix' &&
            s.name !== serverName &&
            s.language === currentSrv?.language &&
            serverAvailabilityRef.current[s.name] === true
        );
        if (next) { setSelectedServer(next, id); dispatch({ type: 'SET_LOADING', value: false }); return; }
        dispatch({ type: 'SET_ERROR', message: 'Aniflix player failed to load. The stream may be restricted or expired.' });
    }, [clearAniflixIframeTimeout, id, isIgrisActiveServer, serverName, setSelectedServer]);

    // ── Aniflix iframe watchdog ──
    useEffect(() => {
        clearAniflixIframeTimeout();
        if (ps.playerMode !== 'aniflix' || !ps.aniflixEmbedUrl) return;
        aniflixReadyRef.current = false;
        aniflixIframeTimeoutRef.current = setTimeout(() => {
            if (!aniflixReadyRef.current && mountedRef.current) handleAniflixIframeFailure();
        }, ANIFLIX_IFRAME_TIMEOUT_MS);
        return () => clearAniflixIframeTimeout();
    }, [ps.aniflixEmbedUrl, clearAniflixIframeTimeout, handleAniflixIframeFailure, ps.playerMode]);

    // ── Direct playback error handler ──
    // Tracks how many sources have already been tried for the current directSources array
    const directSourceErrorIndexRef = useRef(0);
    // Stable refs so handleDirectPlaybackError can call functions defined later in the component
    // without a forward-reference / temporal dead zone error
    const activateDirectPlaybackRef = useRef(null);
    const loadExtractorBackedDirectSourceRef = useRef(null);

    const handleDirectPlaybackError = useCallback(() => {
        const sources = ps.directSources;
        const nextIndex = directSourceErrorIndexRef.current + 1;

        // Try the next source in the list — could be a lower-quality direct stream or
        // an extractable embed (bysekoze/filemoon) queued at the end by resolveMiruroPayload
        if (nextIndex < sources.length) {
            directSourceErrorIndexRef.current = nextIndex;
            const nextSource = sources[nextIndex];

            // Extractable embed (bysekoze/filemoon) — run through Igris extractor
            if (nextSource?._extractEmbed) {
                const embedUrl = nextSource._extractEmbed;
                console.log(`[PlayerComponent] Direct sources exhausted, extracting embed: ${embedUrl}`);
                const doExtract = loadExtractorBackedDirectSourceRef.current;
                const doActivate = activateDirectPlaybackRef.current;
                if (doExtract && doActivate) {
                    doExtract({ embedUrl, serverName: 'filemoon', subtype: ps.currentSubdub })
                        .then(extracted => {
                            if (extracted?.sources?.length > 0) {
                                doActivate(extracted, ps.directServerLabel, ps.currentSubdub);
                            } else {
                                dispatch({ type: 'SET_ERROR', message: null });
                            }
                        })
                        .catch(() => dispatch({ type: 'SET_ERROR', message: null }));
                } else {
                    dispatch({ type: 'SET_ERROR', message: null });
                }
                return;
            }

            // Normal quality source rotation (e.g. 1080p failed → try 720p)
            const nextUrl = nextSource?.streamUrl || nextSource?.url || nextSource?.mp4;
            if (nextUrl) {
                console.log(`[PlayerComponent] Direct source ${nextIndex - 1} failed, trying source ${nextIndex}: ${nextUrl}`);
                const remaining = sources.slice(nextIndex);
                dispatch({ type: 'SET_DIRECT_PLAYBACK', sources: remaining, downloads: ps.directDownloads, serverLabel: ps.directServerLabel, subtitles: ps.subtitles ?? [], thumbnails: ps.thumbnails ?? [], skiptimes: ps.skiptimes ?? [], subdub: ps.currentSubdub });
                return;
            }
        }

        // All direct sources exhausted — try embed fallback
        const embedEntry = sources.find(s => {
            const embed = s?.embed || s?.iframe;
            if (!embed) return false;
            return embed !== (s?.streamUrl || s?.url || s?.mp4);
        });
        const embedUrl = embedEntry?.embed || embedEntry?.iframe;
        if (embedUrl) {
            dispatch({ type: 'SET_EMBED_FALLBACK', embedUrl });
            useNowPlaying.setState(state => ({
                nowPlaying: { ...(state.nowPlaying || {}), src: embedUrl, isAniflix: false },
            }));
            return;
        }
        dispatch({ type: 'SET_ERROR', message: null });
    }, [ps.directSources, ps.directDownloads, ps.directServerLabel, ps.subtitles, ps.thumbnails, ps.skiptimes, ps.currentSubdub]);

    // ── Beru auto-next ──
    const handleBeruEpisodeComplete = useCallback(() => {
        if (!settings?.autonext) return;
        const next = groupedEp?.nextep?.number;
        if (!next) return;
        const watchType = normalizeWatchType(currentSubdubSnap.current || 'sub');
        const nextUrl = buildWatchUrl({ animeId: data?.id || id, episodeNumber: next, type: watchType, server: null, episode: groupedEp?.nextep });
        setWatchRoute({ animeId: data?.id || id, epNum: String(next), epId: null, type: watchType, server: null });
        if (typeof window !== 'undefined') window.history.pushState({ watch: true }, '', nextUrl);
    }, [data?.id, groupedEp?.nextep?.number, id, setWatchRoute, settings?.autonext]);

    // ── activateDirectPlayback — dispatch adapter ──
    const activateDirectPlayback = useCallback((payload, serverLabel, subtype) => {
        if (!payload?.sources?.length) return false;
        // Reset per-source error index whenever a fresh source set arrives
        directSourceErrorIndexRef.current = 0;
        dispatch({
            type: 'SET_DIRECT_PLAYBACK',
            sources: payload.sources,
            downloads: payload.downloads ?? [],
            serverLabel: serverLabel ?? null,
            subtitles: payload.subtitles ?? [],
            thumbnails: payload.thumbnails ?? [],
            skiptimes: payload.skiptimes ?? [],
            subdub: subtype,
        });
        return true;
    }, []);
    activateDirectPlaybackRef.current = activateDirectPlayback;

    const loadExtractorBackedDirectSource = useCallback(async ({ embedUrl, serverName, subtype, fallbackDownload = null }) => {
        if (!embedUrl || !serverName) return null;
        
        let urlToFetch = `/api/extractor?url=${encodeURIComponent(embedUrl)}&server=${encodeURIComponent(serverName)}`;
        let response = await fetch(urlToFetch);
        if (!response.ok) return null;
        let json = await response.json();
        
        if (json && json.captchaRequired) {
            console.log("[PlayerComponent] Captcha required for Filemoon/Igris. Solving in browser...");
            const solution = await solveIgrisPow(json.pow_nonce, json.pow_difficulty);
            if (!solution) {
                console.error("[PlayerComponent] Failed to solve POW challenge.");
                return null;
            }
            
            const fingerprintParam = encodeURIComponent(JSON.stringify(json.fingerprint));
            urlToFetch = `/api/extractor?url=${encodeURIComponent(embedUrl)}&server=${encodeURIComponent(serverName)}&solution=${solution}&pow_token=${json.pow_token}&apiDomain=${encodeURIComponent(json.apiDomain)}&fileCode=${json.fileCode}&fingerprint=${fingerprintParam}`;
            
            response = await fetch(urlToFetch);
            if (!response.ok) return null;
            json = await response.json();
        }
        
        if (!json?.success) return null;
        return buildDirectPlaybackPayload({ payload: json, serverLabel: serverName, track: subtype, fallbackDownload });
    }, []);
    loadExtractorBackedDirectSourceRef.current = loadExtractorBackedDirectSource;

    // ─────────────────────────────────────────────────────────────────────────
    // Bundle-based availability seeding
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        if (!bundleEpisode || !id || !epNum) return;
        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current !== key) {
            const prev = prefetchKeyRef.current;
            if (prev && prev !== key) { delete _prefetchPromises[prev]; delete _serverBuffer[prev]; }
            prefetchKeyRef.current = key;
        }

        const availability = buildServerAvailability(bundleEpisode);
        const buffer = {};
        const allBundleServers = flattenBundleServers(bundleEpisode);
        for (const entry of allBundleServers) {
            const canonical = normalizeServerName(entry.server_name || entry.server_alias || entry.name);
            if (!canonical || !entry.link) continue;
            if (!buffer[canonical]) buffer[canonical] = { available: true, serverName: canonical };
            const bucket = entry._bucket;
            if (bucket === 'hindi') buffer[canonical].hindi = entry.link;
            if (bucket === 'eng') buffer[canonical].dub = entry.link;
            if (bucket === 'jap') buffer[canonical].sub = entry.link;
            buffer[canonical].embedUrl = entry.link;
        }
        availability.Filemoon = true;
        _serverBuffer[key] = buffer;
        serverAvailabilityRef.current = availability;
        setServerAvailability(availability);
        setGlobalAvailability(availability);
        setPrefetchDone(true);
    }, [bundleEpisode, id, epNum, setGlobalAvailability]);

    // ─────────────────────────────────────────────────────────────────────────
    // Parallel prefetch (fallback when no bundle)
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        if (bundleEpisode || !id || !epNum || !data || titles.length === 0) return;
        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current === key) return;
        const prev = prefetchKeyRef.current;
        if (prev && prev !== key) { delete _prefetchPromises[prev]; delete _serverBuffer[prev]; }
        prefetchKeyRef.current = key;
        autoSwitchedRef.current = null;
        lastFetchKeyRef.current = null;

        dispatch({ type: 'RESET_FOR_FETCH', playerMode: 'zoro' });
        setPrefetchDone(false);
        const freshAvail = {};
        serverAvailabilityRef.current = freshAvail;
        setServerAvailability(freshAvail);
        resetGlobalAvailability();

        // Apply seed from SSR prefetch
        let seededPromise = null;
        if (prefetchSeed?.key === key || !prefetchSeed?.key) {
            const aniflixSeed = prefetchSeed?.aniflix;
            if (aniflixSeed?.results) {
                _serverBuffer[key] = aniflixSeed.results;
                _prefetchPromises[key] = Promise.resolve(aniflixSeed);
                if (aniflixSeed.match) { aniflixMatchRef.current = aniflixSeed.match; setAniflixMatch(aniflixSeed.match); }
                seededPromise = Promise.resolve(aniflixSeed);
            }
        }

        (seededPromise ?? prefetchAllServers(titles, parseInt(epNum), id)).then(aniflixJson => {
            if (prefetchKeyRef.current !== key || !mountedRef.current) return;
            if (aniflixJson?.match) { aniflixMatchRef.current = aniflixJson.match; setAniflixMatch(aniflixJson.match); }
            const availability = {};
            for (const [sName, entry] of Object.entries(aniflixJson?.results ?? {})) {
                availability[sName] = entry.available === true;
            }
            availability.Filemoon = true;
            serverAvailabilityRef.current = availability;
            setServerAvailability(availability);
            setGlobalAvailability(availability);
            setPrefetchDone(true);

            // Auto-switch to best Hindi server
            const snap = useServerConfig.getState();
            const curServer = snap?.selectedServer;
            const curHindi = curServer?.type === 'aniflix' ? normalizeServerName(curServer?.name) : null;
            const shouldPreferHindi = isAniflixOnlyId || routeTypeParam === 'hindi' ||
                (curServer?.type === 'aniflix' && isHindiServerName(curServer?.name));
            const manualHint = normalizeServerName(manualHindiServer);
            const preferredHindiServer =
                (manualHint && aniflixJson?.results?.[manualHint]?.available ? manualHint : null) ||
                (routeServerHint && aniflixJson?.results?.[routeServerHint]?.available ? routeServerHint : null) ||
                aniflixJson?.firstAvailable;

            if (shouldPreferHindi && preferredHindiServer && curHindi !== preferredHindiServer) {
                const autoServer = getServers().find(s => s.name === preferredHindiServer && s.type === 'aniflix');
                const embedUrl = _serverBuffer[key]?.[preferredHindiServer]?.embedUrl;
                if (autoServer && embedUrl) {
                    autoSwitchedRef.current = `${id}:${epNum}:${autoServer.name}`;
                    setSelectedServer(autoServer, id);
                    const alias = autoServer.alias || autoServer.name;
                    dispatch({ type: 'SET_ANIFLIX_EMBED', embedUrl, serverName: autoServer.name, subdub: 'hindi' });
                    useNowPlaying.setState({ nowPlaying: { epId: resolvedEpId ?? null, provider: alias, epNum, subtype: 'hindi', src: null, isAniflix: true } });
                    saveIframeHistory(alias);
                }
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, epNum, data, titles, bundleEpisode]);

    // ── Stale aniflix normalization ──
    useEffect(() => {
        if (!prefetchDone || isAniflixOnlyId || effectiveServer?.type !== 'aniflix') return;
        if (effectiveServer && !isHindiServerName(effectiveServer.name)) return;
        if (routeTypeParam === 'hindi' || manualHindiServer || isManualHindiSelected) return;
        if (serverName && serverAvailability[serverName] === true) return;
        setSelectedServer(null, id);
        setDubLanguage('sub');
        dispatch({ type: 'SET_SUBDUB', subdub: 'sub' });
        dispatch({ type: 'CLEAR_ANIFLIX' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [prefetchDone, id, epNum]);

    // ── Explicit non-Hindi route enforcement ──
    useEffect(() => {
        if (!isRouteForCurrentAnime || !isExplicitNonHindiRoute) return;

        const explicitSrv = getServers().find(s => s.name === routeServerHint || s.alias === routeServerHint);
        if (explicitSrv?.type === 'aniflix' && explicitSrv?.language === 'english') {
            if (effectiveServer?.name !== explicitSrv.name) {
                setSelectedServer(explicitSrv, id);
                dispatch({ type: 'SET_ANIFLIX_EMBED', embedUrl: ps.aniflixEmbedUrl ?? '', serverName: explicitSrv.name });
            }
            return;
        }

        if (bundleEpisode?.servers) {
            const found = findBundleServer(bundleEpisode, routeServerHint);
            if (found) {
                const srvObj = buildMiruroServerObj(found);
                if (effectiveServer?.name !== srvObj.name) {
                    setSelectedServer(srvObj, id);
                    dispatch({ type: 'RESET_FOR_FETCH', playerMode: 'direct' });
                }
                return;
            }
        }

        if (effectiveServer?.type !== 'aniflix' && !manualHindiServer) return;
        setSelectedServer(null, id);
        clearManualHindiServer();
        setDubLanguage(routeTypeParam === 'dub' ? 'english' : 'sub');
        dispatch({ type: 'SET_SUBDUB', subdub: routeTypeParam === 'dub' ? 'dub' : 'sub' });
        dispatch({ type: 'CLEAR_ANIFLIX' });
    }, [
        clearManualHindiServer, id, isExplicitNonHindiRoute, isRouteForCurrentAnime,
        manualHindiServer, routeTypeParam, effectiveServer?.type, effectiveServer?.name,
        setDubLanguage, setSelectedServer, routeServerHint, bundleEpisode,
        ps.aniflixEmbedUrl,
    ]);

    // ─────────────────────────────────────────────────────────────────────────
    // MAIN SOURCE RESOLUTION — with AbortController race protection
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        useDataInfo.setState({ dataInfo: data });

        // Cancel any in-flight fetch from a previous run
        fetchAbortRef.current?.abort();
        const controller = new AbortController();
        fetchAbortRef.current = controller;
        const isCancelled = () => controller.signal.aborted;

        const fetchSources = async () => {
            if (directStreamData) {
                dispatch({ type: 'SET_LOADING', value: false });
                useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: resolvedEpId, provider: directStreamData.provider, epNum, subtype: ps.currentSubdub } });
                return;
            }

            const fetchKey = [
                id, epNum, routeTypeParam, resolvedEpId ?? 'none',
                prefetchDone ? 'ready' : 'pending',
                routeServerHint ?? 'none',
                bundleEpisode ? 'bundle' : bundleLoading ? 'loading' : 'no-bundle',
                effectiveServer?.type ?? 'none',
                effectiveServer?.name ?? 'none',
            ].join('::');

            if (lastFetchKeyRef.current === fetchKey) return;
            lastFetchKeyRef.current = fetchKey;

            if (isAniflixOnlyId) {
                if (!prefetchDone) { dispatch({ type: 'SET_LOADING', value: true }); return; }
                if (!ps.aniflixEmbedUrl) dispatch({ type: 'SET_ERROR', message: 'Aniflix embed unavailable.' });
                return;
            }

            const avail = serverAvailabilityRef.current;
            const availabilityReady = prefetchDone || Boolean(bundleEpisode);
            const isMiruroServer = effectiveServer?.stream_provider === 'miruro' || effectiveServer?.type === 'miruro';

            // ── No Zoro + no explicit server: auto-pick ──
            if (!isAniflixServer && !isMiruroServer && !canUseZoroForEpisode && availabilityReady) {
                if (!resolvedEpId) { dispatch({ type: 'SET_LOADING', value: true }); return; }
                const hindiCandidates = getServers().filter(s => s.type === 'aniflix' &&
                    (isIgrisServerName(s.name) || isIgrisServerName(s.alias) || avail[s.name] === true));
                const hasHindiAvailable = hindiCandidates.length > 0;
                const manualHint = normalizeServerName(manualHindiServer);
                const preferredHindi =
                    (isIgrisServerName(manualHint) && manualHint) ||
                    (manualHint && avail[manualHint] === true && manualHint) ||
                    (isIgrisServerName(routeServerHint) && routeServerHint) ||
                    (routeServerHint && avail[routeServerHint] === true && routeServerHint) ||
                    (hindiCandidates[0]?.name ?? null);
                if (prefersHindiRoute && hasHindiAvailable && preferredHindi) {
                    const hindiServer = getServers().find(s => s.type === 'aniflix' && s.name === preferredHindi);
                    if (hindiServer && effectiveServer?.name !== hindiServer.name) {
                        setSelectedServer(hindiServer, id);
                        setManualHindiServer(preferredHindi);
                        setDubLanguage('hindi');
                        dispatch({ type: 'SET_SUBDUB', subdub: 'hindi' });
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: 'hindi', server: hindiServer.alias || hindiServer.name });
                        return;
                    }
                }
            }

            if (!id) { dispatch({ type: 'SET_LOADING', value: true }); return; }

            // ── Miruro path ──
            if (isMiruroServer) {
                // Wait for the episode bundle to finish loading before attempting to fetch sources
                if (!bundleEpisode) {
                    if (bundleLoading) {
                        // Bundle is in-flight — show loader and wait; fetchKey includes 'loading'
                        // so this effect will re-run once bundleLoading flips false
                        dispatch({ type: 'SET_LOADING', value: true });
                        return;
                    }
                    // Bundle finished loading but this episode isn't in it yet.
                    // Reset the fetch lock so the next dep change can re-run.
                    if (!availabilityReady) {
                        lastFetchKeyRef.current = null;
                        dispatch({ type: 'SET_LOADING', value: true });
                        return;
                    }
                }
                dispatch({ type: 'RESET_FOR_FETCH', playerMode: 'direct' });
                const activeSrvName = effectiveServer.name;
                const activeSrvAlias = effectiveServer.alias || activeSrvName;
                const preferredBucket = routeTypeParam === 'dub' ? 'eng' : routeTypeParam === 'hindi' ? 'hindi' : 'jap';
                const allEpServers = flattenBundleServers(bundleEpisode);
                let finalEpServer = allEpServers.find(s =>
                    s.server_name === activeSrvName || s.server_alias === activeSrvName
                );
                let fetchLink = finalEpServer?.raw_link || finalEpServer?.link;

                if (!fetchLink) {
                    // FALLBACK: Try to find another server in the same bucket that has a link
                    const fallbackServer = allEpServers.find(s => 
                        s._bucket === preferredBucket && (s.raw_link || s.link)
                    ) || allEpServers.find(s => s.raw_link || s.link);

                    if (fallbackServer) {
                        finalEpServer = fallbackServer;
                        fetchLink = fallbackServer.raw_link || fallbackServer.link;
                        console.log(`[PlayerComponent] Miruro server ${activeSrvAlias} config missing, falling back to ${fallbackServer.server_name || fallbackServer.server_alias}`);
                    } else {
                        if (!availabilityReady) {
                            dispatch({ type: 'SET_LOADING', value: true });
                            return;
                        }
                        dispatch({ type: 'SET_ERROR', message: `Miruro server ${activeSrvAlias} configuration is missing.` });
                        return;
                    }
                }

                try {
                    const response = await fetch(fetchLink, { signal: controller.signal });
                    if (isCancelled()) return;
                    if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
                    const payload = await response.json();
                    if (isCancelled()) return;

                    await resolveMiruroPayload({ payload, preferredBucket, activeSrvAlias: finalEpServer?.server_alias || finalEpServer?.server_name || activeSrvAlias, epId, epNum, saveIframeHistory, dispatch, setDubLanguage, activateDirectPlayback, useNowPlaying, loadExtractorBackedDirectSource });
                } catch (err) {
                    if (isCancelled()) return;
                    console.error('[Miruro Direct Load Error]', err);

                    // FALLBACK: Try other servers in the same bucket
                    const otherServers = allEpServers.filter(s => 
                        s._bucket === preferredBucket && (s.raw_link || s.link) && 
                        s.server_name !== finalEpServer?.server_name && s.server_alias !== finalEpServer?.server_alias
                    );
                    
                    let fallbackSuccess = false;
                    for (const fallbackSrv of otherServers) {
                        const fallbackLink = fallbackSrv.raw_link || fallbackSrv.link;
                        if (!fallbackLink) continue;
                        try {
                            const currentAlias = fallbackSrv.server_alias || fallbackSrv.server_name;
                            console.log(`[PlayerComponent] Direct load failed for ${activeSrvAlias}, trying fallback: ${currentAlias}`);
                            const response = await fetch(fallbackLink, { signal: controller.signal });
                            if (isCancelled()) return;
                            if (!response.ok) continue;
                            const payload = await response.json();
                            if (isCancelled()) return;

                            await resolveMiruroPayload({ payload, preferredBucket, activeSrvAlias: currentAlias, epId, epNum, saveIframeHistory, dispatch, setDubLanguage, activateDirectPlayback, useNowPlaying, loadExtractorBackedDirectSource });
                            fallbackSuccess = true;
                            break;
                        } catch (e) {
                            console.warn(`[PlayerComponent] Fallback failed for ${fallbackSrv.server_name}:`, e);
                        }
                    }
                    
                    if (!fallbackSuccess) {
                        dispatch({ type: 'SET_ERROR', message: `Stream unavailable on ${activeSrvAlias}.` });
                    }
                }
                return;
            }

            // ── Aniflix path ──
            if (isAniflixServer) {
                const autoKey = `${id}:${epNum}:${serverName}:${ps.currentSubdub}`;
                if (autoSwitchedRef.current === autoKey) return;

                dispatch({ type: 'RESET_FOR_FETCH', playerMode: 'aniflix' });
                const allServers = getServers();
                const activeSrv = allServers.find(s => s.name === serverName);
                const srvAlias = activeSrv?.alias || serverName || 'Bellion';
                const track = currentSubdubSnap.current || 'sub';
                const directLoadKey = `${id}:${epNum}:${serverName}:${track}`;
                const prefersExtractorPlayback = ['Anikoto', 'Vmoly', 'Filemoon', 'Igris', 'Byse'].includes(serverName);
                const normalizedCurrentServer = normalizeServerName(serverName);
                const isExplicitCurrentServerRoute = routeServerHint === normalizedCurrentServer;

                if (ps.playerMode === 'direct' && prefersExtractorPlayback && ps.directSources.length > 0 && lastDirectLoadRef.current === directLoadKey) {
                    dispatch({ type: 'SET_LOADING', value: false });
                    return;
                }

                const resolveAniflixEmbed = async (bufferedUrl) => {
                    if (prefersExtractorPlayback) {
                        try {
                            const directPayload = await loadExtractorBackedDirectSource({ embedUrl: bufferedUrl, serverName, subtype: track });
                            if (isCancelled()) return false;
                            if (directPayload && activateDirectPlayback(directPayload, srvAlias, track)) {
                                useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: track, src: directPayload.streamUrl, isAniflix: false, download: directPayload.downloads?.[0]?.download ?? null, skiptimes: directPayload.skiptimes ?? [] } });
                                lastDirectLoadRef.current = directLoadKey;
                                saveIframeHistory(srvAlias);
                                return true;
                            }
                        } catch (e) { console.error(`[PlayerComponent] Extractor failed for ${serverName}:`, e); }
                    }
                    if (isCancelled()) return false;
                    dispatch({ type: 'SET_ANIFLIX_EMBED', embedUrl: bufferedUrl, serverName, subdub: track });
                    useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: track, src: null, isAniflix: true } });
                    saveIframeHistory(srvAlias);
                    return true;
                };

                // Try buffer first
                const buffered = getBufferedEmbed(id, epNum, serverName, track);
                if (buffered && await resolveAniflixEmbed(buffered)) return;
                if (isCancelled()) return;

                // Await prefetch
                try {
                    const key = getPrefetchKey(id, epNum);
                    const json = await (_prefetchPromises[key] ?? Promise.resolve(null));
                    if (isCancelled()) return;
                    if (json?.match) { aniflixMatchRef.current = json.match; setAniflixMatch(json.match); }
                    const nowBuffered = getBufferedEmbed(id, epNum, serverName, track);
                    if (nowBuffered && await resolveAniflixEmbed(nowBuffered)) return;
                    if (isCancelled()) return;

                    if (prefersHindiRoute && !isIgrisActiveServer && !isManualHindiSelected && !isExplicitCurrentServerRoute) {
                        const fallback = allServers.find(s => s.type === 'aniflix' && s.name !== serverName && avail[s.name] === true);
                        if (fallback) { setSelectedServer(fallback, id); dispatch({ type: 'SET_LOADING', value: false }); return; }
                        setSelectedServer(null, id); setDubLanguage('sub');
                        dispatch({ type: 'SET_SUBDUB', subdub: 'sub' });
                        dispatch({ type: 'CLEAR_ANIFLIX' });
                    }
                } catch (e) { console.error('[PlayerComponent] Prefetch await error:', e); }
                if (isCancelled()) return;

                // DesiDub path
                const bundleHindiServers = bundleEpisode?.servers?.hindi ?? [];
                const activeBundleServer = bundleHindiServers.find(s =>
                    normalizeServerName(s.server_name) === normalizeServerName(serverName)
                );
                const preferredDesiDubDid = activeBundleServer?.did ?? null;
                const resolutionKey = `${id}-${epNum}-${serverName}-${preferredDesiDubDid ?? 'no-did'}`;
                if (lastResolvedRef.current === resolutionKey) { dispatch({ type: 'SET_LOADING', value: false }); return; }
                lastResolvedRef.current = resolutionKey;

                const fallbackToZoroOrError = (msg) => {
                    if (prefersHindiRoute && !isIgrisActiveServer && !isExplicitCurrentServerRoute) {
                        const fallback = allServers.find(s => s.type === 'aniflix' && s.name !== serverName && avail[s.name] === true);
                        if (fallback) { setSelectedServer(fallback, id); dispatch({ type: 'SET_LOADING', value: false }); return; }
                        setSelectedServer(null, id); setDubLanguage('sub');
                        dispatch({ type: 'SET_SUBDUB', subdub: 'sub' });
                        dispatch({ type: 'CLEAR_ANIFLIX' });
                    }
                    dispatch({ type: 'SET_ERROR', message: msg });
                };

                try {
                    if (preferredDesiDubDid) {
                        const desiRes = await fetch(`/api/desidub/source?did=${encodeURIComponent(preferredDesiDubDid)}&server=${encodeURIComponent(serverName)}`, { signal: controller.signal });
                        if (isCancelled()) return;
                        const desiJson = await desiRes.json();
                        if (isCancelled()) return;

                        if (desiJson?.success && desiJson.url) {
                            const directReadyServer = ['Anikoto', 'Vmoly', 'Filemoon', 'Igris', 'Byse'].includes(serverName);
                            let directPayload = null;
                            if (desiJson.isM3U8) {
                                directPayload = buildDirectPlaybackPayload({ payload: { streamUrl: desiJson.url, proxiedStreamUrl: desiJson.url, isM3U8: true, subtitles: [], skipTimes: null }, serverLabel: srvAlias, track, fallbackDownload: desiJson.url });
                            } else if (directReadyServer) {
                                directPayload = await loadExtractorBackedDirectSource({ embedUrl: desiJson.url, serverName, subtype: track, fallbackDownload: desiJson.url });
                            }
                            if (isCancelled()) return;

                            if (directPayload && activateDirectPlayback(directPayload, srvAlias, track)) {
                                useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: track, src: directPayload.streamUrl, isAniflix: false, download: directPayload.downloads?.[0]?.download ?? desiJson.url, skiptimes: directPayload.skiptimes ?? [], desidubServers: desiJson.allServers } });
                                lastDirectLoadRef.current = directLoadKey;
                                saveIframeHistory(srvAlias);
                                return;
                            }

                            dispatch({ type: 'SET_ANIFLIX_EMBED', embedUrl: desiJson.url, serverName, subdub: 'hindi' });
                            useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: 'hindi', src: null, isAniflix: true, desidubServers: desiJson.allServers } });
                            saveIframeHistory(srvAlias);
                            return;
                        }
                    }

                    if (isCancelled()) return;
                    const result = await resolveSource({ zoroEpisodeId: resolvedEpId ?? null, aniflixMatch: aniflixMatchRef.current, episodeNumber: parseInt(epNum), language: 'hindi', server: serverName, quality: 'hd-2', preferredDesiDubDid });
                    if (isCancelled()) return;

                    if (result?.type === 'cloudio-hls' && result.src) {
                        dispatch({ type: 'SET_CLOUDIO_SOURCE', src: result.src });
                        dispatch({ type: 'SET_SUBDUB', subdub: 'dub' });
                        useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: 'hindi', src: result.src, isAniflix: false, download: result.downloadUrl ?? null, skiptimes: [] } });
                        saveIframeHistory(srvAlias);
                        return;
                    }

                    if (result?.type === 'aniflix-direct' && result.sources?.length > 0) {
                        const resolved = resolveAniflixDirectResult(result, track, srvAlias);
                        if (resolved && activateDirectPlayback(resolved.payload, srvAlias, track)) {
                            useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: track, src: resolved.payload.sources[0]?.streamUrl ?? null, isAniflix: false, download: resolved.directDownload, skiptimes: resolved.payload.skiptimes } });
                            lastDirectLoadRef.current = directLoadKey;
                            saveIframeHistory(srvAlias);
                            return;
                        }
                    }

                    if (result?.type === 'aniflix' && result.embedUrl) {
                        dispatch({ type: 'SET_ANIFLIX_EMBED', embedUrl: result.embedUrl, serverName: result.serverName, subdub: 'dub' });
                        useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: srvAlias, epNum, subtype: 'hindi', src: null, isAniflix: true } });
                        saveIframeHistory(srvAlias);
                        return;
                    }

                    fallbackToZoroOrError(`Stream unavailable on ${srvAlias}.`);
                } catch (err) {
                    if (isCancelled()) return;
                    console.error(`[PlayerComponent] Error resolving ${serverName}:`, err);
                    fallbackToZoroOrError(`Stream unavailable on ${srvAlias}.`);
                }
                return;
            }

            // ── Zoro (Bellion) path ──
            if (!canUseZoroForEpisode) {
                dispatch({ type: 'SET_ERROR', message: 'No stream mapping found for Bellion on this episode.' });
                return;
            }

            dispatch({ type: 'RESET_FOR_FETCH', playerMode: 'zoro' });
            const zoroTitles = titles;
            lastResolvedRef.current = null;

            const tryZoro = async (category) => {
                try {
                    const result = await resolveSource({ zoroEpisodeId: resolvedEpId, aniflixMatch: aniflixMatchRef.current, episodeNumber: parseInt(epNum), language: category === 'dub' ? 'english' : 'sub', server: 'Zoro', quality: 'hd-2', titles: zoroTitles });
                    const response = result?.data || result;
                    if (!response?.sources?.length) return null;
                    const url = response.sources.find(s => s.quality === 'default' || s.quality === 'auto')?.url ||
                        response.sources.find(s => s.quality === '1080p')?.url ||
                        response.sources.find(s => s.type === 'hls' || s.isM3U8)?.url ||
                        response.sources[0]?.url;
                    return url ? { url, response, category } : null;
                } catch { return null; }
            };

            const [primary, altSub, altDub] = await Promise.all([
                tryZoro(routeTypeParam === 'dub' ? 'dub' : 'sub'),
                routeTypeParam === 'dub' ? tryZoro('sub') : Promise.resolve(null),
                routeTypeParam !== 'dub' ? tryZoro('dub') : Promise.resolve(null),
            ]);
            if (isCancelled()) return;

            const zoroResult = primary ?? altSub ?? altDub;
            if (zoroResult) {
                applyZoroResult({ zoroResult, epId, epNum, saveIframeHistory, dispatch });
                return;
            }

            // Fallback chain
            if (serverName) failedFallbackRef.current.add(serverName);
            if (selectedServer?.name) failedFallbackRef.current.add(selectedServer.name);

            for (const fallbackName of ['DesiDub', 'AniKoto']) {
                if (avail[fallbackName] === true && !failedFallbackRef.current.has(fallbackName)) {
                    const fallbackServer = getServers().find(s => s.name === fallbackName || s.type === fallbackName.toLowerCase());
                    if (fallbackServer) {
                        setSelectedServer(fallbackServer, id);
                        setDubLanguage(currentSubdubSnap.current === 'dub' ? 'english' : 'sub');
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: currentSubdubSnap.current === 'dub' ? 'dub' : 'sub', server: fallbackServer.alias || fallbackServer.name });
                        return;
                    }
                }
            }

            dispatch({ type: 'SET_ERROR', message: 'No playable source found on any server.' });
            useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: epId ?? null, provider: 'Bellion', epNum, subtype: subdub ?? null } });
        };

        fetchSources().catch(err => {
            if (!controller.signal.aborted && mountedRef.current) {
                console.error('[PlayerComponent] fetchSources uncaught:', err);
                dispatch({ type: 'SET_ERROR', message: null });
            }
        });

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        id, epNum, resolvedEpId, prefetchDone,
        routeTypeParam, routeServerHint, bundleEpisode, bundleLoading,
        canUseZoroForEpisode, isAniflixServer, serverName,
        isIgrisActiveServer, selectedServer?.type, selectedServer?.name,
        epId, manualHindiServer,
    ]);

    // ─────────────────────────────────────────────────────────────────────────
    // Zoro retry
    // ─────────────────────────────────────────────────────────────────────────
    const handleZoroPlaybackError = useCallback(async () => {
        if (ps.playerMode !== 'zoro' || !resolvedEpId || zoroRetryInFlightRef.current) return;
        if (zoroRetryRef.current >= MAX_ZORO_RETRIES) { dispatch({ type: 'SET_ERROR', message: null }); return; }

        zoroRetryInFlightRef.current = true;
        zoroRetryRef.current += 1;
        const attempt = zoroRetryRef.current;
        const excludeKeys = lastZoroKeyRef.current ? [lastZoroKeyRef.current] : [];

        try {
            dispatch({ type: 'CLEAR_ERROR' });
            dispatch({ type: 'SET_LOADING', value: true });
            if (attempt === 1) toast.error('Stream error. Finding alternative source...', { duration: 2200 });

            const tryZoro = async (category) => {
                const result = await resolveSource({ zoroEpisodeId: resolvedEpId, aniflixMatch: aniflixMatchRef.current, episodeNumber: parseInt(epNum), language: category === 'dub' ? 'english' : 'sub', server: 'Zoro', quality: 'hd-2', titles, excludeZoroKeys: excludeKeys, excludeBellionLinkIds: excludeKeys });
                const response = result?.data || result;
                if (!response?.sources?.length) return null;
                const url = response.sources.find(s => s.quality === 'default' || s.quality === 'auto')?.url ||
                    response.sources.find(s => s.quality === '1080p')?.url ||
                    response.sources.find(s => s.type === 'hls' || s.isM3U8)?.url ||
                    response.sources[0]?.url;
                return url ? { url, response, category } : null;
            };

            const [primary, alt] = await Promise.all([
                tryZoro(currentSubdubSnap.current === 'dub' ? 'dub' : 'sub'),
                currentSubdubSnap.current === 'dub' ? tryZoro('sub') : Promise.resolve(null),
            ]);

            const zoroResult = primary ?? alt;
            if (!mountedRef.current) return;

            if (zoroResult) {
                applyZoroResult({ zoroResult, epId, epNum, saveIframeHistory, dispatch });
                return;
            }

            dispatch({ type: 'SET_LOADING', value: false });
            if (attempt >= MAX_ZORO_RETRIES) dispatch({ type: 'SET_ERROR', message: null });
        } catch (err) {
            console.error('[PlayerComponent] Zoro rotation error:', err);
            if (mountedRef.current) {
                dispatch({ type: 'SET_LOADING', value: false });
                if (attempt >= MAX_ZORO_RETRIES) dispatch({ type: 'SET_ERROR', message: null });
            }
        } finally { zoroRetryInFlightRef.current = false; }
    }, [ps.playerMode, resolvedEpId, epNum, titles, epId, saveIframeHistory]);

    // ── MegaPlay event listener ──
    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleMegaPlayMessage = (event) => {
            const TRUSTED = new Set(['https://megaplay.buzz', 'https://megacloud.tv']);
            if (!TRUSTED.has(event.origin)) return;
            let d = event.data;
            if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }

            if (d.event === 'time' || d.type === 'time' || d.type === 'watching-log') {
                megaPlayTimeRef.current = d.time || d.currentTime || megaPlayTimeRef.current;
                megaPlayDurationRef.current = d.duration || megaPlayDurationRef.current;
            }

            const isComplete = d.event === 'complete' || d.type === 'complete';
            if (isComplete && settings?.autonext) {
                const next = groupedEp?.nextep?.number;
                if (next) {
                    const watchType = normalizeWatchType(currentSubdubSnap.current || 'sub');
                    const srv = (ps.aniflixServerName || provider) ?? null;
                    const nextUrl = buildWatchUrl({ animeId: id, episodeNumber: next, type: watchType, server: srv, episode: groupedEp?.nextep });
                    setWatchRoute({ animeId: id, epNum: String(next), epId: null, type: watchType, server: srv });
                    window.history.pushState({ watch: true }, '', nextUrl);
                }
            }

            if (d.event === 'error' || d.type === 'error') handleAniflixIframeFailure();
        };

        const triggerFinalSave = () => {
            const currentTime = megaPlayTimeRef.current;
            const duration = megaPlayDurationRef.current;
            const sessionDuration = Math.floor((Date.now() - megaPlayStartTimeRef.current) / 1000);
            if (currentTime <= 0 || !id || !epNum) return;

            const username = userProfile?.username || session?.user?.name || session?.user?.email || 'Guest';
            const historyData = {
                aniId: String(id), aniTitle: data?.title?.[animetitle] || data?.title?.romaji,
                epTitle: `EP ${epNum}`, image: thumbnailSnap.current || data?.bannerImage || '',
                epId: resolvedEpId, epNum: Number(epNum), timeWatched: currentTime, duration,
                provider: ps.aniflixServerName || provider || 'MegaPlay',
                subtype: currentSubdubSnap.current || 'sub',
                genres: data?.genres ?? [], isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
                createdAt: new Date().toISOString(),
            };

            UpdateVideoProgress(String(id), historyData);
            try { updateEp(historyData, username); } catch { }

            if (user?.uid && sessionDuration > 5) {
                import('@/lib/firestoreService').then(({ firestoreService }) => {
                    firestoreService.updateWatchStats(user.uid, sessionDuration, false, id, {
                        title: data?.title?.[animetitle] || data?.title?.romaji,
                        image: thumbnailSnap.current || data?.bannerImage || '',
                        epNum: Number(epNum),
                    });
                }).catch(err => console.error('[MegaPlay] Firebase save failed:', err));
            }
        };

        window.addEventListener('message', handleMegaPlayMessage);
        window.addEventListener('beforeunload', triggerFinalSave);
        return () => {
            window.removeEventListener('message', handleMegaPlayMessage);
            window.removeEventListener('beforeunload', triggerFinalSave);
            triggerFinalSave();
        };
    }, [
        id, epNum, userProfile, session, data, animetitle, resolvedEpId,
        provider, UpdateVideoProgress, settings?.autonext,
        groupedEp?.nextep?.number, handleAniflixIframeFailure,
        setWatchRoute, user?.uid, ps.aniflixServerName,
    ]);

    // ─────────────────────────────────────────────────────────────────────────
    // Intro skip handlers — stable callbacks, no inline function per render
    // ─────────────────────────────────────────────────────────────────────────

    const handleSkipIntroEmbed = useCallback(() => {
        if (!introSkip) return;
        setIsIntroSkipVisible(false);
        const offset = Math.floor(introSkip.endTime);
        dispatch({
            type: 'SET_EMBED_FALLBACK',
            embedUrl: appendTimeParam(ps.directEmbedUrl, offset),
        });
    }, [introSkip, ps.directEmbedUrl]);

    const handleSkipIntroAniflix = useCallback(() => {
        if (!introSkip) return;
        setIsIntroSkipVisible(false);
        const offset = Math.floor(introSkip.endTime);
        dispatch({
            type: 'SET_ANIFLIX_EMBED_URL_ONLY',
            embedUrl: appendTimeParam(ps.aniflixEmbedUrl, offset),
        });
    }, [introSkip, ps.aniflixEmbedUrl]);

    // ─────────────────────────────────────────────────────────────────────────
    // Bellion quality overlay (memoized, only rebuilds on deps change)
    // ─────────────────────────────────────────────────────────────────────────
    const BellionOverlay = useMemo(() => {
        if (ps.playerMode !== 'zoro' || !ps.src || ps.cloudioMode) return null;
        return (
            <div className="absolute top-2 left-2 z-10 flex items-center gap-2 pointer-events-auto">
                {ps.zoroSources.length > 1 && (
                    <div ref={zoroQualityMenuRef} className="relative">
                        <button
                            onClick={() => setShowZoroQualityMenu(v => !v)}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer"
                            style={{ background: 'rgba(239,68,68,0.2)', borderColor: 'rgba(239,68,68,0.4)' }}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-80">
                                <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
                                <path fillRule="evenodd" d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" clipRule="evenodd" />
                            </svg>
                            <span>{ps.zoroSources.find(s => s.url === ps.src)?.quality || 'Quality'}</span>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-3 h-3 transition-transform ${showZoroQualityMenu ? 'rotate-180' : ''}`}>
                                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z" clipRule="evenodd" />
                            </svg>
                        </button>
                        {showZoroQualityMenu && (
                            <div className="absolute top-full left-0 mt-1 min-w-[120px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)] z-30"
                                style={{ background: 'rgba(10,10,14,0.95)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}>
                                {ps.zoroSources.map((s, i) => (
                                    <button key={`zq-${i}`} onClick={() => { dispatch({ type: 'SET_SRC', src: s.url }); setShowZoroQualityMenu(false); }}
                                        className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer">
                                        <span>{s.quality}</span>
                                        {s.url === ps.src && (
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-green-400 flex-shrink-0">
                                                <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143z" clipRule="evenodd" />
                                            </svg>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {ps.zoroDownloadUrl && (
                    <a href={ps.zoroDownloadUrl} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer no-underline"
                        style={{ background: 'rgba(59,130,246,0.2)', borderColor: 'rgba(59,130,246,0.4)' }}>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-80">
                            <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z" />
                            <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
                        </svg>
                        <span>Download</span>
                    </a>
                )}
            </div>
        );
    }, [ps.playerMode, ps.src, ps.cloudioMode, ps.zoroSources, ps.zoroDownloadUrl, showZoroQualityMenu]);

    // ─────────────────────────────────────────────────────────────────────────
    // Economy gate — early return AFTER all hooks (rules of hooks compliance)
    // ─────────────────────────────────────────────────────────────────────────
    const shouldBlockControlledPlayback = Boolean(
        watchSession.blocked && watchSession.controlled &&
        ((ps.playerMode === 'zoro' && ps.src) || hasSharedBeruSource)
    );

    if (shouldBlockControlledPlayback) {
        return (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className='relative z-20 overflow-visible xl:w-[99%]' id="player-container">
                <div className="relative w-full aspect-video rounded-[12px] overflow-hidden bg-[#060608]">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(244,211,94,0.12),transparent_50%)]" />
                    <div className="relative flex h-full w-full items-center justify-center p-4 sm:p-6">
                        <EconomyWatchBanner className="w-full max-w-2xl" isGuest={!user} isControlled blocked
                            blockReason={watchSession.blockedReason || 'points_exhausted'}
                            sourceLabel={(effectiveServer?.alias || effectiveServer?.name) ?? null}
                            sourceType={effectiveServer?.type ?? null} />
                    </div>
                </div>
            </motion.div>
        );
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Render
    // ─────────────────────────────────────────────────────────────────────────
    return (
        <div className='relative z-20 overflow-visible xl:w-[99%]' id="player-container">
            <div>
                <div className="relative w-full aspect-video rounded-[8px] overflow-visible">

                    {/* Bellion (Zoro) Vidstack player */}
                    {!ps.error && ps.playerMode === 'zoro' && ps.src && (
                        <div className="h-full w-full relative">
                            <Player dataInfo={data} id={id} groupedEp={groupedEp} session={session} savedep={savedep}
                                src={ps.src} ambientSrc={ps.src} subtitles={ps.subtitles} thumbnails={ps.thumbnails}
                                skiptimes={ps.skiptimes} poster={thumbnail}
                                onReady={() => dispatch({ type: 'SET_PLAYER_READY', value: true })}
                                onPlaybackError={handleZoroPlaybackError}
                                crossOrigin="anonymous" referrerPolicy="no-referrer" />
                            {BellionOverlay}
                            {ps.cloudioMode && !ps.loading && (
                                <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border pointer-events-none"
                                    style={{ background: '#a855f733', borderColor: '#a855f755' }}>
                                    Cloudio · Hindi Dub
                                </div>
                            )}
                        </div>
                    )}

                    {/* Direct / Beru player */}
                    {!ps.error && ps.playerMode === 'direct' && !ps.loading && hasSharedBeruSource && (
                        <div className="h-full w-full relative overflow-visible rounded-[8px]">
                            <BeruPlayer
                                variant={settings?.playerUI || 'vidstack'} id={id} dataInfo={data}
                                title={currentEpisodeTitle || `Episode ${epNum}`} poster={thumbnail}
                                groupedEp={groupedEp} session={session} savedep={savedep}
                                track={sharedBeruTrack} sources={ps.directSources} downloads={ps.directDownloads}
                                subtitles={ps.subtitles ?? []} thumbnails={ps.thumbnails}
                                skiptimes={ps.skiptimes ?? []}
                                serverLabel={ps.directServerLabel || aniflixServerDisplayName}
                                forceFramedSkin={isDirectSharedPlayerMode}
                                onReady={() => dispatch({ type: 'SET_PLAYER_READY', value: true })}
                                onEnded={handleBeruEpisodeComplete}
                                onPlaybackError={handleDirectPlaybackError} />
                        </div>
                    )}

                    {/* Iframe embed fallback */}
                    {!ps.error && ps.playerMode === 'embed' && !ps.loading && ps.directEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe key={ps.directEmbedUrl} src={ps.directEmbedUrl} className="w-full h-full border-0"
                                allowFullScreen allow="autoplay; fullscreen; picture-in-picture"
                                sandbox="allow-forms allow-pointer-lock allow-same-origin allow-scripts"
                                title={`Episode ${epNum}`}
                                onLoad={() => dispatch({ type: 'SET_PLAYER_READY', value: true })} />
                            {isIntroSkipVisible && introSkip && <SkipIntroButton onSkip={handleSkipIntroEmbed} />}
                        </div>
                    )}

                    {/* Aniflix iframe */}
                    {!ps.error && ps.playerMode === 'aniflix' && !ps.loading && ps.aniflixEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe key={iframeKey} src={ps.aniflixEmbedUrl} className="w-full h-full border-0"
                                allowFullScreen allow="autoplay; fullscreen; picture-in-picture"
                                sandbox={ps.aniflixServerName === 'Anikoto' ? "allow-forms allow-pointer-lock allow-same-origin allow-scripts" : undefined}
                                title={`Episode ${epNum} - ${isHindiServerName(ps.aniflixServerName) ? 'Hindi Dub' : 'Sub'} (${ps.aniflixServerName})`}
                                onLoad={() => { aniflixReadyRef.current = true; clearAniflixIframeTimeout(); dispatch({ type: 'SET_PLAYER_READY', value: true }); }}
                                onError={handleAniflixIframeFailure} />
                            {isIntroSkipVisible && introSkip && <SkipIntroButton onSkip={handleSkipIntroAniflix} />}
                            {/* Ad-shield overlay */}
                            <div className="absolute top-0 left-0 w-full h-[80%] z-10 pointer-events-none" />
                            <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border pointer-events-none"
                                style={{ background: `${activeServerTheme}33`, borderColor: `${activeServerTheme}55` }}>
                                {ps.aniflixServerName} · {isHindiServerName(ps.aniflixServerName) ? 'Hindi Dub' : 'English Sub'}
                            </div>
                        </div>
                    )}

                    {/* Loading / Error overlay — dot matrix loader shown for both buffering AND error states */}
                    <AnimatePresence>
                        {(ps.error || showBuffer) && (
                            <motion.div initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}
                                className="absolute inset-0 z-20 h-full w-full flex items-center justify-center rounded-[8px] overflow-hidden">
                                <div className="absolute inset-0 bg-gradient-to-br from-[#0a0a10] via-[#050508] to-[#020203]" />
                                {thumbnail && (
                                    <div className="absolute inset-0 bg-cover bg-center transition-all duration-700"
                                        style={{ backgroundImage: `url(${thumbnail})`, filter: 'blur(5px) brightness(0.7)' }} />
                                )}

                                <div className="relative z-30 flex flex-col items-center justify-center gap-3 p-8 sm:max-w-md w-full">
                                    <div className="relative flex items-center justify-center w-24 h-24">
                                        {DotmLoaderComponent
                                            ? <DotmLoaderComponent size={80} dotSize={10} cellPadding={6} color={activeServerTheme} opacityBase={0.3} opacityMid={0.6} opacityPeak={1.0} speed={1.5} className="relative z-10" />
                                            : <div className="w-[80px] h-[80px] relative z-10" />
                                        }
                                    </div>
                                    <div className="space-y-2 text-center">
                                        <h3 className="text-lg font-bold tracking-tight text-white/90 animate-pulse">{loadingMessage}</h3>
                                        {currentEpisodeTitle && (
                                            <p className="text-[12px] font-medium text-white/50 max-w-[28ch] mx-auto truncate">{currentEpisodeTitle}</p>
                                        )}
                                        <div className="flex items-center justify-center gap-1.5 pt-2 text-[11px] font-bold text-white/40 uppercase tracking-wider">
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 opacity-60">
                                                <path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7.5-3.5a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V6.5Z" clipRule="evenodd" />
                                            </svg>
                                            <span>{randomTip}</span>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    );
}

export default PlayerComponent;

// ─────────────────────────────────────────────────────────────────────────────
// Module-level pure helpers (extracted from component body)
// ─────────────────────────────────────────────────────────────────────────────

function flattenBundleServers(bundleEpisode) {
    if (!bundleEpisode?.servers) return [];
    return [
        ...(bundleEpisode.servers.hindi ?? []).map(s => ({ ...s, _bucket: 'hindi', language: 'hindi' })),
        ...(bundleEpisode.servers.eng ?? []).map(s => ({ ...s, _bucket: 'eng', language: 'english' })),
        ...(bundleEpisode.servers.jap ?? []).map(s => ({ ...s, _bucket: 'jap', language: 'sub' })),
    ];
}

function findBundleServer(bundleEpisode, hint) {
    if (!hint) return null;
    return flattenBundleServers(bundleEpisode).find(s => {
        const name = s.server_name || s.server_alias || s.name;
        return normalizeServerName(name) === hint || normalizeServerName(s.server_alias || name) === hint;
    }) ?? null;
}

function buildMiruroServerObj(entry) {
    const name = entry.server_name || entry.server_alias || entry.name;
    const sp = entry.stream_provider || '';
    let type = entry.type || 'miruro';
    if (sp === 'miruro' || sp === 'animepahe') type = 'miruro';
    else if (sp === 'desidub') type = 'aniflix';
    return {
        name,
        alias: entry.server_alias || name,
        type,
        language: entry.language,
        stream_provider: sp,
        theme: '#4CC9F0',
    };
}

function appendTimeParam(url, seconds) {
    if (!url) return url;
    try {
        const u = new URL(url);
        u.searchParams.set('start', String(seconds));
        u.searchParams.set('t', String(seconds));
        return u.toString();
    } catch {
        const sep = url.includes('?') ? '&' : '?';
        return `${url}${sep}start=${seconds}&t=${seconds}`;
    }
}

function applyZoroResult({ zoroResult, epId, epNum, saveIframeHistory, dispatch }) {
    const { url, response, category: usedCategory } = zoroResult;
    const subtitlesRaw = response.tracks || response.subtitles || [];
    const subtitles = subtitlesRaw.map(i => ({
        src: i?.file || i?.url,
        label: i?.label || i?.lang,
        kind: i?.kind === 'thumbnails' ? 'thumbnails' : 'subtitles',
        default: i?.default || i?.lang === 'English',
        srcLang: i?.srcLang || i?.srclang || null,
        srclang: i?.srcLang || i?.srclang || null,
    }));
    const skiptimes = [
        ...(response?.intro?.end > 0 ? [{ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' }] : []),
        ...(response?.outro?.end > 0 ? [{ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' }] : []),
    ];
    const qualitySources = (response.sources || []).filter(s => s?.url).map(s => ({ quality: s.quality || 'auto', url: s.url }));

    dispatch({
        type: 'SET_ZORO_SOURCE',
        src: url,
        subtitles: subtitles.filter(s => s.kind !== 'thumbnails'),
        thumbnails: subtitles.filter(s => s.kind === 'thumbnails'),
        skiptimes,
        downloadUrl: response?.download ?? null,
        qualitySources,
        category: usedCategory,
    });

    useNowPlaying.setState({ nowPlaying: { download: response?.download ?? null, skiptimes, epId: epId ?? null, provider: 'Bellion', epNum, subtype: usedCategory, src: url, isAniflix: false } });
    saveIframeHistory('Bellion');
}

function resolveAniflixDirectResult(result, track, srvAlias) {
    const subtitlesRaw = (result.subtitles || []).map(i => ({
        src: i?.file || i?.url || i?.src,
        file: i?.file || i?.url || i?.src,
        url: i?.file || i?.url || i?.src,
        label: i?.label || i?.lang,
        kind: i?.kind === 'thumbnails' ? 'thumbnails' : 'subtitles',
        default: i?.default || i?.lang === 'English',
        srcLang: i?.srcLang || i?.srclang || null,
        srclang: i?.srcLang || i?.srclang || null,
    })).filter(e => e.src);

    const thumbnailsRaw = [
        ...subtitlesRaw.filter(e => e.kind === 'thumbnails'),
        ...(Array.isArray(result.thumbnails) ? result.thumbnails.map(t =>
            typeof t === 'string'
                ? { src: t, file: t, url: t, label: 'Thumbnails', kind: 'thumbnails' }
                : { src: t?.file || t?.url || t?.src, file: t?.file || t?.url || t?.src, url: t?.file || t?.url || t?.src, label: t?.label || 'Thumbnails', kind: 'thumbnails' }
        ) : []),
    ].filter(e => e.src);

    const qualitySources = result.sources
        .filter(s => s?.url || s?.streamUrl)
        .map(s => ({
            streamUrl: s.streamUrl || s.url,
            download: s.directDownload || s.download || s.streamUrl || s.url,
            link: s.directDownload || s.download || s.streamUrl || s.url,
            resolution: s.quality || s.resolution || 'auto',
            quality: s.quality || s.resolution || 'auto',
            type: s.type || (s.isM3U8 ? 'hls' : 'auto'),
            isM3U8: s.isM3U8 === true,
            isDub: normalizeDirectTrack(track) === 'dub',
        }));

    const directDownload = result?.downloads?.[0]?.url || result?.downloads?.[0]?.download || qualitySources[0]?.download || null;
    const skiptimes = [
        buildSkipEntry(result?.skipTimes?.intro, 'Opening'),
        buildSkipEntry(result?.skipTimes?.outro, 'Ending'),
    ].filter(Boolean);

    return {
        payload: {
            sources: qualitySources,
            downloads: qualitySources.map(s => ({ ...s, download: s.download || directDownload, link: s.link || directDownload })),
            subtitles: subtitlesRaw.filter(e => e.kind !== 'thumbnails'),
            thumbnails: thumbnailsRaw,
            skiptimes,
            streamUrl: qualitySources[0]?.streamUrl || null,
        },
        directDownload,
    };
}

// Hosts that look like embeds but can be extracted via the Igris extractor
const IGRIS_EXTRACTABLE_HOSTS = /bysekoze\.com|bysedikamoum\.com|filemoon\.|byse\.sx/i;

async function resolveMiruroPayload({
    payload, preferredBucket, activeSrvAlias,
    epId, epNum, saveIframeHistory, dispatch,
    setDubLanguage, activateDirectPlayback, useNowPlaying,
    loadExtractorBackedDirectSource,
}) {
    const engSources = payload?.sources?.eng ?? [];
    const japSources = payload?.sources?.jap ?? [];
    const preferred = preferredBucket === 'eng' ? engSources : japSources;
    const fallback = preferredBucket === 'eng' ? japSources : engSources;
    const list = preferred.length > 0 ? preferred : fallback;
    const resolvedIsDub = preferred.length > 0 ? preferredBucket === 'eng' : fallback === engSources;
    const resolvedTrack = resolvedIsDub ? 'dub' : 'sub';
    const rawDownload = payload.raw?.download || payload.download || null;
    const directDownloadsList = rawDownload ? [{ name: 'Pahe.win Download', download: rawDownload, link: rawDownload, isDub: resolvedIsDub, quality: 'auto' }] : [];

    if (list.length === 0) throw new Error('No playable sources returned by Miruro API.');

    const qualitySources = list
        .filter(s => s?.playbackMode !== 'embed' && s?.type !== 'embed' && !s?.embed && !s?.iframe)
        .map(s => {
            const playUrl = s.streamUrl || s.url || s.src;
            if (!playUrl) return null;
            const isM3U8 = s.isM3U8 || /\.m3u8($|\?)/i.test(playUrl);
            return { streamUrl: playUrl, download: s.download || playUrl, link: s.download || playUrl, resolution: s.resolution || s.quality || 'auto', quality: s.resolution || s.quality || 'auto', type: isM3U8 ? 'hls' : 'mp4', isM3U8, isDub: resolvedIsDub };
        }).filter(Boolean);

    // Append extractable embed sources (bysekoze/filemoon) as virtual entries at the
    // end of the quality sources list. They carry _extractEmbed so handleDirectPlaybackError
    // knows to run the Igris extractor on them rather than try to stream them directly.
    const extractableEmbeds = list
        .filter(s => (s.embed || s.iframe) && IGRIS_EXTRACTABLE_HOSTS.test(s.embed || s.iframe || ''))
        .map(s => {
            const embedUrl = s.embed || s.iframe;
            return { streamUrl: embedUrl, _extractEmbed: embedUrl, embed: embedUrl, download: rawDownload || null, link: rawDownload || null, resolution: 'auto', quality: 'auto', type: 'embed', isM3U8: false, isDub: resolvedIsDub };
        })
        .filter(Boolean);

    const allSources = [...qualitySources, ...extractableEmbeds];

    if (allSources.length === 0) {
        // No direct sources AND no extractable embeds — try raw iframe as last resort
        const embedSource = list.find(s => s.embed || s.iframe);
        if (!embedSource) throw new Error('No direct play URL or embed found for Miruro server.');
        const embedUrl = embedSource.embed || embedSource.iframe;
        dispatch({ type: 'SET_EMBED_FALLBACK', embedUrl });
        dispatch({ type: 'SET_SUBDUB', subdub: resolvedTrack });
        setDubLanguage(resolvedIsDub ? 'english' : 'sub');
        useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: activeSrvAlias, epNum, subtype: resolvedTrack, src: embedUrl, isAniflix: false, download: rawDownload, downloads: directDownloadsList } });
        saveIframeHistory(activeSrvAlias);
        return;
    }

    // If all we have are extractable embeds (no real mp4/hls sources), extract immediately
    if (qualitySources.length === 0 && extractableEmbeds.length > 0) {
        const firstEmbed = extractableEmbeds[0];
        const embedUrl = firstEmbed._extractEmbed || firstEmbed.streamUrl;
        if (IGRIS_EXTRACTABLE_HOSTS.test(embedUrl) && typeof loadExtractorBackedDirectSource === 'function') {
            console.log(`[resolveMiruroPayload] Only embed sources available, attempting Igris extraction: ${embedUrl}`);
            try {
                const extracted = await loadExtractorBackedDirectSource({
                    embedUrl,
                    serverName: 'filemoon',
                    subtype: resolvedTrack,
                });
                if (extracted?.sources?.length > 0) {
                    const didActivate = activateDirectPlayback(extracted, activeSrvAlias, resolvedTrack);
                    if (didActivate) {
                        useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: activeSrvAlias, epNum, subtype: resolvedTrack, src: extracted.sources[0]?.streamUrl, isAniflix: false, download: rawDownload || extracted.downloads?.[0]?.download, downloads: extracted.downloads ?? directDownloadsList, skiptimes: extracted.skiptimes ?? [] } });
                        saveIframeHistory(activeSrvAlias);
                        return;
                    }
                }
            } catch (extractErr) {
                console.warn(`[resolveMiruroPayload] Igris extraction failed for ${embedUrl}:`, extractErr);
            }
        }
        // Extraction failed — load as raw iframe fallback
        dispatch({ type: 'SET_EMBED_FALLBACK', embedUrl });
        dispatch({ type: 'SET_SUBDUB', subdub: resolvedTrack });
        setDubLanguage(resolvedIsDub ? 'english' : 'sub');
        useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: activeSrvAlias, epNum, subtype: resolvedTrack, src: embedUrl, isAniflix: false, download: rawDownload, downloads: directDownloadsList } });
        saveIframeHistory(activeSrvAlias);
        return;
    }

    // We have at least some direct mp4/hls sources. Include extractable embeds at the end
    // so handleDirectPlaybackError can rotate into them after real sources are exhausted.
    const mappedDownloads = allSources.map(s => ({ ...s, download: rawDownload || s.download, link: rawDownload || s.link }));
    const didActivate = activateDirectPlayback({ sources: allSources, downloads: mappedDownloads, subtitles: [], thumbnails: [], skiptimes: [], streamUrl: allSources[0].streamUrl }, activeSrvAlias, resolvedTrack);

    if (!didActivate) throw new Error('Failed to activate direct playback.');

    useNowPlaying.setState({ nowPlaying: { epId: epId ?? null, provider: activeSrvAlias, epNum, subtype: resolvedTrack, src: allSources[0].streamUrl, isAniflix: false, download: rawDownload || allSources[0].download, downloads: mappedDownloads, skiptimes: [] } });
    saveIframeHistory(activeSrvAlias);
}