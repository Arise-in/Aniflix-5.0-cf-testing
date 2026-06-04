"use client"
import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { resolveSource } from '@/actions/source';
import Player from './VidstackPlayer/player';
import BeruPlayer from './BeruPlayer';
import { toast } from 'sonner';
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
    buildWatchUrl, isHindiServerName, isIgrisServerName, normalizeServerName,
    normalizeWatchType, parseWatchRoute
} from '@/utils/watchUrl';
import { getBundleEpisode, buildServerAvailability } from '@/lib/episodeBundleClient';
import BrandSpinner from '@/components/BrandSpinner';
import { useEconomyStore } from '@/lib/store';
import { EconomyWatchBanner } from '@/components/economy/EconomyWidgets';
import { useMobilePortrait } from './useMobilePortrait';

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const PLAYER_TIPS = [
    "Press F for fullscreen",
    "Use arrow keys to seek",
    "Press M to mute/unmute",
    "Press Space to play/pause",
    "Double-click for fullscreen",
    "Press C for captions",
    "Scroll to adjust volume",
];

const MAX_ZORO_RETRIES = 3;
const ANIMEPAHE_RETRY_COOLDOWN_MS = 15000;

// ─────────────────────────────────────────────────────────────────────────────
// Module-level buffers (shared across renders, cleared on key change)
// ─────────────────────────────────────────────────────────────────────────────

const _serverBuffer = {};
const _animePaheBuffer = {};
const _prefetchPromises = {};
const _animePahePrefetchPromises = {};

const MAX_BUFFER_SIZE = 50;

function clearStaleBuffers() {
    const buffers = [_serverBuffer, _animePaheBuffer, _prefetchPromises, _animePahePrefetchPromises];
    buffers.forEach(buf => {
        const keys = Object.keys(buf);
        if (keys.length > MAX_BUFFER_SIZE) {
            // Delete oldest 20%
            const toDelete = Math.floor(MAX_BUFFER_SIZE * 0.2);
            keys.slice(0, toDelete).forEach(k => delete buf[k]);
        }
    });
}

function getPrefetchKey(animeId, epNum) {
    clearStaleBuffers();
    return `${animeId}:${epNum}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure utility helpers (no side-effects, safe to call anywhere)
// ─────────────────────────────────────────────────────────────────────────────

function normalizeImageSource(value) {
    if (!value) return null;
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return normalizeImageSource(value[0]);
    if (typeof value === 'object') {
        const c = value.extraLarge || value.large || value.medium || value.original ||
            value.preview || value.thumbnail || value.url || value.src ||
            value.path || value.file || null;
        if (c) return normalizeImageSource(c);
        if (value.image) return normalizeImageSource(value.image);
        if (value.img) return normalizeImageSource(value.img);
    }
    return null;
}

function getEpisodeNumber(episode) {
    const num = Number(
        episode?.number ?? episode?.episode ?? episode?.ep ??
        episode?.episodeNumber ?? episode?.ep_no ?? episode?.epNo ?? episode?.epNum
    );
    return Number.isFinite(num) ? num : null;
}

function resolveEpisodeTitle(title) {
    if (!title) return null;
    if (typeof title === 'string') return title;
    if (typeof title === 'number') return String(title);
    if (Array.isArray(title)) {
        for (const e of title) { const r = resolveEpisodeTitle(e); if (r) return r; }
        return null;
    }
    if (typeof title === 'object') {
        const c = title.en || title['x-jat'] || title.english || title.romaji ||
            title.ja || title.jp || title.native || title.userPreferred ||
            title.title || title.name || null;
        const r = resolveEpisodeTitle(c);
        if (r) return r;
        for (const v of Object.values(title)) { const n = resolveEpisodeTitle(v); if (n) return n; }
    }
    return null;
}

function normalizeEpisode(entry) {
    if (!entry) return null;
    const img = normalizeImageSource(entry?.img || entry?.image || entry?.thumbnail || entry?.poster || entry?.coverImage);
    const title = resolveEpisodeTitle(entry?.title || entry?.ep_title);
    const number = getEpisodeNumber(entry);
    return {
        ...entry,
        number: number ?? entry?.number ?? entry?.episode ?? entry?.ep_no ?? null,
        img: img || null, image: img || null,
        title: title || entry?.ep_title || null,
        description: entry?.synopsis || entry?.description || entry?.overview || entry?.summary || entry?.desc || null,
    };
}

function extractZoroEpisodeId(entry) {
    if (!entry) return null;
    const direct = entry?.id || entry?.episodeId || entry?.zoro_episode_id || entry?.zoroEpisodeId || entry?.zoroId || null;
    if (direct) return direct;
    const lists = [...(entry?.servers?.jap || []), ...(entry?.servers?.eng || [])];
    for (const srv of lists) {
        const c = normalizeServerName(srv?.server_name || srv?.server_alias || srv?.name);
        if ((c === "Anikai" || c === "Zoro") && srv?.link) return srv.link;
    }
    return null;
}

function extractAnimePaheSourceHint(entry) {
    if (!entry) return null;
    const hinted = Array.isArray(entry?.animepahe_links) ? entry.animepahe_links.filter(Boolean) : [];
    const ids = entry?.animepahe_ids || (entry?.animepahe_mal_id ? { mal_id: entry.animepahe_mal_id } : null);
    if (hinted.length > 0) return { links: hinted, ids, malId: ids?.mal_id || null };
    const lists = [...(entry?.servers?.eng || []), ...(entry?.servers?.jap || [])];
    const links = []; const seen = new Set();
    for (const srv of lists) {
        const c = normalizeServerName(srv?.server_name || srv?.server_alias || srv?.name);
        if (c === "AnimePahe" && srv?.link) {
            const raw = String(srv.link);
            if (raw.includes('session=') && raw.includes('ep=') && !seen.has(raw)) { seen.add(raw); links.push(raw); }
        }
    }
    if (links.length === 0 && !ids) return null;
    return { links, ids, malId: ids?.mal_id || null };
}

function mergeAnimePaheIds(primary, fallback) {
    if (!primary && !fallback) return null;
    const left = primary && typeof primary === 'object' ? primary : {};
    const right = fallback && typeof fallback === 'object' ? fallback : {};
    const keys = new Set([...Object.keys(right), ...Object.keys(left)]);
    const merged = {};
    for (const k of keys) {
        const p = left[k]; const f = right[k];
        merged[k] = (p !== null && p !== undefined && p !== '') ? p : f ?? null;
    }
    return merged;
}

function inferAnimePaheMediaType(url) {
    if (!url) return 'video/mp4';
    return /\.m3u8($|\?)/i.test(url) ? 'application/x-mpegurl' : 'video/mp4';
}

function isAnimePahePlayableUrl(url) {
    const v = String(url || '');
    if (!v) return false;
    if (/\/api\/hlsproxy\b/i.test(v)) return true;
    if (/pahe\.win/i.test(v)) return false;
    if (/https?:\/\/kwik\.[^/]+\/f\//i.test(v)) return false;
    return /\.m3u8($|\?)/i.test(v) || /\.mp4($|\?)/i.test(v) || /\/mp4\//i.test(v) || /owocdn\.top/i.test(v) || /uwucdn\.top/i.test(v);
}

function getAnimePahePreferredDirect(entry) {
    if (entry?.isPlayable === false) return null;
    return [entry?.mp4, entry?.streamUrl, entry?.download, entry?.link].find(isAnimePahePlayableUrl) || null;
}

function getAnimePaheSourcePriority(entry) {
    if (entry?.isPlayable === false) return 0;
    const direct = getAnimePahePreferredDirect(entry);
    let score = 0;
    if (entry?.mp4 && isAnimePahePlayableUrl(entry.mp4)) score += 200;
    if (entry?.streamUrl && isAnimePahePlayableUrl(entry.streamUrl)) score += 120;
    if (entry?.download && isAnimePahePlayableUrl(entry.download)) score += 60;
    if (entry?.url || entry?.proxiedUrl) score += 40;
    if (entry?.embed) score += 10;
    if (/kwik\.cx/i.test(direct || '')) score += 50;
    if (/uwucdn\.top|owocdn\.top/i.test(direct || '')) score += 20;
    return score;
}

function sortAnimePahePlayableSources(items = []) {
    return [...items].sort((a, b) => {
        const d = getAnimePaheSourcePriority(b) - getAnimePaheSourcePriority(a);
        return d !== 0 ? d : (parseInt(b?.resolution, 10) || 0) - (parseInt(a?.resolution, 10) || 0);
    });
}

function mergeAnimePaheSourceEntry(map, entry) {
    const playableDownload = entry?.isPlayable !== false && isAnimePahePlayableUrl(entry?.download);
    if (!entry?.streamUrl && !entry?.embed && !playableDownload) return;
    const key = [entry?.isDub === true ? 'dub' : 'sub', entry?.resolution || '', entry?.fanSub || entry?.fansub || ''].join('|');
    const existing = map.get(key);
    if (!existing) { map.set(key, entry); return; }
    const preferNext = getAnimePaheSourcePriority(entry) > getAnimePaheSourcePriority(existing);
    const preferred = preferNext ? entry : existing;
    const fallback = preferNext ? existing : entry;
    map.set(key, {
        ...existing, ...entry,
        embed: entry?.embed || existing?.embed || null,
        url: preferred?.url || fallback?.url || existing?.url || entry?.url || null,
        proxiedUrl: preferred?.proxiedUrl || fallback?.proxiedUrl || existing?.proxiedUrl || entry?.proxiedUrl || null,
        mp4: preferred?.mp4 || fallback?.mp4 || existing?.mp4 || entry?.mp4 || null,
        streamUrl: getAnimePahePreferredDirect(preferred) || getAnimePahePreferredDirect(fallback) || null,
        download: entry?.download || existing?.download || preferred?.download || fallback?.download || preferred?.mp4 || fallback?.mp4 || null,
        type: preferred?.type || entry?.type || existing?.type || inferAnimePaheMediaType(getAnimePahePreferredDirect(preferred) || existing?.embed || null),
    });
}

function normalizeAnimePahePrefetchPayload(json) {
    if (!json) return null;
    const normalizeSource = (source, forcedDub = null) => {
        const candidateUrl = source?.mp4 || source?.streamUrl || source?.download || source?.proxiedUrl || source?.url || source?.src || null;
        const isPlayable = source?.isPlayable !== false && isAnimePahePlayableUrl(candidateUrl);
        const streamUrl = isPlayable ? candidateUrl : null;
        return {
            embed: source?.embed || null, proxiedUrl: source?.proxiedUrl || null,
            url: streamUrl || source?.url || source?.src || null, streamUrl,
            mp4: streamUrl || null, resolution: source?.resolution || null,
            isDub: forcedDub === null ? source?.isDub === true : forcedDub,
            fanSub: source?.fanSub || source?.fansub || null,
            download: source?.download || source?.link || source?.mp4 || null,
            isPlayable,
            type: source?.type || inferAnimePaheMediaType(streamUrl || source?.embed || null),
        };
    };
    const groupedSources = [
        ...(Array.isArray(json?.sources?.jap) ? json.sources.jap.map(s => normalizeSource(s, false)) : []),
        ...(Array.isArray(json?.sources?.eng) ? json.sources.eng.map(s => normalizeSource(s, true)) : []),
    ];
    const groupedMp4Sources = [
        ...(Array.isArray(json?.mp4?.jap) ? json.mp4.jap.map(s => normalizeSource({ ...s, mp4: s?.mp4 || null, download: s?.mp4 || null }, false)) : []),
        ...(Array.isArray(json?.mp4?.eng) ? json.mp4.eng.map(s => normalizeSource({ ...s, mp4: s?.mp4 || null, download: s?.mp4 || null }, true)) : []),
    ];
    const flatSources = Array.isArray(json?.allSources) ? json.allSources.map(s => normalizeSource(s, s?.isDub === true)) : [];
    const normalizeDownload = (dl, forcedDub = null) => {
        const isDub = forcedDub === null ? dl?.isDub === true : forcedDub;
        const candidateUrl = dl?.mp4 || dl?.download || dl?.link || null;
        const isPlayable = dl?.isPlayable !== false && isAnimePahePlayableUrl(candidateUrl);
        const streamUrl = isPlayable ? candidateUrl : null;
        return {
            name: dl?.name || null, quality: dl?.quality || null, resolution: dl?.resolution || null,
            filesize: dl?.filesize || null, isDub, language: isDub ? 'eng' : 'jap',
            fansub: dl?.fanSub || dl?.fansub || null, fanSub: dl?.fanSub || dl?.fansub || null,
            pahe: dl?.pahe || null,
            download: dl?.download || dl?.link || dl?.mp4 || null,
            link: dl?.download || dl?.link || dl?.mp4 || null,
            embed: dl?.embed || null, mp4: streamUrl || null,
            streamUrl, type: inferAnimePaheMediaType(streamUrl), isPlayable,
        };
    };
    const groupedDownloads = [
        ...(Array.isArray(json?.downloads?.jap) ? json.downloads.jap.map(d => normalizeDownload(d, false)) : []),
        ...(Array.isArray(json?.downloads?.eng) ? json.downloads.eng.map(d => normalizeDownload(d, true)) : []),
    ];
    const flatDownloadsInput = Array.isArray(json?.downloads) ? json.downloads.map(d => normalizeDownload(d, d?.isDub === true)) : [];
    const normalizedDownloads = flatDownloadsInput.length > 0 ? flatDownloadsInput : groupedDownloads;
    const flatDownloads = normalizedDownloads.length > 0
        ? normalizedDownloads.sort((a, b) => (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0))
        : [];
    const mergedSourceMap = new Map();
    for (const s of [...groupedMp4Sources, ...(flatSources.length > 0 ? flatSources : groupedSources)]) {
        mergeAnimePaheSourceEntry(mergedSourceMap, s);
    }
    for (const d of flatDownloads) {
        mergeAnimePaheSourceEntry(mergedSourceMap, {
            embed: d?.embed || null, resolution: d?.resolution || null,
            isDub: d?.isDub === true, fanSub: d?.fanSub || d?.fansub || null,
            download: d?.download || d?.link || null, mp4: d?.mp4 || null,
            streamUrl: d?.streamUrl || d?.mp4 || null, isPlayable: d?.isPlayable !== false,
            type: d?.type || inferAnimePaheMediaType(d?.streamUrl || d?.mp4 || null),
        });
    }
    const allSources = [...mergedSourceMap.values()]
        .filter(s => (s?.isPlayable !== false) && (s?.streamUrl || s?.embed || s?.download))
        .sort((a, b) => {
            const d = getAnimePaheSourcePriority(b) - getAnimePaheSourcePriority(a);
            return d !== 0 ? d : (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0);
        });
    const fallbackDownloads = flatDownloads.length > 0 ? flatDownloads :
        allSources.filter(s => s?.download || s?.streamUrl).map(s => ({
            isDub: s.isDub === true, resolution: s.resolution || null,
            fansub: s.fanSub || null, fanSub: s.fanSub || null,
            download: s.download || s.streamUrl || null, link: s.download || s.streamUrl || null,
            embed: s.embed || null, language: s.isDub === true ? 'eng' : 'jap',
            mp4: s.mp4 || s.download || s.streamUrl || null,
            streamUrl: s.streamUrl || s.download || null,
            type: s.type || inferAnimePaheMediaType(s.streamUrl || s.download || null),
        }));
    const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
    const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;
    const best = bestSub || bestDub || null;
    return {
        available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
        link: json?.link || null, embed: json?.embed || best?.embed || null,
        downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
        resolution: json?.resolution || best?.resolution || '720',
        isDub: json?.isDub === true || best?.isDub === true,
        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };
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
    const apiUrl = workerUrl ? `${workerUrl}/api/aniflix/prefetch?${params.toString()}` : `/api/aniflix/prefetch?${params.toString()}`;
    const promise = fetch(apiUrl)
        .then(r => r.ok ? r.json() : null)
        .then(json => {
            if (!json) { delete _prefetchPromises[key]; return null; }
            if (!json?.match) { _serverBuffer[key] = {}; delete _prefetchPromises[key]; return json; }
            _serverBuffer[key] = json.results || {};
            return json;
        })
        .catch(e => { console.error('[Prefetch] error:', e); delete _prefetchPromises[key]; return null; });
    _prefetchPromises[key] = promise;
    return promise;
}

function getBufferedEmbed(animeId, epNum, serverName, track = null) {
    const key = getPrefetchKey(animeId, epNum);
    const buf = _serverBuffer[key];
    if (!buf) return null;
    const entry = buf[serverName];
    if (!entry?.available) return null;
    if (track === 'hindi' && entry.hindi) return entry.hindi;
    if (track === 'dub' && entry.dub) return entry.dub;
    if (track === 'sub' && entry.sub) return entry.sub;
    return entry.embedUrl || null;
}

function normalizeDirectTrack(track) {
    return track === 'dub' || track === 'hindi' ? 'dub' : 'sub';
}

function buildDirectPlaybackPayload({
    payload,
    serverLabel,
    track = 'sub',
    fallbackDownload = null,
}) {
    const directUrl =
        payload?.proxiedStreamUrl ||
        payload?.streamUrl ||
        payload?.url ||
        null;
    if (!directUrl) return null;

    const isDub = normalizeDirectTrack(track) === 'dub';
    const subtitles = Array.isArray(payload?.subtitles)
        ? payload.subtitles.map((item) => ({
            src: item?.url || item?.file || item?.src || null,
            file: item?.url || item?.file || item?.src || null,
            url: item?.url || item?.file || item?.src || null,
            label: item?.label || item?.lang || 'Subtitle',
            kind: item?.kind === 'thumbnails' ? 'thumbnails' : 'subtitles',
            default: item?.default === true,
            srcLang: item?.srcLang || item?.srclang || item?.lang || null,
            srclang: item?.srcLang || item?.srclang || item?.lang || null,
        })).filter((item) => item?.src || item?.file || item?.url)
        : [];

    const thumbnails = [];
    if (payload?.spritesheet) {
        thumbnails.push({
            src: payload.spritesheet,
            file: payload.spritesheet,
            url: payload.spritesheet,
            label: 'Thumbnails',
            kind: 'thumbnails',
        });
    }

    const skipTimes = [];
    const intro = payload?.skipTimes?.intro || payload?.skipIntro || null;
    const outro = payload?.skipTimes?.outro || payload?.skipOutro || null;

    if (intro && Number(intro.end) > Number(intro.start)) {
        skipTimes.push({
            startTime: Number(intro.start) || 0,
            endTime: Number(intro.end) || 0,
            text: 'Opening',
        });
    }
    if (outro && Number(outro.end) > Number(outro.start)) {
        skipTimes.push({
            startTime: Number(outro.start) || 0,
            endTime: Number(outro.end) || 0,
            text: 'Ending',
        });
    }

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
        downloads: [{
            ...source,
            download: fallbackDownload || directUrl,
            link: fallbackDownload || directUrl,
        }],
        subtitles: subtitles.filter((item) => item.kind !== 'thumbnails'),
        thumbnails: [
            ...thumbnails,
            ...subtitles.filter((item) => item.kind === 'thumbnails'),
        ],
        skiptimes: skipTimes,
        streamUrl: directUrl,
    };
}

function buildAnimePaheBufferEntry(normalized) {
    if (!normalized?.available || (!normalized.embed && normalized.allSources.length === 0)) {
        return { available: false, checkedAt: Date.now() };
    }
    return {
        available: true, checkedAt: Date.now(),
        link: normalized.link || null, embed: normalized.embed || null,
        downloadUrl: normalized.downloadUrl || null, resolution: normalized.resolution || '720',
        isDub: normalized.isDub === true,
        allSources: normalized.allSources || [],
        downloads: normalized.downloads || [],
        ids: normalized.ids || null,
    };
}

function fetchAnimePaheFromSourceApi(epNum, animeId, anilistId = null, links = []) {
    const dedupedLinks = [...new Set((links || []).filter(Boolean))];
    if (dedupedLinks.length === 0) return Promise.resolve(null);
    const key = getPrefetchKey(animeId, epNum);
    if (_animePahePrefetchPromises[key]) return _animePahePrefetchPromises[key];
    const buffered = _animePaheBuffer[key] || null;
    if (buffered?.available) return Promise.resolve(_animePaheBuffer[key]);
    if (buffered?.checkedAt && (Date.now() - buffered.checkedAt) < ANIMEPAHE_RETRY_COOLDOWN_MS) return Promise.resolve(buffered);
    const params = new URLSearchParams();
    params.set('episode', String(epNum));
    if (anilistId) params.set('anilistId', String(anilistId));
    dedupedLinks.forEach(link => params.append('animepaheLink[]', link));
    const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
    const apiUrl = workerUrl ? `${workerUrl}/api/anime/sources?${params.toString()}` : `/api/anime/sources?${params.toString()}`;
    const promise = fetch(apiUrl)
        .then(r => r.ok ? r.json() : null)
        .then(json => {
            const normalized = normalizeAnimePahePrefetchPayload(json);
            const entry = buildAnimePaheBufferEntry(normalized);
            _animePaheBuffer[key] = entry;
            return entry.available ? entry : normalized;
        })
        .catch(() => { _animePaheBuffer[key] = { available: false, checkedAt: Date.now() }; return null; })
        .finally(() => { delete _animePahePrefetchPromises[key]; });
    _animePahePrefetchPromises[key] = promise;
    return promise;
}

function prefetchAnimePaheViaLibrary(_titles, epNum, animeId, anilistId = null) {
    const titles = [...new Set((_titles || []).filter(Boolean))];
    if (titles.length === 0) return Promise.resolve(null);
    const key = getPrefetchKey(animeId, epNum);
    if (_animePahePrefetchPromises[key]) return _animePahePrefetchPromises[key];
    const buffered = _animePaheBuffer[key] || null;
    if (buffered?.available) return Promise.resolve(buffered);
    if (buffered?.checkedAt && (Date.now() - buffered.checkedAt) < ANIMEPAHE_RETRY_COOLDOWN_MS) return Promise.resolve(buffered);
    const params = new URLSearchParams();
    params.set('ep', String(epNum));
    if (anilistId) params.set('anilistId', String(anilistId));
    titles.forEach(t => params.append('titles[]', t));
    const promise = fetch(`/api/animepahe/prefetch?${params.toString()}`)
        .then(r => r.ok ? r.json() : null)
        .then(json => {
            const normalized = normalizeAnimePahePrefetchPayload(json);
            const entry = buildAnimePaheBufferEntry(normalized);
            _animePaheBuffer[key] = entry;
            return entry.available ? entry : normalized;
        })
        .catch(() => { _animePaheBuffer[key] = { available: false, checkedAt: Date.now() }; return null; })
        .finally(() => { delete _animePahePrefetchPromises[key]; });
    _animePahePrefetchPromises[key] = promise;
    return promise;
}

function prefetchAnimePaheOnDemand(titles, epNum, animeId, anilistId = null, sourceHint = null) {
    const links = Array.isArray(sourceHint?.links) ? sourceHint.links.filter(Boolean) : [];
    if (links.length > 0) return fetchAnimePaheFromSourceApi(epNum, animeId, anilistId, links);
    return prefetchAnimePaheViaLibrary(titles, epNum, animeId, anilistId);
}

function getBufferedAnimePahe(animeId, epNum) {
    const key = getPrefetchKey(animeId, epNum);
    return _animePaheBuffer[key] || null;
}

// ─────────────────────────────────────────────────────────────────────────────
// DownloadMenu component
// ─────────────────────────────────────────────────────────────────────────────

function DownloadMenu({ downloads = [], sources = [] }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return;
        const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const items = downloads.length > 0 ? downloads : sources
        .filter(s => s?.download || s?.streamUrl)
        .map(s => ({ resolution: s.resolution, isDub: s.isDub, download: s.download || s.streamUrl, link: s.download || s.streamUrl }));

    if (items.length === 0) return null;

    const ExternalIcon = () => (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-50 flex-shrink-0">
            <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Z" clipRule="evenodd" />
            <path fillRule="evenodd" d="M6.194 12.753a.75.75 0 0 0 1.06.053L16.5 4.44v2.81a.75.75 0 0 0 1.5 0v-4.5a.75.75 0 0 0-.75-.75h-4.5a.75.75 0 0 0 0 1.5h2.553l-9.056 8.194a.75.75 0 0 0-.053 1.06Z" clipRule="evenodd" />
        </svg>
    );

    const renderGroup = (filtered, prefix) =>
        filtered.map((d, i) => (
            <a key={`${prefix}-${i}`} href={d.download || d.link} target="_blank" rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer no-underline block">
                <span>{d.resolution ? `${d.resolution}p${prefix === 'dub' ? ' · Dub' : ''}` : d.quality || `Download${prefix === 'dub' ? ' · Dub' : ''}`}</span>
                <ExternalIcon />
            </a>
        ));

    return (
        <div ref={ref} className="relative inline-block">
            <button onClick={() => setOpen(v => !v)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer"
                style={{ background: 'rgba(59,130,246,0.2)', borderColor: 'rgba(59,130,246,0.4)' }} title="Download">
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
                <div className="absolute top-full left-0 mt-1 min-w-[150px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)] z-30"
                    style={{ background: 'rgba(10,10,14,0.95)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}>
                    {items.filter(d => !d.isDub).length > 0 && (
                        <><div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30">Sub</div>
                            {renderGroup(items.filter(d => !d.isDub), 'sub')}</>
                    )}
                    {items.filter(d => d.isDub).length > 0 && (
                        <><div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30 border-t border-white/5">Dub</div>
                            {renderGroup(items.filter(d => d.isDub), 'dub')}</>
                    )}
                </div>
            )}
        </div>
    );
}

function PlayerComponent({ id, epId: propEpId, provider: propProvider, epNum: propEpNum, subdub: propSubdub, data, episodeData: initialEpisodeData, session, savedep, prefetchSeed, directStreamData, isInstant, animepaheanimesession, animepaheepisodesession }) {
    const { user, userProfile } = useAuth();
    const [, UpdateVideoProgress] = useVideoProgressSave();
    const watchSession = useEconomyStore(s => s.watchSession);
    const searchParams = useSearchParams();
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

    // ── Derive stable route values ──
    const isRouteForCurrentAnime = routeAnimeId && String(routeAnimeId) === String(id);
    const propRouteType = normalizeWatchType(propSubdub || 'sub');
    const propRouteServer = propRouteType === 'hindi'
        ? (isHindiServerName(propProvider) ? propProvider : null)
        : normalizeServerName(propProvider || null);
    const routeTypeNormalized = normalizeWatchType(routeType || propRouteType);
    const routeServerNormalized = normalizeServerName(routeServer || null);
    const hasStaleRouteState = Boolean(
        isRouteForCurrentAnime && (
            String(routeEpNum || propEpNum || 1) !== String(propEpNum || 1) ||
            (routeEpId ?? null) !== (propEpId ?? null) ||
            routeTypeNormalized !== propRouteType ||
            routeServerNormalized !== normalizeServerName(propRouteServer || null)
        )
    );
    const shouldUseRouteState = Boolean(isRouteForCurrentAnime);
    const epNum = shouldUseRouteState && routeEpNum ? String(routeEpNum) : String(propEpNum || 1);
    const epId = shouldUseRouteState ? (routeEpId ?? null) : propEpId;
    const provider = shouldUseRouteState ? (routeServer ?? null) : propProvider;
    const subdub = shouldUseRouteState ? (routeType ?? propSubdub) : propSubdub;
    const bundle = useEpisodeBundleStore(s => s.bundle);
    const bundleEpisode = useMemo(() => getBundleEpisode(bundle, epNum), [bundle, epNum]);
    const animePaheSourceHint = useMemo(() => extractAnimePaheSourceHint(bundleEpisode), [bundleEpisode]);
    const isAniflixOnlyId = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));

    // ── Seed route from props ONLY on mount or when switching anime ──
    useEffect(() => {
        if (isRouteForCurrentAnime) return;
        setWatchRoute({
            animeId: id,
            epNum: String(propEpNum || 1),
            epId: propEpId || null,
            type: propRouteType,
            server: propRouteServer,
        });
    }, [id, propEpId, propEpNum, propRouteServer, propRouteType, setWatchRoute, isRouteForCurrentAnime]);

    // ── Sync route state back to URL (silent replace) ──
    useEffect(() => {
        if (!isRouteForCurrentAnime || typeof window === 'undefined') return;

        const currentUrl = buildWatchUrl({
            animeId: id,
            episodeNumber: epNum,
            type: subdub,
            server: provider,
        });

        const fullPath = window.location.pathname + window.location.search;
        if (fullPath !== currentUrl) {
            // ✅ FIX: Spread the existing window.history.state to preserve Next.js metadata keys!
            const nextJsState = typeof window.history.state === 'object' && window.history.state !== null ? window.history.state : {};
            window.history.replaceState({ ...nextJsState, watch: true }, '', currentUrl);
        }
    }, [id, epNum, subdub, provider, isRouteForCurrentAnime]);

    // ── Handle browser back/forward ──
    useEffect(() => {
        const handlePopState = () => {
            if (typeof window === 'undefined') return;
            const parts = window.location.pathname.split('/').filter(Boolean);
            const parsed = parseWatchRoute({ watchSegments: parts.slice(2), searchParams: new URLSearchParams(window.location.search) });
            if (!parsed?.animeId || String(parsed.animeId) !== String(id)) return;
            setWatchRoute({
                animeId: parsed.animeId,
                epNum: String(parsed.episodeNumber || 1),
                epId: parsed.episodeId || null,
                type: normalizeWatchType(parsed.type || 'sub'),
                server: normalizeServerName(parsed.provider || null),
            });
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [id, setWatchRoute]);


    // ── Episode list ──
    const [episodeData, setepisodeData] = useState(initialEpisodeData || null);
    useEffect(() => { if (initialEpisodeData) setepisodeData(initialEpisodeData); }, [initialEpisodeData]);
    const { dotmShape, dotmVariant } = useMemo(() => {
        // Deterministic but random-looking shape and variant based on episode number or id to prevent jumping on internal renders
        const seed = String(id || '') + String(epNum || '');
        let hash = 0;
        for (let i = 0; i < seed.length; i++) {
            hash = seed.charCodeAt(i) + ((hash << 5) - hash);
        }
        const absHash = Math.abs(hash);
        const shapes = ['square', 'circular', 'triangle', 'hex'];
        return {
            dotmShape: shapes[absHash % 4],
            dotmVariant: (absHash % 10) + 1
        };
    }, [id, epNum]);

    const [DotmLoaderComponent, setDotmLoaderComponent] = useState(null);
    useEffect(() => {
        let isMounted = true;
        import(`@/components/ui/dotm-${dotmShape}-${dotmVariant}`)
            .then((mod) => {
                const shapeCap = dotmShape.charAt(0).toUpperCase() + dotmShape.slice(1);
                const compName = `Dotm${shapeCap}${dotmVariant}`;
                if (isMounted) setDotmLoaderComponent(() => mod[compName] || mod.default);
            })
            .catch(console.error);
        return () => { isMounted = false; };
    }, [dotmShape, dotmVariant]);

    const getDmxPresetForTheme = useCallback((themeHex) => {
        const hex = String(themeHex || '').toLowerCase();
        if (hex.includes('a855f7') || hex.includes('purple')) return 'grad-aurora';
        if (hex.includes('22c55e') || hex.includes('green') || hex.includes('34d399')) return 'grad-neon';
        if (hex.includes('ef4444') || hex.includes('red') || hex.includes('orange')) return 'grad-fire';
        if (hex.includes('3b82f6') || hex.includes('blue') || hex.includes('cyan')) return 'grad-ocean';
        return 'grad-aurora'; // Stunning fallback glow preset
    }, []);
    useEffect(() => {
        if (!episodeData && !isAniflixOnlyId && bundle?.anime?.episodes?.length) {
            setepisodeData(bundle.anime.episodes);
        }
    }, [episodeData, isAniflixOnlyId, bundle]);

    // ── Player state ──
    const [src, setSrc] = useState(null);
    const [subtitles, setSubtitles] = useState(null);
    const [thumbnails, setThumbnails] = useState(null);
    const [skiptimes, setSkipTimes] = useState(null);

    const [aniflixEmbedUrl, setAniflixEmbedUrl] = useState(null);
    const [aniflixServerName, setAniflixServerName] = useState(null);
    const [cloudioMode, setCloudioMode] = useState(false);
    const [animePaheEmbedUrl, setAnimePaheEmbedUrl] = useState(null);
    const [animePaheSources, setAnimePaheSources] = useState([]);
    const animePaheHasDirectSource = useMemo(() => animePaheSources.some(s => s?.streamUrl), [animePaheSources]);
    const [animePaheQuality, setAnimePaheQuality] = useState(null);
    const [showQualityMenu, setShowQualityMenu] = useState(false);
    const [animePaheDownloads, setAnimePaheDownloads] = useState([]);
    const [animePaheIds, setAnimePaheIds] = useState(null);
    const [directSources, setDirectSources] = useState([]);
    const [directDownloads, setDirectDownloads] = useState([]);
    const [directServerLabel, setDirectServerLabel] = useState(null);
    const [zoroDownloadUrl, setZoroDownloadUrl] = useState(null);
    const [zoroSources, setZoroSources] = useState([]);
    const [showZoroQualityMenu, setShowZoroQualityMenu] = useState(false);
    const zoroQualityMenuRef = useRef(null);
    const [playerMode, setPlayerMode] = useState(() => {
        if (isAniflixOnlyId) return 'aniflix';
        if (isInstant) return 'animepahe';
        const normalizedPropProvider = normalizeServerName(propProvider || null);
        if (normalizedPropProvider === 'AnimePahe' || normalizedPropProvider === 'Beru') {
            return 'animepahe';
        }
        return 'zoro';
    });
    const [error, setError] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);

    const triggerError = useCallback((msg) => {
        setErrorMessage(msg);
        setError(true);
    }, []);

    const [isPlayerReady, setIsPlayerReady] = useState(false);
    const [loading, setLoading] = useState(true);
    const [showBuffer, setShowBuffer] = useState(true);
    const [groupedEp, setGroupedEp] = useState(null);
    const [currentSubdub, setCurrentSubdub] = useState(normalizeWatchType(subdub || 'sub'));
    const [resolvedEpId, setResolvedEpId] = useState(epId);
    const [serverAvailability, setServerAvailability] = useState({});

    const [isIntroSkipVisible, setIsIntroSkipVisible] = useState(false);
    const introSkip = useMemo(() => skiptimes?.find(s => s.text === 'Opening'), [skiptimes]);

    useEffect(() => {
        if (introSkip) {
            setIsIntroSkipVisible(true);
        } else {
            setIsIntroSkipVisible(false);
        }
    }, [introSkip, aniflixEmbedUrl, animePaheEmbedUrl]);

    useEffect(() => {
        if (isIntroSkipVisible) {
            const timer = setTimeout(() => {
                setIsIntroSkipVisible(false);
            }, 30000);
            return () => clearTimeout(timer);
        }
    }, [isIntroSkipVisible]);
    const [prefetchDone, setPrefetchDone] = useState(false);
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const isDirectSharedPlayerMode = playerMode === 'direct';
    const hasSharedBeruSource = useMemo(
        () => (playerMode === 'animepahe' && animePaheHasDirectSource) || (playerMode === 'direct' && directSources.length > 0),
        [animePaheHasDirectSource, directSources.length, playerMode],
    );
    const sharedBeruTrack = useMemo(
        () => (isDirectSharedPlayerMode ? normalizeDirectTrack(currentSubdub) : (currentSubdub === 'dub' ? 'dub' : 'sub')),
        [currentSubdub, isDirectSharedPlayerMode],
    );
    const sharedBeruSources = useMemo(
        () => (isDirectSharedPlayerMode ? directSources : animePaheSources),
        [animePaheSources, directSources, isDirectSharedPlayerMode],
    );
    const sharedBeruDownloads = useMemo(
        () => (isDirectSharedPlayerMode ? directDownloads : animePaheDownloads),
        [animePaheDownloads, directDownloads, isDirectSharedPlayerMode],
    );
    const sharedBeruSubtitles = useMemo(
        () => (isDirectSharedPlayerMode ? (subtitles || []) : []),
        [isDirectSharedPlayerMode, subtitles],
    );
    const sharedBeruThumbnails = useMemo(
        () => (isDirectSharedPlayerMode ? thumbnails : null),
        [isDirectSharedPlayerMode, thumbnails],
    );

    const activateDirectPlayback = useCallback((payload, serverLabel, subtype) => {
        if (!payload?.sources?.length) return false;

        setPlayerMode('direct');
        setSrc(null);
        setAniflixEmbedUrl(null);
        setAnimePaheEmbedUrl(null);
        setCloudioMode(false);
        setDirectSources(payload.sources || []);
        setDirectDownloads(payload.downloads || []);
        setDirectServerLabel(serverLabel || null);
        setSubtitles(payload.subtitles || []);
        setThumbnails(payload.thumbnails || []);
        setSkipTimes(prev => (payload.skiptimes && payload.skiptimes.length > 0) ? payload.skiptimes : (prev && prev.length > 0 ? prev : []));
        setCurrentSubdub((current) => (current === subtype ? current : subtype));
        setIsPlayerReady(true);
        return true;
    }, []);

    const loadExtractorBackedDirectSource = useCallback(async ({
        embedUrl,
        serverName,
        subtype,
        fallbackDownload = null,
    }) => {
        if (!embedUrl || !serverName) return null;

        const response = await fetch(
            `/api/extractor?url=${encodeURIComponent(embedUrl)}&server=${encodeURIComponent(serverName)}`,
        );
        if (!response.ok) return null;

        const json = await response.json();
        if (!json?.success) return null;

        return buildDirectPlaybackPayload({
            payload: json,
            serverLabel: serverName,
            track: subtype,
            fallbackDownload,
        });
    }, []);

    // ── Refs (never trigger re-renders) ──
    const bufferTimerRef = useRef(null);
    const prefetchKeyRef = useRef(null);
    const aniflixIframeTimeoutRef = useRef(null);
    const aniflixReadyRef = useRef(false);
    const aniflixMatchRef = useRef(null);
    const autoSwitchedRef = useRef(null);
    const lastFetchKeyRef = useRef(null);
    const lastResolvedRef = useRef(null);
    const lastAnimePaheLoadRef = useRef(null);
    const zoroRetryRef = useRef(0);
    const zoroRetryInFlightRef = useRef(false);
    const lastZoroKeyRef = useRef(null);
    const failedFallbackRef = useRef(new Set());
    const serverAvailabilityRef = useRef({});
    const lastDirectLoadRef = useRef(null);

    // ── Keep avail ref in sync WITHOUT re-triggering effects ──
    useEffect(() => { serverAvailabilityRef.current = serverAvailability; }, [serverAvailability]);
    useEffect(() => { aniflixReadyRef.current = isPlayerReady; }, [isPlayerReady]);
    useEffect(() => {
        if (typeof window === 'undefined' || !isPlayerReady) return;

        const iframeSource =
            playerMode === 'aniflix'
                ? aniflixEmbedUrl
                : (playerMode === 'animepahe' && !animePaheHasDirectSource ? animePaheEmbedUrl : null);

        if (!iframeSource) return;

        window.dispatchEvent(
            new CustomEvent('arise-player-state', {
                detail: {
                    source: iframeSource,
                    track: currentSubdub || null,
                    currentTime: 0,
                    duration: 0,
                    paused: false,
                    variant: playerMode === 'aniflix' ? 'aniflix-iframe' : 'beru-iframe',
                },
            }),
        );
    }, [
        animePaheEmbedUrl,
        animePaheHasDirectSource,
        aniflixEmbedUrl,
        currentSubdub,
        isPlayerReady,
        playerMode,
    ]);

    const setGlobalAvailability = useServerAvailability(s => s.setAvailability);
    const resetGlobalAvailability = useServerAvailability(s => s.resetAvailability);

    const randomTip = useMemo(() => PLAYER_TIPS[Math.floor(Math.random() * PLAYER_TIPS.length)], []);
    const currentEpisodeTitle = useMemo(() => resolveEpisodeTitle(groupedEp?.currentep?.title), [groupedEp?.currentep?.title]);

    // ── Derived server flags (stable, based on store + serverAvailability state) ──
    const routeServerHint = routeServerNormalized || normalizeServerName(propProvider || null) || null;
    const effectiveServer = useMemo(() => {
        if (selectedServer) return selectedServer;
        if (routeServerHint) {
            const hintSrv = servers.find(s => normalizeServerName(s.name) === routeServerHint || normalizeServerName(s.alias) === routeServerHint);
            if (hintSrv) return hintSrv;

            // Resolve dynamic/Miruro servers from the bundle episode
            if (bundleEpisode?.servers) {
                const allBundleServers = [
                    ...(bundleEpisode.servers.hindi || []),
                    ...(bundleEpisode.servers.eng || []),
                    ...(bundleEpisode.servers.jap || []),
                ];
                const found = allBundleServers.find(s => {
                    const name = s.server_name || s.server_alias || s.name;
                    const alias = s.server_alias || name;
                    return normalizeServerName(name) === routeServerHint || normalizeServerName(alias) === routeServerHint;
                });
                if (found) {
                    const name = found.server_name || found.server_alias || found.name;
                    const streamProvider = found.stream_provider || "";
                    let type = found.type || "miruro";
                    if (streamProvider === "miruro") {
                        type = "miruro";
                    } else if (streamProvider === "desidub") {
                        type = "aniflix";
                    } else if (streamProvider === "animepahe") {
                        type = "animepahe";
                    }
                    return {
                        name,
                        alias: found.server_alias || name,
                        type,
                        stream_provider: streamProvider,
                        theme: "#4CC9F0",
                    };
                }
            }
        }
        return servers.find(s => s.type === 'zoro') || null;
    }, [selectedServer, routeServerHint, servers, bundleEpisode]);

    const serverName = effectiveServer?.name || null;
    const isIgrisActiveServer = Boolean(
        isIgrisServerName(effectiveServer?.alias) ||
        isIgrisServerName(serverName) ||
        isIgrisServerName(routeServerHint)
    );
    const aniflixServerDisplayName = effectiveServer?.alias || serverName || 'Aniflix';
    const sharedBeruServerLabel = isDirectSharedPlayerMode
        ? (directServerLabel || aniflixServerDisplayName)
        : undefined;
    const iframeKey = useMemo(() => `${playerMode}-${serverName}-${aniflixEmbedUrl}`, [playerMode, serverName, aniflixEmbedUrl]);

    const manualHindiNormalized = useMemo(() => normalizeServerName(manualHindiServer), [manualHindiServer]);
    const isManualHindiSelected = useMemo(() => {
        if (!effectiveServer || !serverName || !manualHindiNormalized) return false;
        return normalizeServerName(serverName) === manualHindiNormalized;
    }, [effectiveServer, manualHindiNormalized, serverName]);
    const isAniflixServer = useMemo(() => {
        if (effectiveServer?.type !== 'aniflix' || !serverName) return false;
        if (!prefetchDone) return true;
        if (isIgrisActiveServer || serverAvailability[serverName] === true) return true;
        if (effectiveServer?.language === 'english') return true;
        return isManualHindiSelected;
    }, [effectiveServer, serverName, prefetchDone, serverAvailability, isManualHindiSelected, isIgrisActiveServer]);
    const isAnimePaheServer = effectiveServer?.type === 'animepahe';
    const animePaheServerConfig = useMemo(() => servers.find(s => s.type === 'animepahe') || { name: 'AnimePahe', type: 'animepahe' }, [servers]);
    const zoroServerConfig = useMemo(() => servers.find(s => s.type === 'zoro') || null, [servers]);

    const activeServerTheme = effectiveServer?.theme || '#ef4444';

    useEffect(() => {
        if (isIgrisActiveServer && error) {
            setError(false);
            setErrorMessage(null);
        }
    }, [error, isIgrisActiveServer]);

    const routeTypeParam = normalizeWatchType(routeType || searchParams?.get('type') || subdub || 'sub');
    const wantsHindiRoute = routeTypeParam === 'hindi';
    const isExplicitNonHindiRoute = !wantsHindiRoute && Boolean(routeServerHint);
    const isExplicitAnimePaheRoute = !wantsHindiRoute && (routeServerHint === 'AnimePahe' || routeServerHint === 'Beru');
    const isAnimePaheRoute = isAnimePaheServer || isExplicitAnimePaheRoute;
    const prefersHindiRoute = wantsHindiRoute || (effectiveServer?.type === 'aniflix' && isHindiServerName(serverName));

    const loadingMessage = playerMode === 'aniflix'
        ? (isHindiServerName(serverName) ? `Loading ${serverName}...` : 'Loading English Player...')
        : playerMode === 'direct'
            ? `Loading ${directServerLabel || aniflixServerDisplayName}...`
            : playerMode === 'animepahe'
                ? 'Loading Beru...'
                : cloudioMode ? 'Loading Cloudio HLS...' : 'Initializing Player...';

    const titles = useMemo(() => {
        if (!data) return [];
        return [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);
    }, [data]);



    const overlayLoading =
        loading ||
        !isPlayerReady ||
        (playerMode === 'zoro' && !src) ||
        (playerMode === 'direct' && directSources.length === 0) ||
        (playerMode === 'animepahe' && !animePaheHasDirectSource && !animePaheEmbedUrl);

    // ── animePaheMalId: read only from stable sources, NOT from animePaheIds state ──
    const animePaheMalIdRef = useRef(null);
    const animePaheMalId = useMemo(() => {
        const raw = animePaheIds?.mal_id || animePaheSourceHint?.malId || animePaheSourceHint?.ids?.mal_id ||
            bundleEpisode?.animepahe_mal_id || bundleEpisode?.animepahe_ids?.mal_id;
        const parsed = Number.parseInt(raw, 10);
        const result = Number.isFinite(parsed) ? parsed : null;
        animePaheMalIdRef.current = result;
        return result;
    }, [animePaheIds, animePaheSourceHint, bundleEpisode]);

    const canUseZoroForEpisode = Boolean(zoroServerConfig && resolvedEpId);

    // ─────────────────────────────────────────────────────────────────────────
    // Cleanup helpers
    // ─────────────────────────────────────────────────────────────────────────

    const clearAniflixIframeTimeout = useCallback(() => {
        if (aniflixIframeTimeoutRef.current) { clearTimeout(aniflixIframeTimeoutRef.current); aniflixIframeTimeoutRef.current = null; }
    }, []);

    const handleAniflixIframeFailure = useCallback(() => {
        clearAniflixIframeTimeout();
        if (isIgrisActiveServer) {
            setLoading(false);
            return;
        }
        const allServers = getServers();
        const currentSrv = allServers.find(s => s.name === serverName);
        const next = allServers.find(srv =>
            srv.type === 'aniflix' &&
            srv.name !== serverName &&
            srv.language === currentSrv?.language &&
            serverAvailabilityRef.current[srv.name] === true
        );
        if (next) { setSelectedServer(next, id); setLoading(false); return; }
        if (serverAvailabilityRef.current['AnimePahe'] === true) {
            setSelectedServer(animePaheServerConfig, id); setDubLanguage('english'); setCurrentSubdub('dub'); setLoading(false); return;
        }
        triggerError("Aniflix player failed to load. The stream may be restricted or expired.");
        setLoading(false);
    }, [animePaheServerConfig, clearAniflixIframeTimeout, id, isIgrisActiveServer, serverName, setDubLanguage, setSelectedServer, triggerError]);

    // ── Aniflix iframe watchdog ──
    useEffect(() => {
        clearAniflixIframeTimeout();
        if (playerMode !== 'aniflix' || !aniflixEmbedUrl) return;
        aniflixReadyRef.current = false;
        aniflixIframeTimeoutRef.current = setTimeout(() => {
            if (!aniflixReadyRef.current) handleAniflixIframeFailure();
        }, 15000);
        return () => clearAniflixIframeTimeout();
    }, [aniflixEmbedUrl, clearAniflixIframeTimeout, handleAniflixIframeFailure, playerMode]);

    // ── Buffer overlay timer ──
    useEffect(() => {
        if (error) {
            if (bufferTimerRef.current) { clearTimeout(bufferTimerRef.current); bufferTimerRef.current = null; }
            setShowBuffer(true); return;
        }
        if (overlayLoading) {
            if (!bufferTimerRef.current) {
                bufferTimerRef.current = setTimeout(() => { bufferTimerRef.current = null; setShowBuffer(true); }, 220);
            }
            return;
        }
        if (bufferTimerRef.current) { clearTimeout(bufferTimerRef.current); bufferTimerRef.current = null; }
        if (showBuffer) setShowBuffer(false);
    }, [error, overlayLoading, showBuffer]);
    useEffect(() => () => { if (bufferTimerRef.current) clearTimeout(bufferTimerRef.current); }, []);

    // ── Zoroqualitymenu outside click ──
    useEffect(() => {
        if (!showZoroQualityMenu) return;
        const handler = e => { if (zoroQualityMenuRef.current && !zoroQualityMenuRef.current.contains(e.target)) setShowZoroQualityMenu(false); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showZoroQualityMenu]);

    // ── Reset retry counters on ep/id change ──
    useEffect(() => {
        zoroRetryRef.current = 0;
        zoroRetryInFlightRef.current = false;
        lastZoroKeyRef.current = null;
        lastDirectLoadRef.current = null;
        failedFallbackRef.current.clear();
    }, [id, epNum, resolvedEpId]);

    // ── Global skip times (AniSkip fallback) ──
    const skipTimesFetchedRef = useRef(null);
    useEffect(() => {
        const malId = data?.idMal || animePaheMalIdRef.current;
        const skipKey = `${malId}:${epNum}`;
        if (!malId || !epNum) {
            if (skipTimesFetchedRef.current !== `${epNum}:none`) {
                skipTimesFetchedRef.current = `${epNum}:none`;
                setSkipTimes([]);
            }
            return;
        }
        if (skipTimesFetchedRef.current === skipKey) return;
        skipTimesFetchedRef.current = skipKey;
        let cancelled = false;
        fetch(`/api/aniskip?malId=${malId}&episode=${encodeURIComponent(epNum)}`)
            .then(r => r.ok ? r.json() : null)
            .then(json => {
                if (cancelled) return;
                const nextSkips = Array.isArray(json?.results)
                    ? json.results
                        .filter(e => Number(e?.endTime) > Number(e?.startTime))
                        .map(e => ({ startTime: Number(e.startTime) || 0, endTime: Number(e.endTime) || 0, text: e.text || (e.skipType === 'ed' ? 'Ending' : 'Opening') }))
                    : [];
                setSkipTimes(prev => (prev && prev.length > 0) ? prev : nextSkips);
            })
            .catch(() => { if (!cancelled) setSkipTimes(prev => (prev && prev.length > 0) ? prev : []); });
        return () => { cancelled = true; };
    }, [epNum, data?.idMal]);

    // ── resolvedEpId: derive from episode list ──
    const derivedResolvedEpId = useMemo(() => {
        if (epId) return epId;
        const bundleId = extractZoroEpisodeId(bundleEpisode);
        if (bundleId) return bundleId;
        if (!episodeData || !epNum) return null;
        const target = Number.parseInt(epNum, 10);
        const ep = episodeData.find(e => getEpisodeNumber(e) === target);
        return extractZoroEpisodeId(ep);
    }, [bundleEpisode, epId, episodeData, epNum]);

    useEffect(() => {
        const hasVisibleZoro =
            serverAvailabilityRef.current['Anikai'] === true ||
            serverAvailabilityRef.current['animekai'] === true ||
            serverAvailabilityRef.current['Zoro'] === true;
        if (derivedResolvedEpId) {
            if (derivedResolvedEpId !== resolvedEpId) setResolvedEpId(derivedResolvedEpId);
            return;
        }
        if (!hasVisibleZoro && resolvedEpId !== null) {
            setResolvedEpId(null);
        }
    }, [derivedResolvedEpId, resolvedEpId]);

    // ── Grouped ep (prev/current/next) ──
    useEffect(() => {
        if (!Array.isArray(episodeData) || !epNum) return;
        const currentNum = Number.parseInt(epNum, 10);
        setGroupedEp({
            previousep: normalizeEpisode(episodeData.find(e => getEpisodeNumber(e) === currentNum - 1)),
            currentep: normalizeEpisode(episodeData.find(e => getEpisodeNumber(e) === currentNum)),
            nextep: normalizeEpisode(episodeData.find(e => getEpisodeNumber(e) === currentNum + 1)),
        });
    }, [episodeData, epNum]);

    const thumbnail = useMemo(() => {
        const epImg = normalizeImageSource(groupedEp?.currentep?.img || groupedEp?.currentep?.image || groupedEp?.currentep?.thumbnail);
        const fallback = normalizeImageSource(data?.bannerImage || data?.coverImage || data?.coverImage?.extraLarge);
        return epImg || fallback || '/default-banner.svg';
    }, [groupedEp?.currentep, data?.bannerImage, data?.coverImage]);

    // ── History save helper ──
    const saveIframeHistory = useCallback((srvAlias) => {
        const username = userProfile?.username || session?.user?.name || session?.user?.email || 'Guest';
        if (!id || !epNum) return;
        const historyData = {
            aniId: String(id), aniTitle: data?.title?.[animetitle] || data?.title?.romaji,
            epTitle: `EP ${epNum}`, image: thumbnail || data?.bannerImage || '',
            epId: resolvedEpId, epNum: Number(epNum), timeWatched: 0, duration: 0,
            provider: srvAlias, subtype: currentSubdub || 'sub',
            genres: data?.genres || [], isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
            createdAt: new Date().toISOString(),
        };
        try { updateEp(historyData, username); } catch { }
        try { UpdateVideoProgress(String(id), historyData); } catch { }
    }, [userProfile, session, id, epNum, data, animetitle, resolvedEpId, thumbnail, currentSubdub, UpdateVideoProgress]);

    // ── AnimePahe track sync (called by BeruPlayer on sub/dub toggle) ──
    const syncAnimePaheTrack = useCallback((nextTrack) => {
        const track = nextTrack === 'dub' ? 'dub' : 'sub';
        setCurrentSubdub(track);
        setDubLanguage(track === 'dub' ? 'english' : 'sub');
        setSubtype(track, id);
        useNowPlaying.setState(state => ({
            nowPlaying: {
                ...(state?.nowPlaying || {}),
                provider: 'Beru', subtype: track,
                epNum: epNum || null, epId: resolvedEpId || epId || null,
                downloads: animePaheDownloads, allSources: animePaheSources,
                ids: animePaheIds || animePaheSourceHint?.ids || null, isAnimePahe: true,
            },
        }));
        if (effectiveServer?.type !== 'animepahe') setSelectedServer(animePaheServerConfig, id);
    }, [animePaheDownloads, animePaheIds, animePaheServerConfig, animePaheSourceHint?.ids,
        animePaheSources, epId, epNum, id, resolvedEpId, effectiveServer?.type,
        setDubLanguage, setSelectedServer, setSubtype]);

    // ── Beru episode complete / auto-next ──
    const handleBeruEpisodeComplete = useCallback(() => {
        if (!settings?.autonext) return;
        const next = groupedEp?.nextep?.number;
        if (!next) return;
        const watchType = normalizeWatchType(currentSubdub || 'sub');
        const srv = routeServerHint === 'AnimePahe'
            ? (effectiveServer?.alias || effectiveServer?.name || 'Beru') : null;
        const nextUrl = buildWatchUrl({ animeId: data?.id || id, episodeNumber: next, type: watchType, server: srv });
        setWatchRoute({ animeId: data?.id || id, epNum: String(next), epId: null, type: watchType, server: srv });
        if (typeof window !== 'undefined') window.history.pushState({ watch: true }, '', nextUrl);
    }, [currentSubdub, data?.id, groupedEp?.nextep?.number, id, routeServerHint, effectiveServer?.alias, effectiveServer?.name, setWatchRoute, settings?.autonext]);

    // ── Prefetch seed apply ──
    const applyPrefetchSeed = useCallback((key) => {
        if (!prefetchSeed) return { seededAniflix: false, seededAnimePahe: false, aniflixSeed: null, animePaheSeed: null };
        if (prefetchSeed.key && prefetchSeed.key !== key) return { seededAniflix: false, seededAnimePahe: false, aniflixSeed: null, animePaheSeed: null };
        const aniflixSeed = prefetchSeed.aniflix || null;
        const rawAnimePaheSeed = prefetchSeed.animePahe || null;
        let animePaheSeed = null, seededAniflix = false, seededAnimePahe = false;
        if (aniflixSeed?.results) {
            _serverBuffer[key] = aniflixSeed.results || {};
            _prefetchPromises[key] = Promise.resolve(aniflixSeed);
            if (aniflixSeed.match) { aniflixMatchRef.current = aniflixSeed.match; setAniflixMatch(aniflixSeed.match); }
            seededAniflix = true;
        }
        if (rawAnimePaheSeed) {
            const normalized = normalizeAnimePahePrefetchPayload(rawAnimePaheSeed);
            const entry = buildAnimePaheBufferEntry(normalized);
            _animePaheBuffer[key] = entry;
            animePaheSeed = entry.available ? entry : null;
            _animePahePrefetchPromises[key] = Promise.resolve(animePaheSeed);
            seededAnimePahe = entry.available;
        }
        return { seededAniflix, seededAnimePahe, aniflixSeed, animePaheSeed };
    }, [prefetchSeed]);

    // ─────────────────────────────────────────────────────────────────────────
    // Stale server cleanup effects (must run BEFORE fetchSources)
    // ─────────────────────────────────────────────────────────────────────────

    // Rewrite long instant URLs to clean URLs immediately
    useEffect(() => {
        if (typeof window !== 'undefined' && isInstant && id && epNum) {
            const cleanUrl = `/anime/watch/${id}/${epNum}/${currentSubdub || 'sub'}/${routeServerHint || 'beru'}`;
            if (window.location.pathname.includes('/instant/')) {
                const nextJsState = typeof window.history.state === 'object' && window.history.state !== null ? window.history.state : {};
                window.history.replaceState({ ...nextJsState, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
            }
        }
    }, [isInstant, id, epNum, currentSubdub, routeServerHint]);

    // Clear stale AnimePahe selection when route no longer points to AnimePahe
    useEffect(() => {
        if (!isRouteForCurrentAnime) return;
        if (isExplicitAnimePaheRoute) return;
        if (effectiveServer?.type !== 'animepahe') return;
        lastAnimePaheLoadRef.current = null;
        setSelectedServer(null, id);
        setCurrentSubdub(routeTypeParam === 'sub' ? 'sub' : 'dub');
        setDubLanguage(routeTypeParam === 'dub' ? 'english' : 'sub');
        setPlayerMode('zoro');
        setAnimePaheEmbedUrl(null); setAnimePaheSources([]); setAnimePaheQuality(null);
        setAnimePaheDownloads([]); setAnimePaheIds(null);
    }, [isExplicitAnimePaheRoute, isRouteForCurrentAnime, routeTypeParam, effectiveServer?.type, id, setDubLanguage, setSelectedServer]);

    // Honour explicit AnimePahe routes immediately
    useEffect(() => {
        if (!isRouteForCurrentAnime || !isExplicitAnimePaheRoute || effectiveServer?.type === 'animepahe' || !animePaheServerConfig) return;
        setSelectedServer(animePaheServerConfig, id);
        setDubLanguage(routeTypeParam === 'dub' ? 'english' : 'sub');
        setCurrentSubdub(routeTypeParam === 'dub' ? 'dub' : 'sub');
        setPlayerMode('animepahe');
    }, [animePaheServerConfig, isExplicitAnimePaheRoute, isRouteForCurrentAnime, routeTypeParam, effectiveServer?.type, id, setDubLanguage, setSelectedServer]);

    // Explicit English routes such as /eng/bellion or /eng/iron must win over any stale Hindi selection.
    useEffect(() => {
        if (!isRouteForCurrentAnime || !isExplicitNonHindiRoute) return;

        // Honour English aniflix servers (like Anikoto/Iron)
        const explicitSrv = getServers().find(s => s.name === routeServerHint || s.alias === routeServerHint);
        if (explicitSrv?.type === 'aniflix' && explicitSrv?.language === 'english') {
            if (effectiveServer?.name !== explicitSrv.name) {
                setSelectedServer(explicitSrv, id);
                setAniflixServerName(explicitSrv.name);
                setPlayerMode('aniflix');
            }
            return;
        }

        // Honour Miruro servers
        if (bundleEpisode?.servers) {
            const allBundleServers = [
                ...(bundleEpisode.servers.hindi || []),
                ...(bundleEpisode.servers.eng || []),
                ...(bundleEpisode.servers.jap || []),
            ];
            const found = allBundleServers.find(s => {
                const name = s.server_name || s.server_alias || s.name;
                const alias = s.server_alias || name;
                return normalizeServerName(name) === routeServerHint || normalizeServerName(alias) === routeServerHint;
            });
            if (found) {
                const name = found.server_name || found.server_alias || found.name;
                const streamProvider = found.stream_provider || "";
                let type = found.type || "miruro";
                if (streamProvider === "miruro") {
                    type = "miruro";
                } else if (streamProvider === "desidub") {
                    type = "aniflix";
                } else if (streamProvider === "animepahe") {
                    type = "animepahe";
                }
                const miruroSrvObj = {
                    name,
                    alias: found.server_alias || name,
                    type,
                    stream_provider: streamProvider,
                    theme: "#4CC9F0",
                };
                if (effectiveServer?.name !== miruroSrvObj.name) {
                    setSelectedServer(miruroSrvObj, id);
                    setPlayerMode('animepahe');
                }
                return;
            }
        }

        if (effectiveServer?.type !== 'aniflix' && !manualHindiServer) return;
        setSelectedServer(null, id);
        clearManualHindiServer();
        setDubLanguage(routeTypeParam === 'dub' ? 'english' : 'sub');
        setCurrentSubdub(routeTypeParam === 'dub' ? 'dub' : 'sub');
        setPlayerMode(isExplicitAnimePaheRoute ? 'animepahe' : 'zoro');
        setAniflixEmbedUrl(null);
        setAniflixServerName(null);
    }, [
        clearManualHindiServer,
        id,
        isExplicitAnimePaheRoute,
        isExplicitNonHindiRoute,
        isRouteForCurrentAnime,
        manualHindiServer,
        routeTypeParam,
        effectiveServer?.type,
        effectiveServer?.name,
        setDubLanguage,
        setSelectedServer,
        routeServerHint,
        bundleEpisode,
        setPlayerMode,
    ]);

    // ── MegaPlay Iframe Event Listener (optimized watch time & security) ──
    const megaPlayTimeRef = useRef(0);
    const megaPlayDurationRef = useRef(0);
    const megaPlayStartTimeRef = useRef(Date.now());

    useEffect(() => {
        if (typeof window === "undefined") return;

        const handleMegaPlayMessage = (event) => {
            const trustedOrigins = ["https://megaplay.buzz", "https://megacloud.tv"];
            if (!trustedOrigins.includes(event.origin)) return;

            let eventData = event.data;
            if (typeof eventData === "string") {
                try { eventData = JSON.parse(eventData); } catch (e) { return; }
            }

            // Always log for debugging if channel is megacloud or type is watching-log/complete
            if (eventData.channel === "megacloud") console.log('[MegaPlay] Channel Message:', eventData);
            if (eventData.type === "watching-log") console.log('[MegaPlay] Watch Log:', eventData);
            if (eventData.type === "complete" || eventData.event === "complete") console.log('[MegaPlay] Episode Complete:', eventData);

            // Update local refs for watch time (no re-renders)
            if (eventData.event === "time" || eventData.type === "time" || eventData.type === "watching-log") {
                megaPlayTimeRef.current = eventData.time || eventData.currentTime || megaPlayTimeRef.current;
                megaPlayDurationRef.current = eventData.duration || megaPlayDurationRef.current;
            }

            // Handle auto-next episode
            const isComplete = eventData.event === "complete" || eventData.type === "complete";
            if (isComplete && settings?.autonext) {
                const next = groupedEp?.nextep?.number;
                if (next) {
                    const watchType = normalizeWatchType(currentSubdub || 'sub');
                    const srv = aniflixServerName || provider || null;
                    const nextUrl = buildWatchUrl({ animeId: id, episodeNumber: next, type: watchType, server: srv });
                    setWatchRoute({ animeId: id, epNum: String(next), epId: null, type: watchType, server: srv });
                    if (typeof window !== 'undefined') window.history.pushState({ watch: true }, '', nextUrl);
                }
            }

            // Handle playback failure
            if (eventData.event === "error" || eventData.type === "error") handleAniflixIframeFailure();
        };

        const triggerFinalSave = () => {
            const currentTime = megaPlayTimeRef.current;
            const duration = megaPlayDurationRef.current;
            const sessionDuration = Math.floor((Date.now() - megaPlayStartTimeRef.current) / 1000);

            if (currentTime > 0 && id && epNum) {
                const username = userProfile?.username || session?.user?.name || session?.user?.email || 'Guest';
                const historyData = {
                    aniId: String(id),
                    aniTitle: data?.title?.[animetitle] || data?.title?.romaji,
                    epTitle: `EP ${epNum}`,
                    image: thumbnail || data?.bannerImage || '',
                    epId: resolvedEpId,
                    epNum: Number(epNum),
                    timeWatched: currentTime,
                    duration: duration,
                    provider: aniflixServerName || provider || 'MegaPlay',
                    subtype: currentSubdub || 'sub',
                    genres: data?.genres || [],
                    isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
                    createdAt: new Date().toISOString(),
                };

                UpdateVideoProgress(String(id), historyData);
                try { updateEp(historyData, username); } catch { }

                // Firebase sync on leave (only if session was meaningful)
                if (user?.uid && sessionDuration > 5) {
                    import('@/lib/firestoreService').then(({ firestoreService }) => {
                        firestoreService.updateWatchStats(
                            user.uid,
                            sessionDuration,
                            false,
                            id,
                            {
                                title: data?.title?.[animetitle] || data?.title?.romaji,
                                image: thumbnail || data?.bannerImage || '',
                                epNum: Number(epNum)
                            }
                        );
                    }).catch(err => console.error('[MegaPlay] Firebase save failed:', err));
                }
            }
        };

        window.addEventListener("message", handleMegaPlayMessage);
        window.addEventListener("beforeunload", triggerFinalSave);

        return () => {
            window.removeEventListener("message", handleMegaPlayMessage);
            window.removeEventListener("beforeunload", triggerFinalSave);
            triggerFinalSave();
        };
    }, [
        id, epNum, userProfile, session, data, animetitle, thumbnail, resolvedEpId,
        aniflixServerName, provider, currentSubdub, UpdateVideoProgress,
        settings?.autonext, groupedEp?.nextep?.number, handleAniflixIframeFailure,
        setWatchRoute, user?.uid
    ]);

    useEffect(() => {
        if (!isRouteForCurrentAnime) return;
        const nextTrack = normalizeWatchType(routeTypeParam || 'sub');
        setCurrentSubdub((current) => (current === nextTrack ? current : nextTrack));
        if (nextTrack === 'hindi') {
            setDubLanguage('hindi');
        } else {
            setDubLanguage(nextTrack === 'dub' ? 'english' : 'sub');
        }
    }, [routeTypeParam, isRouteForCurrentAnime, id, setDubLanguage]);

    // ─────────────────────────────────────────────────────────────────────────
    // Bundle-based availability seeding (fast path — no network fetch)
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        if (!bundleEpisode || !id || !epNum) return;
        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current !== key) {
            const prev = prefetchKeyRef.current;
            if (prev && prev !== key) {
                delete _prefetchPromises[prev]; delete _serverBuffer[prev];
                delete _animePahePrefetchPromises[prev]; delete _animePaheBuffer[prev];
            }
            prefetchKeyRef.current = key;
        }
        const availability = buildServerAvailability(bundleEpisode);
        const buffer = {};
        const allBundleServers = [
            ...(bundleEpisode?.servers?.hindi || []),
            ...(bundleEpisode?.servers?.eng || []),
            ...(bundleEpisode?.servers?.jap || []),
        ];
        for (const entry of allBundleServers) {
            const canonical = normalizeServerName(entry?.server_name || entry?.server_alias || entry?.name);
            if (canonical && entry?.link) {
                if (!buffer[canonical]) buffer[canonical] = { available: true, serverName: canonical };
                if (bundleEpisode?.servers?.hindi?.includes(entry)) buffer[canonical].hindi = entry.link;
                if (bundleEpisode?.servers?.eng?.includes(entry)) buffer[canonical].dub = entry.link;
                if (bundleEpisode?.servers?.jap?.includes(entry)) buffer[canonical].sub = entry.link;
                buffer[canonical].embedUrl = entry.link; // Snapshot fallback
            }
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
        if (bundleEpisode) return;
        if (!id || !epNum || !data || titles.length === 0) return;
        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current === key) return;
        const prev = prefetchKeyRef.current;
        if (prev && prev !== key) {
            delete _prefetchPromises[prev]; delete _serverBuffer[prev];
            delete _animePahePrefetchPromises[prev]; delete _animePaheBuffer[prev];
        }
        prefetchKeyRef.current = key;
        autoSwitchedRef.current = null;
        lastAnimePaheLoadRef.current = null;
        lastFetchKeyRef.current = null;

        // Reset player state
        setError(false); setLoading(true); setIsPlayerReady(false);
        setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
        setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
        setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);
        const willBeAnimePahe = isInstant || isAnimePaheRoute;
        setPlayerMode(willBeAnimePahe ? 'animepahe' : 'zoro'); setPrefetchDone(false);
        const freshAvail = {};
        serverAvailabilityRef.current = freshAvail;
        setServerAvailability(freshAvail);
        resetGlobalAvailability();

        const seedResult = applyPrefetchSeed(key);
        let p1;
        if (isInstant && animepaheanimesession && animepaheepisodesession) {
            const instantLink = `pahe://episode?session=${animepaheanimesession}&ep=${animepaheepisodesession}&episode=${epNum}`;
            p1 = fetchAnimePaheFromSourceApi(parseInt(epNum), id, id, [instantLink]);
            _animePahePrefetchPromises[key] = p1;
        } else {
            p1 = Promise.resolve(seedResult.animePaheSeed || null);
        }
        const p2 = (isInstant || seedResult.seededAniflix) ? Promise.resolve(seedResult.aniflixSeed || null) : prefetchAllServers(titles, parseInt(epNum), id);

        // Fetching AnimePahe, Aniflix, and resolving Bellion sources concurrently
        Promise.all([p1, p2]).then(([animePaheJson, aniflixJson]) => {
            if (prefetchKeyRef.current !== key) return;
            if (aniflixJson?.match) { aniflixMatchRef.current = aniflixJson.match; setAniflixMatch(aniflixJson.match); }
            const availability = {};
            for (const [sName, entry] of Object.entries(aniflixJson?.results || {})) {
                availability[sName] = entry.available === true;
            }
            availability.Filemoon = true;
            if (animePaheJson?.available) availability['AnimePahe'] = true;
            serverAvailabilityRef.current = availability;
            setServerAvailability(availability);
            setGlobalAvailability(availability);
            setPrefetchDone(true);

            // Auto-switch for Hindi-preferred users
            const snap = useServerConfig.getState();
            const curServer = snap?.selectedServer || null;
            const curHindi = curServer?.type === 'aniflix' ? normalizeServerName(curServer?.name) : null;
            const shouldPreferHindi =
                isAniflixOnlyId ||
                routeTypeParam === 'hindi' ||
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
                    setAniflixEmbedUrl(embedUrl); setAniflixServerName(autoServer.name);
                    setPlayerMode('aniflix'); setCurrentSubdub('hindi');
                    setIsPlayerReady(true); setLoading(false);
                    const alias = autoServer.alias || autoServer.name;
                    useNowPlaying.setState({ nowPlaying: { epId: resolvedEpId || null, provider: alias, epNum: epNum || null, subtype: 'hindi', src: null, isAniflix: true } });
                    saveIframeHistory(alias);
                }
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, epNum, data, titles, bundleEpisode, isInstant, animepaheanimesession, animepaheepisodesession]);

    // Stale aniflix normalization
    useEffect(() => {
        if (!prefetchDone || isAniflixOnlyId || effectiveServer?.type !== 'aniflix') return;
        if (effectiveServer && !isHindiServerName(effectiveServer.name)) return;
        if (routeTypeParam === 'hindi' || manualHindiServer || isManualHindiSelected) return;
        if (serverName && serverAvailability[serverName] === true) return;
        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
        setPlayerMode('zoro'); setAniflixEmbedUrl(null); setAniflixServerName(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [prefetchDone, id, epNum]);

    // ─────────────────────────────────────────────────────────────────────────
    // MAIN SOURCE RESOLUTION
    // This effect resolves the actual stream source. It uses refs for values
    // that change as a RESULT of running (serverAvailability, dubLanguage) so
    // that writing those values doesn't re-trigger the effect.
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        useDataInfo.setState({ dataInfo: data });

        const fetchSources = async () => {
            if (directStreamData) {
                console.log("[PlayerComponent] Short-circuiting fetchSources with directStreamData");
                setPlayerMode('zoro');
                setZoroVideoUrl('');
                setM3u8Url(null);
                setZoroSubtitles([]);
                setBeruData(directStreamData);
                setLoading(false);
                setIsBuffering(false);
                useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: resolvedEpId, provider: directStreamData.provider, epNum: epNum, subtype: currentSubdub } });
                return;
            }

            // ── Stable fetch key — excludes anything SET inside this fn ──
            const fetchKey = [
                id, epNum, routeTypeParam,
                resolvedEpId || 'none',
                prefetchDone ? 'ready' : 'pending',
                routeServerHint || 'none',
                bundleEpisode ? 'bundle' : 'prefetch',
                effectiveServer?.type || 'none',
                effectiveServer?.name || 'none',
            ].join('::');

            if (lastFetchKeyRef.current === fetchKey) return;
            lastFetchKeyRef.current = fetchKey;

            // ── AniflixOnly shortcut ──
            if (isAniflixOnlyId) {
                if (!prefetchDone) { setLoading(true); return; }
                if (!aniflixEmbedUrl) { triggerError("Aniflix embed unavailable."); setLoading(false); }
                return;
            }

            const typeParam = routeTypeParam;
            const availabilityReady = prefetchDone || Boolean(bundleEpisode);
            const avail = serverAvailabilityRef.current;
            const hindiCandidates = availabilityReady ? getServers().filter(s => s.type === 'aniflix' && (isIgrisServerName(s.name) || isIgrisServerName(s.alias) || avail[s.name] === true)) : [];
            const hasHindiAvailable = hindiCandidates.length > 0;
            const hasAnimePaheAvailable = availabilityReady && avail['AnimePahe'] === true;

            // ── No Zoro + no explicit server: try to auto-pick ──
            const isMiruroServer = effectiveServer?.stream_provider === 'miruro' || effectiveServer?.type === 'miruro';
            if (!isAniflixServer && !isAnimePaheRoute && !isMiruroServer && !canUseZoroForEpisode && availabilityReady) {
                if (!resolvedEpId) { setLoading(true); return; }
                const manualHint = normalizeServerName(manualHindiServer);
                const preferredHindi =
                    (isIgrisServerName(manualHint) && manualHint) ||
                    (manualHint && avail[manualHint] === true && manualHint) ||
                    (isIgrisServerName(routeServerHint) && routeServerHint) ||
                    (routeServerHint && avail[routeServerHint] === true && routeServerHint) ||
                    hindiCandidates[0]?.name || null;
                if (prefersHindiRoute && hasHindiAvailable && preferredHindi) {
                    const hindiServer = getServers().find(s => s.type === 'aniflix' && s.name === preferredHindi);
                    if (hindiServer && effectiveServer?.name !== hindiServer.name) {
                        setSelectedServer(hindiServer, id); setManualHindiServer(preferredHindi);
                        setDubLanguage('hindi'); setCurrentSubdub('hindi');
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: 'hindi', server: hindiServer.alias || hindiServer.name });
                        return;
                    }
                }
                if (hasAnimePaheAvailable && !failedFallbackRef.current?.has('AnimePahe')) {
                    const beruServer = getServers().find(s => s.type === 'animepahe');
                    if (beruServer && effectiveServer?.name !== beruServer.name) {
                        setSelectedServer(beruServer, id);
                        setDubLanguage(typeParam === 'dub' ? 'english' : 'sub');
                        setCurrentSubdub(typeParam === 'dub' ? 'dub' : 'sub');
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: typeParam === 'dub' ? 'dub' : 'sub', server: beruServer.alias || beruServer.name });
                        return;
                    }
                }
            }

            if (!id) { setLoading(true); return; }

            // ── Miruro path ──
            if (isMiruroServer) {
                setError(false); setLoading(true); setIsPlayerReady(false);
                setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
                setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
                setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);

                const activeSrvName = effectiveServer.name;
                const activeSrvAlias = effectiveServer.alias || activeSrvName;
                const track = currentSubdub || 'sub';
                const bucket = track === 'hindi' ? 'hindi' : (track === 'dub' ? 'eng' : 'jap');
                
                const episodeServers = bundleEpisode?.servers?.[bucket] || [];
                let finalEpServer = episodeServers.find(s => s.server_name === activeSrvName || s.server_alias === activeSrvName);
                
                if (!finalEpServer) {
                    const allEpServers = [
                        ...(bundleEpisode?.servers?.hindi || []),
                        ...(bundleEpisode?.servers?.eng || []),
                        ...(bundleEpisode?.servers?.jap || []),
                    ];
                    finalEpServer = allEpServers.find(s => s.server_name === activeSrvName || s.server_alias === activeSrvName);
                }

                const fetchLink = finalEpServer?.raw_link || finalEpServer?.link;
                if (!fetchLink) {
                    triggerError(`Miruro server ${activeSrvAlias} configuration is missing.`);
                    setLoading(false);
                    return;
                }

                try {
                    const response = await fetch(fetchLink);
                    if (!response.ok) {
                        throw new Error(`Failed to fetch sources: ${response.status}`);
                    }
                    const payload = await response.json();
                    
                    const engSourcesList = payload?.sources?.eng || [];
                    const japSourcesList = payload?.sources?.jap || [];
                    const list = engSourcesList.length > 0 ? engSourcesList : japSourcesList;
                    const resolvedIsDub = engSourcesList.length > 0;
                    const resolvedTrack = resolvedIsDub ? 'dub' : 'sub';

                    if (list.length === 0) {
                        throw new Error("No playable sources returned by Miruro API.");
                    }

                    const directSubtitles = [];
                    const directThumbnails = [];
                    
                    const qualitySources = list.map(source => {
                        const playUrl = source.streamUrl || source.url || source.src;
                        if (!playUrl) return null;
                        const isM3U8 = source.isM3U8 || /\.m3u8($|\?)/i.test(playUrl);
                        return {
                            streamUrl: playUrl,
                            download: source.download || playUrl,
                            link: source.download || playUrl,
                            resolution: source.resolution || source.quality || 'auto',
                            quality: source.resolution || source.quality || 'auto',
                            type: isM3U8 ? 'hls' : 'mp4',
                            isM3U8,
                            isDub: resolvedIsDub,
                        };
                    }).filter(Boolean);

                    if (qualitySources.length === 0) {
                        const embedSource = list.find(source => source.embed || source.iframe);
                        if (embedSource) {
                            const embedUrl = embedSource.embed || embedSource.iframe;
                            setPlayerMode('animepahe');
                            setAnimePaheEmbedUrl(embedUrl);
                            setCurrentSubdub(resolvedTrack);
                            setDubLanguage(resolvedIsDub ? 'english' : 'sub');
                            setIsPlayerReady(true);
                            useNowPlaying.setState({
                                nowPlaying: {
                                    epId: epId || null,
                                    provider: activeSrvAlias,
                                    epNum: epNum || null,
                                    subtype: resolvedTrack,
                                    src: embedUrl,
                                    isAniflix: false,
                                },
                            });
                            saveIframeHistory(activeSrvAlias);
                            setLoading(false);
                            return;
                        }
                        throw new Error("No direct play URL or embed found for Miruro server.");
                    }

                    const directDownload = qualitySources[0].download;

                    const didActivate = activateDirectPlayback({
                        sources: qualitySources,
                        downloads: qualitySources,
                        subtitles: directSubtitles,
                        thumbnails: directThumbnails,
                        skiptimes: [],
                        streamUrl: qualitySources[0].streamUrl,
                    }, activeSrvAlias, resolvedTrack);

                    if (didActivate) {
                        useNowPlaying.setState({
                            nowPlaying: {
                                epId: epId || null,
                                provider: activeSrvAlias,
                                epNum: epNum || null,
                                subtype: resolvedTrack,
                                src: qualitySources[0].streamUrl,
                                isAniflix: false,
                                download: directDownload,
                                skiptimes: [],
                            },
                        });
                        saveIframeHistory(activeSrvAlias);
                        setLoading(false);
                        return;
                    } else {
                        throw new Error("Failed to activate direct playback.");
                    }
                } catch (err) {
                    console.error("[Miruro Direct Load Error]", err);
                    triggerError(`Stream unavailable on ${activeSrvAlias}.`);
                    setLoading(false);
                    return;
                }
            }

            // ── AnimePahe path ──
            const animePaheLoadKey = `${id}:${epNum}:${typeParam}:${routeServerHint || 'none'}`;

            if (isAnimePaheRoute) {
                if (lastAnimePaheLoadRef.current === animePaheLoadKey) {
                    setLoading(prev => (prev ? false : prev));
                    return;
                }
                lastAnimePaheLoadRef.current = animePaheLoadKey;

                if (!canUseZoroForEpisode && !hasAnimePaheAvailable && availabilityReady) {
                    triggerError("AnimePahe source unavailable."); setLoading(false); return;
                }

                setError(false); setLoading(true); setIsPlayerReady(false);
                setSrc(null); setAniflixEmbedUrl(null);
                setAnimePaheEmbedUrl(null); setAnimePaheSources([]); setAnimePaheQuality(null);
                setShowQualityMenu(false); setAnimePaheDownloads([]); setAnimePaheIds(null);
                setCloudioMode(false); setPlayerMode('animepahe');

                const wantsDub = typeParam === 'dub';

                const loadAnimePahe = (buf) => {
                    const sources = buf.allSources || [];
                    const subSrcs = sortAnimePahePlayableSources(sources.filter(s => !s.isDub && (s.streamUrl || s.embed)));
                    const dubSrcs = sortAnimePahePlayableSources(sources.filter(s => s.isDub && (s.streamUrl || s.embed)));
                    const sorted = [...(wantsDub ? dubSrcs : subSrcs), ...(wantsDub ? subSrcs : dubSrcs)];
                    const best = sorted[0] || null;
                    // kwik.cx blocks iframe embedding (X-Frame-Options) so its URLs
                    // must NEVER be used as animePaheEmbedUrl.  Only truly embeddable
                    // player pages (e.g. owocdn/uwucdn video pages) are safe to iframe.
                    const isEmbeddable = (url) => {
                        if (!url) return false;
                        if (/kwik\.[^/]+/i.test(url)) return false;      // kwik.cx, kwik.si etc.
                        if (/pahe\.win/i.test(url)) return false;        // pahe shortener
                        // Protected frame URLs (/api/player/frame) redirect to the wrapped
                        // target (often kwik.cx) which blocks iframe embedding.
                        if (/\/api\/player\/frame\b/i.test(url)) return false;
                        return true;
                    };
                    const rawEmbed = best?.embed || buf.embed || null;
                    const embedUrl = isEmbeddable(rawEmbed) ? rawEmbed : null;
                    const playUrl = best?.streamUrl || best?.download || null;
                    const resolvedTrack = best?.isDub ? 'dub' : 'sub';

                    if (!playUrl && !embedUrl) {
                        lastAnimePaheLoadRef.current = null;
                        const zoroVisible = avail['Anikai'] === true || avail['animekai'] === true || avail['Zoro'] === true;
                        if (zoroVisible && zoroServerConfig) {
                            setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: 'sub', server: zoroServerConfig.alias || zoroServerConfig.name || null });
                            setSelectedServer(zoroServerConfig, id); setDubLanguage('sub'); setCurrentSubdub('sub'); setPlayerMode('zoro');
                            return;
                        }
                        triggerError("No playable AnimePahe source found."); setLoading(false); return;
                    }

                    const resolvedIds = mergeAnimePaheIds(buf.ids, animePaheSourceHint?.ids);
                    setAnimePaheSources(sorted); setAnimePaheQuality(best);
                    setAnimePaheEmbedUrl(embedUrl); setAnimePaheDownloads(buf.downloads || []);
                    setAnimePaheIds(resolvedIds);
                    setCurrentSubdub(prev => prev !== resolvedTrack ? resolvedTrack : prev);
                    setDubLanguage(resolvedTrack === 'dub' ? 'english' : 'sub');
                    setSubtype(resolvedTrack, id);
                    if (effectiveServer?.type !== 'animepahe') setSelectedServer(animePaheServerConfig, id);
                    setWatchRoute({
                        animeId: id, epNum: String(epNum || 1), epId: null,
                        type: resolvedTrack, server: animePaheServerConfig?.alias || animePaheServerConfig?.name || 'Beru',
                    });
                    useNowPlaying.setState({
                        nowPlaying: {
                            download: buf.downloadUrl || null, downloads: buf.downloads || [],
                            allSources: sources, skiptimes: [], epId: epId || null,
                            provider: 'Beru', epNum: epNum || null, subtype: resolvedTrack,
                            src: playUrl || embedUrl, isAniflix: false, isAnimePahe: true, ids: resolvedIds,
                        },
                    });
                    saveIframeHistory('Beru');
                    setLoading(false);
                };

                const buffered = getBufferedAnimePahe(id, epNum);
                if (buffered?.available) { loadAnimePahe(buffered); return; }

                const key = getPrefetchKey(id, epNum);
                if (!_animePahePrefetchPromises[key]) {
                    prefetchAnimePaheOnDemand(titles, parseInt(epNum), id, id, animePaheSourceHint);
                }
                await (_animePahePrefetchPromises[key] || Promise.resolve(null));

                const nowBuffered = getBufferedAnimePahe(id, epNum);
                if (nowBuffered?.available) { loadAnimePahe(nowBuffered); return; }

                lastAnimePaheLoadRef.current = null;
                const avail = serverAvailabilityRef.current;
                const zoroVisible = avail['Anikai'] === true || avail['animekai'] === true || avail['Zoro'] === true;
                if (zoroVisible && zoroServerConfig) {
                    setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: 'sub', server: zoroServerConfig.alias || zoroServerConfig.name || null });
                    setSelectedServer(zoroServerConfig, id); setDubLanguage('sub'); setCurrentSubdub('sub'); setPlayerMode('zoro');
                    return;
                }
                triggerError("AnimePahe source unavailable."); setLoading(false); return;
            }

            // ── Aniflix path ──
            if (isAniflixServer) {
                const autoKey = `${id}:${epNum}:${serverName}:${currentSubdub}`;
                if (autoSwitchedRef.current === autoKey) return;

                setError(false); setLoading(true); setIsPlayerReady(false);
                setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
                setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
                setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);
                setPlayerMode('aniflix');

                const allServers = getServers();
                const activeSrv = allServers.find(s => s.name === serverName);
                const srvAlias = activeSrv?.alias || serverName || 'Bellion';
                const track = currentSubdub || 'sub';
                const directLoadKey = `${id}:${epNum}:${serverName}:${track}`;
                const prefersExtractorPlayback = ['Anikoto', 'Vmoly', 'Filemoon', 'Igris', 'Byse'].includes(serverName);
                const normalizedCurrentServer = normalizeServerName(serverName);
                const isExplicitCurrentServerRoute = routeServerHint === normalizedCurrentServer;

                if (
                    playerMode === 'direct' &&
                    prefersExtractorPlayback &&
                    directSources.length > 0 &&
                    lastDirectLoadRef.current === directLoadKey
                ) {
                    setLoading(false);
                    return;
                }

                const buffered = getBufferedEmbed(id, epNum, serverName, track);
                if (buffered) {
                    if (prefersExtractorPlayback) {
                        try {
                            const directPayload = await loadExtractorBackedDirectSource({
                                embedUrl: buffered,
                                serverName,
                                subtype: track,
                            });
                            if (directPayload && activateDirectPlayback(directPayload, srvAlias, track)) {
                                useNowPlaying.setState({
                                    nowPlaying: {
                                        epId: epId || null,
                                        provider: srvAlias,
                                        epNum: epNum || null,
                                        subtype: track,
                                        src: directPayload.streamUrl,
                                        isAniflix: false,
                                        download: directPayload.downloads?.[0]?.download || null,
                                        skiptimes: directPayload.skiptimes || [],
                                    },
                                });
                                lastDirectLoadRef.current = directLoadKey;
                                saveIframeHistory(srvAlias); setLoading(false); return;
                            }
                        } catch (error) {
                            console.error(`[PlayerComponent] Extractor prefetch failed for ${serverName}:`, error);
                        }
                    }
                    setAniflixEmbedUrl(buffered); setAniflixServerName(serverName);
                    setIsPlayerReady(true);
                    useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: track, src: null, isAniflix: true } });
                    saveIframeHistory(srvAlias); setLoading(false); return;
                }

                try {
                    const key = getPrefetchKey(id, epNum);
                    const json = await (_prefetchPromises[key] || Promise.resolve(null));
                    if (json?.match) { aniflixMatchRef.current = json.match; setAniflixMatch(json.match); }
                    const nowBuffered = getBufferedEmbed(id, epNum, serverName, track);
                    if (nowBuffered) {
                        if (prefersExtractorPlayback) {
                            try {
                                const directPayload = await loadExtractorBackedDirectSource({
                                    embedUrl: nowBuffered,
                                    serverName,
                                    subtype: track,
                                });
                                if (directPayload && activateDirectPlayback(directPayload, srvAlias, track)) {
                                    useNowPlaying.setState({
                                        nowPlaying: {
                                            epId: epId || null,
                                            provider: srvAlias,
                                            epNum: epNum || null,
                                            subtype: track,
                                            src: directPayload.streamUrl,
                                            isAniflix: false,
                                            download: directPayload.downloads?.[0]?.download || null,
                                            skiptimes: directPayload.skiptimes || [],
                                        },
                                    });
                                    lastDirectLoadRef.current = directLoadKey;
                                    saveIframeHistory(srvAlias); setLoading(false); return;
                                }
                            } catch (error) {
                                console.error(`[PlayerComponent] Buffered extractor fallback failed for ${serverName}:`, error);
                            }
                        }
                        setAniflixEmbedUrl(nowBuffered); setAniflixServerName(serverName);
                        setIsPlayerReady(true);
                        useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: track, src: null, isAniflix: true } });
                        saveIframeHistory(srvAlias); setLoading(false); return;
                    }
                    // ✅ FIX: Don't auto-fallback if the user explicitly clicked/routed to this server
                    if (prefersHindiRoute && !isIgrisActiveServer && !isManualHindiSelected && routeServerHint !== normalizedCurrentServer) {
                        const fallback = allServers.find(s => s.type === 'aniflix' && s.name !== serverName && avail[s.name] === true);
                        if (fallback) { setSelectedServer(fallback, id); setLoading(false); return; }
                        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null); setAniflixServerName(null);
                    }
                } catch (e) { console.error('[PlayerComponent] Prefetch await error:', e); }

                // Extract provider-specific hints from bundle metadata if available
                const bundleHindiServers = bundleEpisode?.servers?.hindi || [];
                const activeBundleServer = bundleHindiServers.find(s =>
                    s.server_name?.toLowerCase() === serverName?.toLowerCase() ||
                    normalizeServerName(s.server_name) === normalizeServerName(serverName)
                );
                const preferredDesiDubDid = activeBundleServer?.did || null;

                const resolutionKey = `${id}-${epNum}-${serverName}-${preferredDesiDubDid || 'no-did'}`;
                if (lastResolvedRef.current === resolutionKey) { setLoading(false); return; }
                lastResolvedRef.current = resolutionKey;

                console.log(`[Player] Resolving ${serverName} (did: ${preferredDesiDubDid}) for ep ${epNum}`);

                try {
                    // Optimized path for DesiDub shadow servers via dedicated API
                    if (preferredDesiDubDid) {
                        const desiRes = await fetch(`/api/desidub/source?did=${encodeURIComponent(preferredDesiDubDid)}&server=${encodeURIComponent(serverName)}`);
                        const desiJson = await desiRes.json();

                        if (desiJson?.success && desiJson.url) {
                            const directReadyServer = ['Anikoto', 'Vmoly', 'Filemoon', 'Igris', 'Byse'].includes(serverName);
                            if (desiJson.isM3U8 || directReadyServer) {
                                let directPayload = null;

                                if (desiJson.isM3U8) {
                                    directPayload = buildDirectPlaybackPayload({
                                        payload: {
                                            streamUrl: desiJson.url,
                                            proxiedStreamUrl: desiJson.url,
                                            isM3U8: true,
                                            subtitles: [],
                                            skipTimes: null,
                                        },
                                        serverLabel: srvAlias,
                                        track,
                                        fallbackDownload: desiJson.url,
                                    });
                                } else {
                                    directPayload = await loadExtractorBackedDirectSource({
                                        embedUrl: desiJson.url,
                                        serverName,
                                        subtype: track,
                                        fallbackDownload: desiJson.url,
                                    });
                                }

                                if (directPayload && activateDirectPlayback(directPayload, srvAlias, track)) {
                                    useNowPlaying.setState({
                                        nowPlaying: {
                                            epId: epId || null,
                                            provider: srvAlias,
                                            epNum: epNum || null,
                                            subtype: track,
                                            src: directPayload.streamUrl,
                                            isAniflix: false,
                                            download: directPayload.downloads?.[0]?.download || desiJson.url,
                                            skiptimes: directPayload.skiptimes || [],
                                            desidubServers: desiJson.allServers,
                                        }
                                    });
                                    lastDirectLoadRef.current = directLoadKey;
                                    saveIframeHistory(srvAlias);
                                    setLoading(false);
                                    return;
                                }
                            }

                            setPlayerMode('aniflix');
                            setAniflixEmbedUrl(desiJson.url);
                            setAniflixServerName(serverName);
                            setCurrentSubdub('hindi');
                            setIsPlayerReady(true);
                            useNowPlaying.setState({
                                nowPlaying: {
                                    epId: epId || null,
                                    provider: srvAlias,
                                    epNum: epNum || null,
                                    subtype: 'hindi',
                                    src: null,
                                    isAniflix: true,
                                    desidubServers: desiJson.allServers
                                }
                            });
                            saveIframeHistory(srvAlias);
                            setLoading(false);
                            return;
                        }
                    }

                    // Fallback to global resolver for other cases
                    const result = await resolveSource({
                        zoroEpisodeId: resolvedEpId || null,
                        aniflixMatch: aniflixMatchRef.current,
                        episodeNumber: parseInt(epNum),
                        language: 'hindi',
                        server: serverName,
                        quality: 'hd-2',
                        preferredDesiDubDid: preferredDesiDubDid,
                    });
                    if (result?.type === 'cloudio-hls' && result.src) {
                        setPlayerMode('zoro'); setSrc(result.src); setSubtitles([]); setThumbnails([]);
                        setSkipTimes(prev => (prev && prev.length > 0 ? prev : [])); setCurrentSubdub('dub'); setCloudioMode(true);
                        useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: result.src, isAniflix: false, download: result.downloadUrl || null, skiptimes: [] } });
                        saveIframeHistory(srvAlias); setLoading(false); return;
                    }
                    if (result?.type === 'aniflix-direct' && Array.isArray(result?.sources) && result.sources.length > 0) {
                        const directSubtitles = (result.subtitles || []).map(i => ({
                            src: i?.file || i?.url || i?.src,
                            file: i?.file || i?.url || i?.src,
                            url: i?.file || i?.url || i?.src,
                            label: i?.label || i?.lang,
                            kind: i?.kind === "thumbnails" ? "thumbnails" : "subtitles",
                            default: i?.default || (i?.lang === "English"),
                            srcLang: i?.srcLang || i?.srclang || null,
                            srclang: i?.srcLang || i?.srclang || null,
                        })).filter((entry) => entry?.src || entry?.file || entry?.url);
                        const directThumbnails = [
                            ...directSubtitles.filter((entry) => entry.kind === 'thumbnails'),
                            ...(Array.isArray(result.thumbnails)
                                ? result.thumbnails.map((thumb) => typeof thumb === 'string'
                                    ? { src: thumb, file: thumb, url: thumb, label: 'Thumbnails', kind: 'thumbnails' }
                                    : {
                                        src: thumb?.file || thumb?.url || thumb?.src,
                                        file: thumb?.file || thumb?.url || thumb?.src,
                                        url: thumb?.file || thumb?.url || thumb?.src,
                                        label: thumb?.label || 'Thumbnails',
                                        kind: 'thumbnails',
                                    })
                                : []),
                        ].filter((entry) => entry?.src || entry?.file || entry?.url);
                        const qualitySources = result.sources
                            .filter((source) => source?.url || source?.streamUrl)
                            .map((source) => ({
                                streamUrl: source.streamUrl || source.url,
                                download: source.directDownload || source.download || source.streamUrl || source.url,
                                link: source.directDownload || source.download || source.streamUrl || source.url,
                                resolution: source.quality || source.resolution || 'auto',
                                quality: source.quality || source.resolution || 'auto',
                                type: source.type || (source.isM3U8 ? 'hls' : 'auto'),
                                isM3U8: source.isM3U8 === true,
                                isDub: normalizeDirectTrack(track) === 'dub',
                            }));
                        const directDownload =
                            result?.downloads?.[0]?.url ||
                            result?.downloads?.[0]?.download ||
                            qualitySources[0]?.download ||
                            null;
                        const directSkips = [];
                        if (result?.skipTimes?.intro?.end > 0) {
                            directSkips.push({
                                startTime: Number(result.skipTimes.intro.start) || 0,
                                endTime: Number(result.skipTimes.intro.end) || 0,
                                text: 'Opening',
                            });
                        }
                        if (result?.skipTimes?.outro?.end > 0) {
                            directSkips.push({
                                startTime: Number(result.skipTimes.outro.start) || 0,
                                endTime: Number(result.skipTimes.outro.end) || 0,
                                text: 'Ending',
                            });
                        }

                        const didActivate = activateDirectPlayback({
                            sources: qualitySources,
                            downloads: qualitySources.map((source) => ({
                                ...source,
                                download: source.download || directDownload,
                                link: source.link || directDownload,
                            })),
                            subtitles: directSubtitles.filter((entry) => entry.kind !== 'thumbnails'),
                            thumbnails: directThumbnails,
                            skiptimes: directSkips,
                            streamUrl: qualitySources[0]?.streamUrl || null,
                        }, srvAlias, track);

                        if (didActivate) {
                            useNowPlaying.setState({
                                nowPlaying: {
                                    epId: epId || null,
                                    provider: srvAlias,
                                    epNum: epNum || null,
                                    subtype: track,
                                    src: qualitySources[0]?.streamUrl || null,
                                    isAniflix: false,
                                    download: directDownload,
                                    skiptimes: directSkips,
                                },
                            });
                            lastDirectLoadRef.current = directLoadKey;
                            saveIframeHistory(srvAlias); setLoading(false); return;
                        }
                    }
                    if (result?.type === 'aniflix' && result.embedUrl) {
                        setPlayerMode('aniflix'); setAniflixEmbedUrl(result.embedUrl); setAniflixServerName(result.serverName);
                        setCurrentSubdub('dub'); setIsPlayerReady(true);
                        useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: null, isAniflix: true } });
                        saveIframeHistory(srvAlias); setLoading(false); return;
                    }
                    // ✅ FIX: Protect manual server selection from being overridden here too
                    if (prefersHindiRoute && !isIgrisActiveServer && !isExplicitCurrentServerRoute) {
                        const fallback = allServers.find(s => s.type === 'aniflix' && s.name !== serverName && avail[s.name] === true);
                        if (fallback) { setSelectedServer(fallback, id); setLoading(false); return; }
                        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null); setAniflixServerName(null);
                    }
                } catch (err) {
                    console.error(`[PlayerComponent] Error resolving ${serverName}:`, err);
                    if (prefersHindiRoute && !isIgrisActiveServer && !isExplicitCurrentServerRoute) {
                        const fallback = allServers.find(s => s.type === 'aniflix' && s.name !== serverName && avail[s.name] === true);
                        if (fallback) { setSelectedServer(fallback, id); setLoading(false); return; }
                        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null); setAniflixServerName(null);
                    }
                    triggerError(`Stream unavailable on ${srvAlias}.`);
                    setLoading(false);
                    return;
                }
                if (prefersHindiRoute && !isIgrisActiveServer && !isExplicitCurrentServerRoute) {
                    setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                }
                triggerError(`Stream unavailable on ${srvAlias}.`);
                setLoading(false);
                return;
            }

            // ── Zoro (Bellion) path ──
            if (!canUseZoroForEpisode) {
                triggerError("No stream mapping found for Bellion on this episode.");
                setLoading(false); return;
            }

            lastAnimePaheLoadRef.current = null;
            setError(false); setLoading(true); setIsPlayerReady(false);
            setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
            setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
            setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);
            setPlayerMode('zoro');

            const zoroTitles = [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);
            lastResolvedRef.current = null;

            const tryZoro = async (category) => {
                try {
                    const result = await resolveSource({
                        zoroEpisodeId: resolvedEpId, aniflixMatch: aniflixMatchRef.current,
                        episodeNumber: parseInt(epNum), language: category === 'dub' ? 'english' : 'sub',
                        server: 'Zoro', quality: 'hd-2', titles: zoroTitles,
                    });
                    const response = result?.data || result;
                    if (!response?.sources?.length) return null;
                    const url = response.sources.find(i => i.quality === "default" || i.quality === "auto")?.url ||
                        response.sources.find(i => i.quality === "1080p")?.url ||
                        response.sources.find(i => i.type === "hls" || i.isM3U8)?.url ||
                        response.sources[0]?.url;
                    if (!url) return null;
                    return { url, response, category };
                } catch { return null; }
            };

            let [zoroResultPrimary, zoroResultSub, zoroResultDub] = await Promise.all([
                tryZoro(typeParam === 'dub' ? 'dub' : 'sub'),
                typeParam === 'dub' ? tryZoro('sub') : Promise.resolve(null),
                typeParam !== 'dub' ? tryZoro('dub') : Promise.resolve(null),
            ]);

            let zoroResult = zoroResultPrimary || zoroResultSub || zoroResultDub;

            if (zoroResult) {
                const { url: zorUrl, response, category: usedCategory } = zoroResult;
                const subtitlesArray = response.tracks || response.subtitles || [];
                const reFormSubtitles = subtitlesArray.map(i => ({
                    src: i?.file || i?.url, label: i?.label || i?.lang,
                    kind: i?.kind === "thumbnails" ? "thumbnails" : "subtitles",
                    default: i?.default || (i?.lang === "English"),
                    srcLang: i?.srcLang || i?.srclang || null,
                    srclang: i?.srcLang || i?.srclang || null,
                }));
                let skiptime = [];
                if (response?.intro?.end > 0) skiptime.push({ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' });
                if (response?.outro?.end > 0) skiptime.push({ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' });
                const qualitySources = (response.sources || []).filter(s => s?.url).map(s => ({ quality: s.quality || 'auto', url: s.url }));
                setSrc(zorUrl); setCurrentSubdub(usedCategory);
                setSubtitles(reFormSubtitles.filter(s => s.kind !== 'thumbnails'));
                setThumbnails(reFormSubtitles.filter(s => s.kind === 'thumbnails'));
                setSkipTimes(prev => (skiptime && skiptime.length > 0) ? skiptime : (prev && prev.length > 0 ? prev : [])); setZoroDownloadUrl(response?.download || null);
                setZoroSources(qualitySources);
                lastZoroKeyRef.current = response?._animeKaiLinkId || response?._zoroKey || null;
                zoroRetryRef.current = 0;
                useNowPlaying.setState({
                    nowPlaying: { download: response?.download || null, skiptimes: skiptime, epId: epId || null, provider: 'Bellion', epNum: epNum || null, subtype: usedCategory, src: zorUrl, isAniflix: false },
                });
                saveIframeHistory('Bellion');
                setLoading(false); return;
            }

            // Zoro exhausted — try cascading fallback
            // We use failedFallbackRef to keep track of servers that have already failed in this session
            const fallbackChain = ['AnimePahe', 'DesiDub', 'AniKoto', 'Reanime'];

            // Register current server as failed
            if (serverName) {
                failedFallbackRef.current.add(serverName);
            }
            if (selectedServer?.name) {
                failedFallbackRef.current.add(selectedServer.name);
            }

            let foundFallback = false;
            for (const fallback of fallbackChain) {
                if (avail[fallback] === true && !failedFallbackRef.current.has(fallback)) {
                    const fallbackServer = getServers().find(s => s.name === fallback || s.type === fallback.toLowerCase());
                    if (fallbackServer) {
                        console.log(`[PlayerComponent] Auto-switching to fallback: ${fallback}`);
                        foundFallback = true;
                        setSelectedServer(fallbackServer, id);
                        setDubLanguage(currentSubdub === 'dub' ? 'english' : 'sub');
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: currentSubdub === 'dub' ? 'dub' : 'sub', server: fallbackServer.alias || fallbackServer.name });
                        return;
                    }
                }
            }

            if (!foundFallback) {
                triggerError("No playable source found on any server."); setLoading(false);
                useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: epId || null, provider: 'Bellion', epNum: epNum || null, subtype: subdub || null } });
            }
        };

        fetchSources();
        // ── MINIMAL deps — nothing that fetchSources WRITES to is listed here ──
        // serverAvailability → read via serverAvailabilityRef (snapshot)
        // currentSubdub, dubLanguage → set inside, not in deps
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        id, epNum, resolvedEpId, prefetchDone,
        routeTypeParam, routeServerHint, bundleEpisode,
        canUseZoroForEpisode,
        isAniflixServer, isAnimePaheRoute, isAnimePaheServer, serverName,
        isIgrisActiveServer,
        selectedServer?.type, selectedServer?.name,
        epId, manualHindiServer,
        isInstant, animepaheanimesession, animepaheepisodesession,
    ]);

    // ─────────────────────────────────────────────────────────────────────────
    // Zoro playback error / retry
    // ─────────────────────────────────────────────────────────────────────────
    const handleZoroPlaybackError = useCallback(async () => {
        if (playerMode !== 'zoro' || !resolvedEpId) return;
        if (zoroRetryInFlightRef.current) return;

        if (zoroRetryRef.current >= MAX_ZORO_RETRIES) {
            const beruServer = getServers().find(s => s.type === 'animepahe');
            if (beruServer && serverAvailabilityRef.current['AnimePahe'] === true) {
                import('sonner').then(({ toast }) => toast.error('Stream failed. Auto-switching to AnimePahe', { duration: 3000, id: 'zoro-failover' }));
                setSelectedServer(beruServer, id);
                setDubLanguage(currentSubdub === 'dub' ? 'english' : 'sub');
                zoroRetryInFlightRef.current = false;
                zoroRetryRef.current = 0;
                return;
            }
            setError(true); setLoading(false); return;
        }

        zoroRetryInFlightRef.current = true;
        zoroRetryRef.current += 1;
        const attempt = zoroRetryRef.current;
        const excludeKeys = lastZoroKeyRef.current ? [lastZoroKeyRef.current] : [];

        try {
            setError(false); setLoading(true);
            if (attempt === 1) toast.error('Stream error. Finding alternative source...', { duration: 2200 });

            const tryZoro = async (category) => {
                const result = await resolveSource({
                    zoroEpisodeId: resolvedEpId, aniflixMatch: aniflixMatchRef.current,
                    episodeNumber: parseInt(epNum), language: category === 'dub' ? 'english' : 'sub',
                    server: 'Zoro', quality: 'hd-2', titles,
                    excludeZoroKeys: excludeKeys,
                    excludeBellionLinkIds: excludeKeys,
                });
                const response = result?.data || result;
                if (!response?.sources?.length) return null;
                const url = response.sources.find(i => i.quality === "default" || i.quality === "auto")?.url ||
                    response.sources.find(i => i.quality === "1080p")?.url ||
                    response.sources.find(i => i.type === "hls" || i.isM3U8)?.url ||
                    response.sources[0]?.url;
                if (!url) return null;
                return { url, response, category };
            };

            let [zoroResultPrimary, zoroResultSub] = await Promise.all([
                tryZoro(currentSubdub === 'dub' ? 'dub' : 'sub'),
                currentSubdub === 'dub' ? tryZoro('sub') : Promise.resolve(null),
            ]);

            let zoroResult = zoroResultPrimary || zoroResultSub;

            if (zoroResult) {
                const { url, response, category: usedCategory } = zoroResult;
                const subtitlesArray = response.tracks || response.subtitles || [];
                const reFormSubtitles = subtitlesArray.map(i => ({
                    src: i?.file || i?.url, label: i?.label || i?.lang,
                    kind: i?.kind === "thumbnails" ? "thumbnails" : "subtitles",
                    default: i?.default || (i?.lang === "English"),
                    srcLang: i?.srcLang || i?.srclang || null,
                    srclang: i?.srcLang || i?.srclang || null,
                }));

                let skiptime = [];
                if (response?.intro?.end > 0) skiptime.push({ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' });
                if (response?.outro?.end > 0) skiptime.push({ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' });

                const qualitySources = (response.sources || []).filter(s => s?.url).map(s => ({ quality: s.quality || 'auto', url: s.url }));

                setPlayerMode('zoro'); setSrc(url); setCurrentSubdub(usedCategory);
                setSubtitles(reFormSubtitles.filter(s => s.kind !== 'thumbnails'));
                setThumbnails(reFormSubtitles.filter(s => s.kind === 'thumbnails'));
                setSkipTimes(prev => (skiptime && skiptime.length > 0) ? skiptime : (prev && prev.length > 0 ? prev : [])); setZoroDownloadUrl(response?.download || null);
                setZoroSources(qualitySources);
                useNowPlaying.setState({ nowPlaying: { download: response?.download || null, skiptimes: skiptime, epId: epId || null, provider: 'Bellion', epNum: epNum || null, subtype: usedCategory, src: url, isAniflix: false } });
                lastZoroKeyRef.current = response?._animeKaiLinkId || response?._zoroKey || null;
                setLoading(false); zoroRetryInFlightRef.current = false; return;
            }

            setLoading(false);
            if (attempt >= MAX_ZORO_RETRIES) setError(true);
        } catch (err) {
            console.error('[PlayerComponent] Zoro rotation error:', err);
            setLoading(false);
            if (attempt >= MAX_ZORO_RETRIES) setError(true);
        } finally { zoroRetryInFlightRef.current = false; }
    }, [playerMode, resolvedEpId, epNum, titles, currentSubdub, epId, id, setDubLanguage, setSelectedServer]);

    // ─────────────────────────────────────────────────────────────────────────
    // Bellion quality overlay
    // ─────────────────────────────────────────────────────────────────────────
    const BellionOverlay = useMemo(() => {
        if (playerMode !== 'zoro' || !src || cloudioMode) return null;
        return (
            <div className="absolute top-2 left-2 z-10 flex items-center gap-2 pointer-events-auto">
                {zoroSources.length > 1 && (
                    <div ref={zoroQualityMenuRef} className="relative">
                        <button onClick={() => setShowZoroQualityMenu(v => !v)}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer"
                            style={{ background: 'rgba(239,68,68,0.2)', borderColor: 'rgba(239,68,68,0.4)' }}>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-80">
                                <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
                                <path fillRule="evenodd" d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" clipRule="evenodd" />
                            </svg>
                            <span>{zoroSources.find(s => s.url === src)?.quality || 'Quality'}</span>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-3 h-3 transition-transform ${showZoroQualityMenu ? 'rotate-180' : ''}`}>
                                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z" clipRule="evenodd" />
                            </svg>
                        </button>
                        {showZoroQualityMenu && (
                            <div className="absolute top-full left-0 mt-1 min-w-[120px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)] z-30"
                                style={{ background: 'rgba(10,10,14,0.95)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}>
                                {zoroSources.map((s, i) => (
                                    <button key={`zq-${i}`} onClick={() => { setSrc(s.url); setShowZoroQualityMenu(false); }}
                                        className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer">
                                        <span>{s.quality}</span>
                                        {s.url === src && (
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
                {zoroDownloadUrl && (
                    <a href={zoroDownloadUrl} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer no-underline"
                        style={{ background: 'rgba(59,130,246,0.2)', borderColor: 'rgba(59,130,246,0.4)' }} title="Download">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-80">
                            <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z" />
                            <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
                        </svg>
                        <span>Download</span>
                    </a>
                )}
            </div>
        );
    }, [playerMode, src, cloudioMode, zoroSources, zoroDownloadUrl, showZoroQualityMenu]);

    // ─────────────────────────────────────────────────────────────────────────
    // Economy gate
    // ─────────────────────────────────────────────────────────────────────────
    const shouldBlockControlledPlayback = Boolean(
        watchSession.blocked && watchSession.controlled &&
        (
            (playerMode === 'zoro' && src) ||
            hasSharedBeruSource
        )
    );

    if (shouldBlockControlledPlayback) {
        return (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className='relative z-20 overflow-visible xl:w-[99%]'
                id="player-container"
            >
                <div className="relative w-full aspect-video rounded-[12px] overflow-hidden bg-[#060608]">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(244,211,94,0.12),transparent_50%)]" />
                    <div className="relative flex h-full w-full items-center justify-center p-4 sm:p-6">
                        <EconomyWatchBanner className="w-full max-w-2xl" isGuest={!user} isControlled blocked
                            blockReason={watchSession.blockedReason || 'points_exhausted'}
                            sourceLabel={effectiveServer?.alias || effectiveServer?.name || null}
                            sourceType={effectiveServer?.type || null} />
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
                    {!error && playerMode === 'zoro' && src && (
                        <div className="h-full w-full relative">
                            <Player dataInfo={data} id={id} groupedEp={groupedEp} session={session} savedep={savedep}
                                src={src} ambientSrc={src} subtitles={subtitles} thumbnails={thumbnails} skiptimes={skiptimes}
                                poster={thumbnail} onReady={() => setIsPlayerReady(true)} onPlaybackError={handleZoroPlaybackError}
                                crossOrigin="anonymous" referrerPolicy="no-referrer" />
                            {BellionOverlay}
                            {cloudioMode && !loading && (
                                <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border pointer-events-none"
                                    style={{ background: '#a855f733', borderColor: '#a855f755' }}>
                                    Cloudio · Hindi Dub
                                </div>
                            )}
                        </div>
                    )}

                    {/* Shared Beru player surface for Beru + direct-backed servers */}
                    {!error && (playerMode === 'animepahe' || playerMode === 'direct') && !loading && hasSharedBeruSource && (
                        <div className="h-full w-full relative overflow-visible rounded-[8px]">
                            <BeruPlayer variant={settings?.playerUI || 'vidstack'} id={id} dataInfo={data}
                                title={currentEpisodeTitle || `Episode ${epNum}`} poster={thumbnail}
                                groupedEp={groupedEp} session={session} savedep={savedep}
                                track={sharedBeruTrack}
                                sources={sharedBeruSources} downloads={sharedBeruDownloads}
                                subtitles={sharedBeruSubtitles}
                                thumbnails={sharedBeruThumbnails}
                                skiptimes={skiptimes || []}
                                serverLabel={sharedBeruServerLabel}
                                forceFramedSkin={isDirectSharedPlayerMode}
                                onTrackChange={isDirectSharedPlayerMode ? undefined : syncAnimePaheTrack}
                                onReady={() => setIsPlayerReady(true)} onEnded={handleBeruEpisodeComplete}
                                onPlaybackError={() => setError(true)} />
                        </div>
                    )}

                    {/* AnimePahe iframe fallback */}
                    {!error && playerMode === 'animepahe' && !loading && !animePaheHasDirectSource && animePaheEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe key={animePaheEmbedUrl} src={animePaheEmbedUrl} className="w-full h-full border-0"
                                allowFullScreen allow="autoplay; fullscreen; picture-in-picture"
                                sandbox="allow-forms allow-pointer-lock allow-same-origin allow-scripts"
                                title={`Episode ${epNum} - Beru`} onLoad={() => setIsPlayerReady(true)} />
                            {isIntroSkipVisible && introSkip && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsIntroSkipVisible(false);
                                        const startOffset = Math.floor(introSkip.endTime);
                                        try {
                                            const baseUrl = new URL(animePaheEmbedUrl);
                                            baseUrl.searchParams.set('start', String(startOffset));
                                            baseUrl.searchParams.set('t', String(startOffset));
                                            setAnimePaheEmbedUrl(baseUrl.toString());
                                        } catch {
                                            const separator = animePaheEmbedUrl.includes('?') ? '&' : '?';
                                            setAnimePaheEmbedUrl(`${animePaheEmbedUrl}${separator}start=${startOffset}&t=${startOffset}`);
                                        }
                                    }}
                                    className="absolute right-4 top-16 z-30 rounded-full border border-white/10 bg-white/8 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/12 cursor-pointer active:scale-95 flex items-center gap-1.5"
                                >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="5,4 15,12 5,20" fill="currentColor" stroke="none" /><line x1="19" y1="5" x2="19" y2="19" /></svg>
                                    Skip Intro
                                </button>
                            )}
                            <div className="absolute top-2 left-2 z-20 flex items-center gap-2">
                                {animePaheSources.length > 0 && (
                                    <div className="relative">
                                        <button onClick={() => setShowQualityMenu(v => !v)}
                                            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer"
                                            style={{ background: 'rgba(34,197,94,0.2)', borderColor: 'rgba(34,197,94,0.4)' }}>
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-80">
                                                <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
                                                <path fillRule="evenodd" d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" clipRule="evenodd" />
                                            </svg>
                                            <span>{animePaheQuality?.resolution ? `${animePaheQuality.resolution}p` : 'Quality'}</span>
                                            {animePaheQuality?.isDub && <span className="opacity-60 text-[10px]">· Dub</span>}
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-3 h-3 transition-transform ${showQualityMenu ? 'rotate-180' : ''}`}>
                                                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z" clipRule="evenodd" />
                                            </svg>
                                        </button>
                                        {showQualityMenu && (
                                            <div className="absolute top-full left-0 mt-1 min-w-[130px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
                                                style={{ background: 'rgba(10,10,14,0.9)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}>
                                                {animePaheSources.filter(s => !s.isDub).length > 0 && (
                                                    <>
                                                        <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30">Sub</div>
                                                        {animePaheSources.filter(s => !s.isDub).map((s, i) => (
                                                            <button key={`sub-${s.resolution}-${i}`}
                                                                onClick={() => { setAnimePaheQuality(s); setAnimePaheEmbedUrl(s.embed); setShowQualityMenu(false); }}
                                                                className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer">
                                                                <span>{s.resolution}p</span>
                                                                {animePaheQuality?.embed === s.embed && (
                                                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-green-400 flex-shrink-0">
                                                                        <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143z" clipRule="evenodd" />
                                                                    </svg>
                                                                )}
                                                            </button>
                                                        ))}
                                                    </>
                                                )}
                                                {animePaheSources.filter(s => s.isDub).length > 0 && (
                                                    <>
                                                        <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30 border-t border-white/5">Dub</div>
                                                        {animePaheSources.filter(s => s.isDub).map((s, i) => (
                                                            <button key={`dub-${s.resolution}-${i}`}
                                                                onClick={() => { setAnimePaheQuality(s); setAnimePaheEmbedUrl(s.embed); setShowQualityMenu(false); }}
                                                                className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer">
                                                                <span>{s.resolution}p · Dub</span>
                                                                {animePaheQuality?.embed === s.embed && (
                                                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-green-400 flex-shrink-0">
                                                                        <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143z" clipRule="evenodd" />
                                                                    </svg>
                                                                )}
                                                            </button>
                                                        ))}
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                                <DownloadMenu downloads={animePaheDownloads} sources={animePaheSources} />
                            </div>
                        </div>
                    )}

                    {/* Aniflix iframe embed */}
                    {!error && playerMode === 'aniflix' && !loading && aniflixEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe key={iframeKey} src={aniflixEmbedUrl} className="w-full h-full border-0"
                                allowFullScreen allow="autoplay; fullscreen; picture-in-picture"
                                sandbox={aniflixServerName === 'Anikoto' ? "allow-forms allow-pointer-lock allow-same-origin allow-scripts" : undefined}
                                title={`Episode ${epNum} - ${isHindiServerName(aniflixServerName) ? 'Hindi Dub' : 'Sub'} (${aniflixServerName})`}
                                onLoad={() => { aniflixReadyRef.current = true; clearAniflixIframeTimeout(); setIsPlayerReady(true); }}
                                onError={handleAniflixIframeFailure} />
                            {isIntroSkipVisible && introSkip && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsIntroSkipVisible(false);
                                        const startOffset = Math.floor(introSkip.endTime);
                                        try {
                                            const baseUrl = new URL(aniflixEmbedUrl);
                                            baseUrl.searchParams.set('start', String(startOffset));
                                            baseUrl.searchParams.set('t', String(startOffset));
                                            setAniflixEmbedUrl(baseUrl.toString());
                                        } catch {
                                            const separator = aniflixEmbedUrl.includes('?') ? '&' : '?';
                                            setAniflixEmbedUrl(`${aniflixEmbedUrl}${separator}start=${startOffset}&t=${startOffset}`);
                                        }
                                    }}
                                    className="absolute right-4 top-16 z-30 rounded-full border border-white/10 bg-white/8 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/12 cursor-pointer active:scale-95 flex items-center gap-1.5"
                                >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="5,4 15,12 5,20" fill="currentColor" stroke="none" /><line x1="19" y1="5" x2="19" y2="19" /></svg>
                                    Skip Intro
                                </button>
                            )}
                            {/* Ad-shield overlay as per requirements */}
                            <div className="absolute top-0 left-0 w-full h-[80%] z-10 pointer-events-none" />
                            <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border pointer-events-none"
                                style={{ background: `${activeServerTheme}33`, borderColor: `${activeServerTheme}55` }}>
                                {aniflixServerName} · {isHindiServerName(aniflixServerName) ? 'Hindi Dub' : 'English Sub'}
                            </div>
                        </div>
                    )}


                    {/* Loading / Error overlay */}
                    <AnimatePresence>
                        {(error || showBuffer) && (
                            <motion.div initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}
                                className="absolute inset-0 z-20 h-full w-full flex items-center justify-center rounded-[8px] overflow-hidden">
                                <div className="absolute inset-0 bg-gradient-to-br from-[#0a0a10] via-[#050508] to-[#020203]" />
                                {thumbnail && (
                                    <div className="absolute inset-0 bg-cover bg-center transition-all duration-700"
                                        style={{ backgroundImage: `url(${thumbnail})`, filter: error ? 'blur(10px) brightness(0.5)' : 'blur(5px) brightness(0.7)' }} />
                                )}
                                {!error && showBuffer && (
                                    <div className="relative z-30 flex flex-col items-center justify-center gap-6 p-8 sm:max-w-md w-full transition-all duration-300">
                                        <div className="relative flex items-center justify-center w-32 h-32">
                                            {/* Randomized Premium DotMatrix Loader with HSL preset styling */}
                                            {DotmLoaderComponent ? <DotmLoaderComponent
                                                size={110}
                                                dotSize={12}
                                                color={activeServerTheme}
                                                opacityBase={0.3}
                                                opacityMid={0.6}
                                                opacityPeak={1.0}
                                                speed={1.5}
                                                className="relative z-10"
                                            /> : <div className="w-[110px] h-[110px] relative z-10" />}
                                        </div>
                                        <div className="space-y-2 text-center">
                                            <h3 className="text-lg font-bold tracking-tight text-white/90 animate-pulse">
                                                {loadingMessage}
                                            </h3>
                                            {currentEpisodeTitle && (
                                                <p className="text-[12px] font-medium text-white/50 max-w-[28ch] mx-auto truncate">
                                                    {currentEpisodeTitle}
                                                </p>
                                            )}
                                            <div className="flex items-center justify-center gap-1.5 pt-2 text-[11px] font-bold text-white/40 uppercase tracking-wider">
                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 opacity-60">
                                                    <path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7.5-3.5a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V6.5Z" clipRule="evenodd" />
                                                </svg>
                                                <span>{randomTip}</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                                {error && (
                                    <div className='relative z-30 flex h-full w-full items-center justify-center px-4 py-5'>
                                        <div className="w-[min(92vw,24rem)] space-y-4 rounded-[22px] border border-white/10 bg-black/60 p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl sm:max-w-md sm:space-y-6 sm:rounded-[28px] sm:p-10">
                                            <div className="flex justify-center">
                                                <div className="rounded-full bg-red-500/20 p-2.5 sm:p-4">
                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-7 w-7 text-red-500 sm:h-10 sm:w-10">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                                                    </svg>
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Stream Unavailable</h2>
                                                {errorMessage ? (
                                                    <div className="mx-auto space-y-3">
                                                        <p className="max-w-[32ch] text-[13px] leading-relaxed text-white/70 sm:text-base">{errorMessage}</p>
                                                        <button
                                                            onClick={() => { navigator.clipboard.writeText(errorMessage); toast.success('Error copied to clipboard'); }}
                                                            className="text-[11px] font-bold uppercase tracking-widest text-white/40 hover:text-white/80 transition-colors flex items-center justify-center gap-2 w-full"
                                                        >
                                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3">
                                                                <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h3.879a1.5 1.5 0 0 1 1.06.44l3.122 3.12a1.5 1.5 0 0 1 .439 1.061V16.5a1.5 1.5 0 0 1-1.5 1.5H8.5A1.5 1.5 0 0 1 7 16.5v-13Zm1.5-.5a.5.5 0 0 0-.5.5v13a.5.5 0 0 0 .5.5h8a.5.5 0 0 0 .5-.5V7.414a.5.5 0 0 0-.146-.353l-3.122-3.122A.5.5 0 0 0 12.379 3H8.5Z" />
                                                                <path d="M4.5 6A1.5 1.5 0 0 0 3 7.5v9A2.5 2.5 0 0 0 5.5 19h7a1.5 1.5 0 0 0 1.5-1.5v-1.5a.75.75 0 0 0-1.5 0v1.5a.5.5 0 0 1-.5.5h-7a1.5 1.5 0 0 1-1.5-1.5v-9A.5.5 0 0 1 3.5 7h1a.75.75 0 0 0 0-1.5h-1Z" />
                                                            </svg>
                                                            Copy Error Code
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <p className="mx-auto max-w-[28ch] text-[13px] leading-relaxed text-white/60 sm:text-base">This episode is unavailable on the current server. Please try switching to a different server.</p>
                                                )}
                                            </div>
                                            <div className="pt-2 sm:pt-4">
                                                <button onClick={() => window.location.reload()} className="w-full rounded-full bg-white px-6 py-3 text-sm font-bold text-black transition-all hover:bg-white/90 active:scale-95 sm:w-auto">
                                                    Refresh Page
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    );
}

export default PlayerComponent;
