"use client"
import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { resolveSource } from '@/actions/source';
import Player from './VidstackPlayer/player';
import BeruPlayer from './BeruPlayer';
import { toast } from 'sonner';
import { useTitle, useNowPlaying, useDataInfo, useServerConfig, useSettings, useServerAvailability, useWatchRoute, useEpisodeBundleStore, useSubtype } from '../../lib/store';
import { useAuth } from '@/components/providers/AuthContext';
import useVideoProgressSave from '@/utils/VideoProgressSave';
import { getServers, getMyServerAlias } from '@/utils/serverConfig';
import { updateEp } from '@/lib/EpHistoryfunctions';
import { buildWatchUrl, normalizeServerName, normalizeWatchType, parseWatchRoute } from '@/utils/watchUrl';
import { getBundleEpisode, buildServerAvailability } from '@/lib/episodeBundleClient';
import BrandSpinner from '@/components/BrandSpinner';
import { useEconomyStore } from '@/lib/store';
import { EconomyWatchBanner } from '@/components/economy/EconomyWidgets';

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

// ── Server buffer: holds prefetched embed URLs per server ──────────────────────
const _serverBuffer = {};
const _animePaheBuffer = {};
const _prefetchPromises = {};
const _animePahePrefetchPromises = {};

function getPrefetchKey(animeId, epNum) {
    return `${animeId}:${epNum}`;
}

function normalizeImageSource(value) {
    if (!value) return null;
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return normalizeImageSource(value[0]);
    if (typeof value === 'object') {
        const candidate =
            value.extraLarge || value.large || value.medium || value.original ||
            value.preview || value.thumbnail || value.url || value.src ||
            value.path || value.file || null;
        if (candidate) return normalizeImageSource(candidate);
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
        for (const entry of title) {
            const resolved = resolveEpisodeTitle(entry);
            if (resolved) return resolved;
        }
        return null;
    }
    if (typeof title === 'object') {
        const candidate =
            title.en || title['x-jat'] || title.english || title.romaji ||
            title.ja || title.jp || title.native || title.userPreferred ||
            title.title || title.name || null;
        const resolved = resolveEpisodeTitle(candidate);
        if (resolved) return resolved;
        for (const value of Object.values(title)) {
            const next = resolveEpisodeTitle(value);
            if (next) return next;
        }
    }
    return null;
}

function normalizeEpisode(entry) {
    if (!entry) return null;
    const normalizedImage = normalizeImageSource(
        entry?.img || entry?.image || entry?.thumbnail || entry?.poster || entry?.coverImage
    );
    const normalizedTitle = resolveEpisodeTitle(entry?.title || entry?.ep_title);
    const normalizedNumber = getEpisodeNumber(entry);
    return {
        ...entry,
        number: normalizedNumber ?? entry?.number ?? entry?.episode ?? entry?.ep_no ?? null,
        img: normalizedImage || null,
        image: normalizedImage || null,
        title: normalizedTitle || entry?.ep_title || null,
        description: entry?.synopsis || entry?.description || entry?.overview || entry?.summary || entry?.desc || null,
    };
}

function extractZoroEpisodeId(entry) {
    if (!entry) return null;
    const direct = entry?.id || entry?.episodeId || entry?.zoro_episode_id ||
        entry?.zoroEpisodeId || entry?.zoroId || null;
    if (direct) return direct;
    const serverLists = [...(entry?.servers?.jap || []), ...(entry?.servers?.eng || [])];
    for (const srv of serverLists) {
        const canonical = normalizeServerName(srv?.server_name || srv?.server_alias || srv?.name);
        if ((canonical === "Anikai" || canonical === "Zoro") && srv?.link) return srv.link;
    }
    return null;
}

function extractAnimePaheSourceHint(entry) {
    if (!entry) return null;
    const hintedLinks = Array.isArray(entry?.animepahe_links) ? entry.animepahe_links.filter(Boolean) : [];
    const ids = entry?.animepahe_ids || (entry?.animepahe_mal_id ? { mal_id: entry.animepahe_mal_id } : null);
    if (hintedLinks.length > 0) return { links: hintedLinks, ids, malId: ids?.mal_id || null };
    const serverLists = [...(entry?.servers?.eng || []), ...(entry?.servers?.jap || [])];
    const links = [];
    const seen = new Set();
    for (const srv of serverLists) {
        const canonical = normalizeServerName(srv?.server_name || srv?.server_alias || srv?.name);
        if (canonical === "AnimePahe" && srv?.link) {
            const raw = String(srv.link);
            if (raw.includes('session=') && raw.includes('ep=') && !seen.has(raw)) {
                seen.add(raw);
                links.push(raw);
            }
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
    for (const key of keys) {
        const primaryValue = left[key];
        const fallbackValue = right[key];
        merged[key] = (primaryValue !== null && primaryValue !== undefined && primaryValue !== '')
            ? primaryValue : fallbackValue ?? null;
    }
    return merged;
}

function inferAnimePaheMediaType(url) {
    if (!url) return 'video/mp4';
    return /\.m3u8($|\?)/i.test(url) ? 'application/x-mpegurl' : 'video/mp4';
}

function isAnimePahePlayableUrl(url) {
    const value = String(url || '');
    if (!value) return false;
    if (/\/api\/hlsproxy\b/i.test(value)) return true;
    if (/pahe\.win/i.test(value)) return false;
    if (/https?:\/\/kwik\.[^/]+\/f\//i.test(value)) return false;
    return /\.m3u8($|\?)/i.test(value) || /\.mp4($|\?)/i.test(value) || /\/mp4\//i.test(value) || /owocdn\.top/i.test(value);
}

function getAnimePahePreferredDirect(entry) {
    if (entry?.isPlayable === false) return null;
    const candidates = [entry?.mp4, entry?.streamUrl, entry?.download, entry?.link];
    return candidates.find((candidate) => isAnimePahePlayableUrl(candidate)) || null;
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
    return [...items].sort((left, right) => {
        const scoreDelta = getAnimePaheSourcePriority(right) - getAnimePaheSourcePriority(left);
        if (scoreDelta !== 0) return scoreDelta;
        return (parseInt(right?.resolution, 10) || 0) - (parseInt(left?.resolution, 10) || 0);
    });
}

function mergeAnimePaheSourceEntry(map, entry) {
    const playableDownload = entry?.isPlayable !== false && isAnimePahePlayableUrl(entry?.download);
    if (!entry?.streamUrl && !entry?.embed && !playableDownload) return;
    const key = [
        entry?.isDub === true ? 'dub' : 'sub',
        entry?.resolution || '',
        entry?.fanSub || entry?.fansub || '',
    ].join('|');
    const existing = map.get(key);
    if (!existing) { map.set(key, entry); return; }
    const preferNext = getAnimePaheSourcePriority(entry) > getAnimePaheSourcePriority(existing);
    const preferred = preferNext ? entry : existing;
    const fallback = preferNext ? existing : entry;
    const preferredDirect = getAnimePahePreferredDirect(preferred);
    const fallbackDirect = getAnimePahePreferredDirect(fallback);
    map.set(key, {
        ...existing, ...entry,
        embed: entry?.embed || existing?.embed || null,
        url: preferred?.url || fallback?.url || existing?.url || entry?.url || null,
        proxiedUrl: preferred?.proxiedUrl || fallback?.proxiedUrl || existing?.proxiedUrl || entry?.proxiedUrl || null,
        mp4: preferred?.mp4 || fallback?.mp4 || existing?.mp4 || entry?.mp4 || null,
        streamUrl: preferredDirect || fallbackDirect || null,
        download: entry?.download || existing?.download || preferred?.download || fallback?.download || preferred?.mp4 || fallback?.mp4 || null,
        type: preferred?.type || entry?.type || existing?.type || inferAnimePaheMediaType(preferredDirect || fallbackDirect || existing?.embed || null),
    });
}

function normalizeAnimePahePrefetchPayload(json) {
    if (!json) return null;
    const normalizeSource = (source, forcedDub = null) => {
        const candidateUrl = source?.mp4 || source?.streamUrl || source?.download || source?.proxiedUrl || source?.url || source?.src || null;
        const isPlayable = source?.isPlayable !== false && isAnimePahePlayableUrl(candidateUrl);
        const streamUrl = isPlayable ? candidateUrl : null;
        return {
            embed: source?.embed || null,
            proxiedUrl: source?.proxiedUrl || null,
            url: streamUrl || source?.url || source?.src || null,
            streamUrl,
            mp4: streamUrl || null,
            resolution: source?.resolution || null,
            isDub: forcedDub === null ? source?.isDub === true : forcedDub,
            fanSub: source?.fanSub || source?.fansub || null,
            download: source?.download || source?.link || source?.mp4 || null,
            isPlayable,
            type: source?.type || inferAnimePaheMediaType(streamUrl || source?.embed || null),
        };
    };
    const groupedSources = [
        ...(Array.isArray(json?.sources?.jap) ? json.sources.jap.map((s) => normalizeSource(s, false)) : []),
        ...(Array.isArray(json?.sources?.eng) ? json.sources.eng.map((s) => normalizeSource(s, true)) : []),
    ];
    const groupedMp4Sources = [
        ...(Array.isArray(json?.mp4?.jap) ? json.mp4.jap.map((s) => normalizeSource({ ...s, mp4: s?.mp4 || null, download: s?.mp4 || null }, false)) : []),
        ...(Array.isArray(json?.mp4?.eng) ? json.mp4.eng.map((s) => normalizeSource({ ...s, mp4: s?.mp4 || null, download: s?.mp4 || null }, true)) : []),
    ];
    const flatSources = Array.isArray(json?.allSources) ? json.allSources.map((s) => normalizeSource(s, s?.isDub === true)) : [];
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
            embed: dl?.embed || null,
            mp4: streamUrl || null,
            streamUrl, type: inferAnimePaheMediaType(streamUrl),
            isPlayable,
        };
    };
    const groupedDownloads = [
        ...(Array.isArray(json?.downloads?.jap) ? json.downloads.jap.map((d) => normalizeDownload(d, false)) : []),
        ...(Array.isArray(json?.downloads?.eng) ? json.downloads.eng.map((d) => normalizeDownload(d, true)) : []),
    ];
    const flatDownloadsInput = Array.isArray(json?.downloads) ? json.downloads.map((d) => normalizeDownload(d, d?.isDub === true)) : [];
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
            download: d?.download || d?.link || null,
            mp4: d?.mp4 || null,
            streamUrl: d?.streamUrl || d?.mp4 || null,
            isPlayable: d?.isPlayable !== false,
            type: d?.type || inferAnimePaheMediaType(d?.streamUrl || d?.mp4 || null),
        });
    }
    const allSources = [...mergedSourceMap.values()]
        .filter((s) => (s?.isPlayable !== false) && (s?.streamUrl || s?.embed || s?.download))
        .sort((a, b) => {
            const scoreDelta = getAnimePaheSourcePriority(b) - getAnimePaheSourcePriority(a);
            if (scoreDelta !== 0) return scoreDelta;
            return (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0);
        });
    const fallbackDownloads = flatDownloads.length > 0 ? flatDownloads :
        allSources.filter((s) => s?.download || s?.streamUrl).map((s) => ({
            isDub: s.isDub === true, resolution: s.resolution || null,
            fansub: s.fanSub || null, fanSub: s.fanSub || null,
            download: s.download || s.streamUrl || null, link: s.download || s.streamUrl || null,
            embed: s.embed || null, language: s.isDub === true ? 'eng' : 'jap',
            mp4: s.mp4 || s.download || s.streamUrl || null,
            streamUrl: s.streamUrl || s.download || null,
            type: s.type || inferAnimePaheMediaType(s.streamUrl || s.download || null),
        }));
    const bestSub = allSources.find((s) => s.isDub !== true && (s.streamUrl || s.embed)) || null;
    const bestDub = allSources.find((s) => s.isDub === true && (s.streamUrl || s.embed)) || null;
    const best = bestSub || bestDub || null;
    return {
        available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
        link: json?.link || null,
        embed: json?.embed || best?.embed || null,
        downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
        resolution: json?.resolution || best?.resolution || '720',
        isDub: json?.isDub === true || best?.isDub === true,
        ids: json?.ids || null,
        animeTitle: json?.animeTitle || null,
        allSources,
        downloads: fallbackDownloads,
    };
}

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
    const promise = fetch(`/api/aniflix/prefetch?${params.toString()}`)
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

function getBufferedEmbed(animeId, epNum, serverName) {
    const key = getPrefetchKey(animeId, epNum);
    const buf = _serverBuffer[key];
    if (!buf) return null;
    const entry = buf[serverName];
    if (!entry?.available) return null;
    return entry.embedUrl || null;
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
    dedupedLinks.forEach((link) => params.append('animepaheLink[]', link));
    const promise = fetch(`/api/anime/sources?${params.toString()}`)
        .then((r) => r.ok ? r.json() : null)
        .then((json) => {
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
    titles.forEach((t) => params.append('titles[]', t));
    const promise = fetch(`/api/animepahe/prefetch?${params.toString()}`)
        .then((r) => r.ok ? r.json() : null)
        .then((json) => {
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

// ── Download button component ──────────────────────────────────────────────────
function DownloadMenu({ downloads = [], sources = [] }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return;
        const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const items = downloads.length > 0 ? downloads : sources
        .filter((s) => s?.download || s?.streamUrl)
        .map((s) => ({
            resolution: s.resolution, isDub: s.isDub,
            download: s.download || s.streamUrl,
            link: s.download || s.streamUrl,
        }));

    if (items.length === 0) return null;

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
                    {/* Sub */}
                    {items.filter(d => !d.isDub).length > 0 && (
                        <>
                            <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30">Sub</div>
                            {items.filter(d => !d.isDub).map((d, i) => (
                                <a
                                    key={`dl-sub-${i}`}
                                    href={d.download || d.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => setOpen(false)}
                                    className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer no-underline block"
                                >
                                    <span>{d.resolution ? `${d.resolution}p` : d.quality || 'Download'}</span>
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-50 flex-shrink-0">
                                        <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Z" clipRule="evenodd" />
                                        <path fillRule="evenodd" d="M6.194 12.753a.75.75 0 0 0 1.06.053L16.5 4.44v2.81a.75.75 0 0 0 1.5 0v-4.5a.75.75 0 0 0-.75-.75h-4.5a.75.75 0 0 0 0 1.5h2.553l-9.056 8.194a.75.75 0 0 0-.053 1.06Z" clipRule="evenodd" />
                                    </svg>
                                </a>
                            ))}
                        </>
                    )}
                    {/* Dub */}
                    {items.filter(d => d.isDub).length > 0 && (
                        <>
                            <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30 border-t border-white/5">Dub</div>
                            {items.filter(d => d.isDub).map((d, i) => (
                                <a
                                    key={`dl-dub-${i}`}
                                    href={d.download || d.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => setOpen(false)}
                                    className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer no-underline block"
                                >
                                    <span>{d.resolution ? `${d.resolution}p · Dub` : d.quality || 'Download · Dub'}</span>
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 opacity-50 flex-shrink-0">
                                        <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Z" clipRule="evenodd" />
                                        <path fillRule="evenodd" d="M6.194 12.753a.75.75 0 0 0 1.06.053L16.5 4.44v2.81a.75.75 0 0 0 1.5 0v-4.5a.75.75 0 0 0-.75-.75h-4.5a.75.75 0 0 0 0 1.5h2.553l-9.056 8.194a.75.75 0 0 0-.053 1.06Z" clipRule="evenodd" />
                                    </svg>
                                </a>
                            ))}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

function PlayerComponent({ id, epId: propEpId, provider: propProvider, epNum: propEpNum, subdub: propSubdub, data, episodeData: initialEpisodeData, session, savedep, prefetchSeed }) {
    const { user, userProfile } = useAuth();
    const [getVideoProgress, UpdateVideoProgress] = useVideoProgressSave();
    const watchSession = useEconomyStore((state) => state.watchSession);
    const router = useRouter();
    const searchParams = useSearchParams();
    const animetitle = useTitle((state) => state.animetitle) ?? 'english';
    const selectedServer = useServerConfig((s) => s.selectedServer) ?? null;
    const setSelectedServer = useServerConfig((s) => s.setSelectedServer);
    const setDubLanguage = useServerConfig((s) => s.setDubLanguage);
    const setSubtype = useSubtype((s) => s.setSubType);
    const manualHindiServer = useServerConfig((s) => s.manualHindiServer);
    const setManualHindiServer = useServerConfig((s) => s.setManualHindiServer);
    const routeAnimeId = useWatchRoute((s) => s.animeId);
    const routeEpNum = useWatchRoute((s) => s.epNum);
    const routeEpId = useWatchRoute((s) => s.epId);
    const routeType = useWatchRoute((s) => s.type);
    const routeServer = useWatchRoute((s) => s.server);
    const setWatchRoute = useWatchRoute((s) => s.setRoute);
    const settings = useSettings((state) => state.settings) ?? {};
    const myServerAlias = getMyServerAlias();
    const servers = getServers();
    const isRouteForCurrentAnime = routeAnimeId && String(routeAnimeId) === String(id);
    const epNum = isRouteForCurrentAnime && routeEpNum ? String(routeEpNum) : String(propEpNum || 1);
    const epId = isRouteForCurrentAnime ? (routeEpId ?? null) : propEpId;
    const provider = isRouteForCurrentAnime ? (routeServer ?? null) : propProvider;
    const subdub = isRouteForCurrentAnime ? (routeType ?? propSubdub) : propSubdub;
    const bundle = useEpisodeBundleStore((s) => s.bundle);
    const bundleEpisode = useMemo(() => getBundleEpisode(bundle, epNum), [bundle, epNum]);
    const animePaheSourceHint = useMemo(() => extractAnimePaheSourceHint(bundleEpisode), [bundleEpisode]);
    const isAniflixOnlyId = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));

    useEffect(() => {
        if (isRouteForCurrentAnime) return;
        setWatchRoute({
            animeId: id,
            epNum: String(propEpNum || 1),
            epId: propEpId || null,
            type: normalizeWatchType(propSubdub || 'sub'),
            server: normalizeServerName(propProvider || null),
        });
    }, [id, isRouteForCurrentAnime, propEpNum, propEpId, propSubdub, propProvider, setWatchRoute]);

    useEffect(() => {
        const handlePopState = () => {
            if (typeof window === 'undefined') return;
            const pathnameParts = window.location.pathname.split('/').filter(Boolean);
            const watchSegments = pathnameParts.slice(2);
            const parsed = parseWatchRoute({ watchSegments, searchParams: new URLSearchParams(window.location.search) });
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

    const [episodeData, setepisodeData] = useState(initialEpisodeData || null);
    const [loading, setLoading] = useState(true);
    const [showBuffer, setShowBuffer] = useState(false);
    const bufferTimerRef = useRef(null);
    const [groupedEp, setGroupedEp] = useState(null);

    useEffect(() => { if (initialEpisodeData) setepisodeData(initialEpisodeData); }, [initialEpisodeData]);
    useEffect(() => {
        if (!episodeData && !isAniflixOnlyId && bundle?.anime?.episodes?.length) {
            setepisodeData(bundle.anime.episodes);
        }
    }, [episodeData, isAniflixOnlyId, bundle]);

    const [src, setSrc] = useState(null);
    const [subtitles, setSubtitles] = useState(null);
    const [thumbnails, setThumbnails] = useState(null);
    const [skiptimes, setSkipTimes] = useState(null);
    const [aniflixEmbedUrl, setAniflixEmbedUrl] = useState(null);
    const [aniflixServerName, setAniflixServerName] = useState(null);
    const [cloudioMode, setCloudioMode] = useState(false);
    const [animePaheEmbedUrl, setAnimePaheEmbedUrl] = useState(null);
    const [animePaheSources, setAnimePaheSources] = useState([]);
    const [animePaheQuality, setAnimePaheQuality] = useState(null);
    const [showQualityMenu, setShowQualityMenu] = useState(false);
    const [animePaheDownloads, setAnimePaheDownloads] = useState([]);
    const [animePaheIds, setAnimePaheIds] = useState(null);

    // Bellion (Zoro) quality/download state
    const [zoroDownloadUrl, setZoroDownloadUrl] = useState(null);
    const [zoroSources, setZoroSources] = useState([]); // [{quality, url}]
    const [showZoroQualityMenu, setShowZoroQualityMenu] = useState(false);
    const zoroQualityMenuRef = useRef(null);

    useEffect(() => {
        if (!showZoroQualityMenu) return;
        const handler = (e) => { if (zoroQualityMenuRef.current && !zoroQualityMenuRef.current.contains(e.target)) setShowZoroQualityMenu(false); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showZoroQualityMenu]);

    const [playerMode, setPlayerMode] = useState(isAniflixOnlyId ? 'aniflix' : 'zoro');
    const [error, setError] = useState(false);
    const [isPlayerReady, setIsPlayerReady] = useState(false);
    const [serverAvailability, setServerAvailability] = useState({});
    const [prefetchDone, setPrefetchDone] = useState(false);
    const prefetchKeyRef = useRef(null);
    const setGlobalAvailability = useServerAvailability((s) => s.setAvailability);
    const resetGlobalAvailability = useServerAvailability((s) => s.resetAvailability);
    const aniflixIframeTimeoutRef = useRef(null);
    const aniflixReadyRef = useRef(false);
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const aniflixMatchRef = useRef(null);
    const autoSwitchedRef = useRef(null);

    // ── KEY FIX: Single ref-based guard for fetchSources ──────────────────────
    // We use a ref (not state) so updating it never triggers re-renders / loops.
    const lastFetchKeyRef = useRef(null);
    const lastResolvedRef = useRef(null);
    const lastAnimePaheLoadRef = useRef(null);

    const zoroRetryRef = useRef(0);
    const zoroRetryInFlightRef = useRef(false);
    const lastZoroKeyRef = useRef(null);
    const failedFallbackRef = useRef(new Set());

    // ── FIX: Track the "committed" player state with a ref to avoid stale deps ──
    // This prevents fetchSources from re-running when it sets internal sub-state.
    const committedPlayerRef = useRef({ mode: null, key: null });

    const randomTip = useMemo(() => PLAYER_TIPS[Math.floor(Math.random() * PLAYER_TIPS.length)], []);
    const currentEpisodeTitle = useMemo(() => resolveEpisodeTitle(groupedEp?.currentep?.title), [groupedEp?.currentep?.title]);

    const serverName = useMemo(() => selectedServer?.name || null, [selectedServer]);
    const isSelectedAniflixServer = useMemo(() => selectedServer?.type === 'aniflix', [selectedServer]);
    const manualHindiNormalized = useMemo(() => normalizeServerName(manualHindiServer), [manualHindiServer]);
    const isManualHindiSelected = useMemo(() => {
        if (!isSelectedAniflixServer || !serverName || !manualHindiNormalized) return false;
        return normalizeServerName(serverName) === manualHindiNormalized;
    }, [isSelectedAniflixServer, manualHindiNormalized, serverName]);
    const isAniflixServer = useMemo(() => {
        if (!isSelectedAniflixServer || !serverName) return false;
        if (!prefetchDone) return true;
        if (serverAvailability[serverName] === true) return true;
        return isManualHindiSelected;
    }, [isSelectedAniflixServer, serverName, prefetchDone, serverAvailability, isManualHindiSelected]);
    const isAnimePaheServer = useMemo(() => selectedServer?.type === 'animepahe', [selectedServer]);
    const animePaheServerConfig = useMemo(() => servers.find((s) => s.type === 'animepahe') || { name: 'AnimePahe', type: 'animepahe' }, [servers]);
    const zoroServerConfig = useMemo(() => servers.find((s) => s.type === 'zoro') || null, [servers]);

    const activeServerTheme = useMemo(() => {
        if (isAniflixServer) {
            const srv = servers.find(s => s.name === serverName);
            return srv?.theme || '#ff9933';
        }
        if (isAnimePaheServer) {
            const beruSrv = servers.find((s) => s.type === 'animepahe');
            return beruSrv?.theme || '#a855f7';
        }
        return zoroServerConfig?.theme || '#ff0000';
    }, [isAniflixServer, isAnimePaheServer, serverName, servers, zoroServerConfig]);

    const [currentSubdub, setCurrentSubdub] = useState(normalizeWatchType(subdub || 'sub'));
    const [resolvedEpId, setResolvedEpId] = useState(epId);
    const routeTypeParam = normalizeWatchType(routeType || searchParams?.get('type') || subdub || 'sub');
    const routeServerHint = normalizeServerName(routeServer || searchParams?.get('server') || provider || null);
    const isExplicitAnimePaheRoute = routeServerHint === 'AnimePahe' || routeServerHint === 'Beru';
    const isAnimePaheRoute = isAnimePaheServer || isExplicitAnimePaheRoute;
    const prefersHindiRoute = useMemo(() => {
        const selectedType = selectedServer?.type;
        if (selectedType === 'animepahe' || selectedType === 'zoro') return false;
        if (selectedType === 'aniflix') return true;
        return routeTypeParam === 'hindi';
    }, [routeTypeParam, selectedServer]);
    const loadingMessage = playerMode === 'aniflix'
        ? 'Loading Hindi Dub...'
        : playerMode === 'animepahe'
            ? 'Loading Beru...'
            : cloudioMode
                ? 'Loading Cloudio HLS...'
                : 'Initializing Player...';

    // ── Stale AnimePahe selection cleanup (no loop risk since no setWatchRoute) ──
    useEffect(() => {
        if (!isRouteForCurrentAnime) return;
        if (routeTypeParam === 'hindi' || isExplicitAnimePaheRoute) return;
        if (selectedServer?.type !== 'animepahe') return;
        // Stale AnimePahe selected for a non-AnimePahe route — clear it
        lastAnimePaheLoadRef.current = null;
        setSelectedServer(null, id);
        setCurrentSubdub(routeTypeParam === 'sub' ? 'sub' : 'dub');
        setDubLanguage(routeTypeParam === 'dub' ? 'english' : 'sub');
        setPlayerMode('zoro');
        setAnimePaheEmbedUrl(null);
        setAnimePaheSources([]);
        setAnimePaheQuality(null);
        setAnimePaheDownloads([]);
        setAnimePaheIds(null);
    }, [isExplicitAnimePaheRoute, isRouteForCurrentAnime, routeTypeParam, selectedServer?.type,
        id, setDubLanguage, setSelectedServer]);

    // Honor explicit AnimePahe routes immediately so direct /beru links do not
    // briefly resolve as Bellion before the store hydrates.
    useEffect(() => {
        if (!isRouteForCurrentAnime) return;
        if (!isExplicitAnimePaheRoute) return;
        if (selectedServer?.type === 'animepahe') return;
        if (!animePaheServerConfig) return;
        setSelectedServer(animePaheServerConfig, id);
        setDubLanguage(routeTypeParam === 'dub' ? 'english' : 'sub');
        setCurrentSubdub(routeTypeParam === 'dub' ? 'dub' : 'sub');
        setPlayerMode('animepahe');
    }, [
        animePaheServerConfig,
        isExplicitAnimePaheRoute,
        isRouteForCurrentAnime,
        routeTypeParam,
        selectedServer?.type,
        id,
        setDubLanguage,
        setSelectedServer,
    ]);

    const preferredBeruPlayerUI = settings?.playerUI || 'vidstack';
    const animePaheHasDirectSource = useMemo(() => animePaheSources.some((s) => s?.streamUrl), [animePaheSources]);

    const overlayLoading =
        loading ||
        (playerMode === 'zoro' && !src) ||
        (playerMode === 'animepahe' && !animePaheHasDirectSource && !animePaheEmbedUrl);

    const animePaheMalId = useMemo(() => {
        const raw = animePaheIds?.mal_id || animePaheSourceHint?.malId || animePaheSourceHint?.ids?.mal_id ||
            bundleEpisode?.animepahe_mal_id || bundleEpisode?.animepahe_ids?.mal_id;
        const parsed = Number.parseInt(raw, 10);
        return Number.isFinite(parsed) ? parsed : null;
    }, [animePaheIds, animePaheSourceHint, bundleEpisode]);

    // ── FIX: serverAvailabilityKey removed from fetchSources deps entirely ──
    // We derive it here for display only, not for triggering effects.
    const serverAvailabilityRef = useRef({});
    useEffect(() => { serverAvailabilityRef.current = serverAvailability; }, [serverAvailability]);

    const canUseZoroForEpisode = Boolean(zoroServerConfig && resolvedEpId);

    const clearAniflixIframeTimeout = useCallback(() => {
        if (aniflixIframeTimeoutRef.current) { clearTimeout(aniflixIframeTimeoutRef.current); aniflixIframeTimeoutRef.current = null; }
    }, []);

    const handleAniflixIframeFailure = useCallback(() => {
        clearAniflixIframeTimeout();
        const allServers = getServers();
        const nextHindiServer = allServers.find(
            (srv) => srv.type === 'aniflix' && srv.name !== serverName && serverAvailabilityRef.current[srv.name] === true,
        );
        if (nextHindiServer) { setSelectedServer(nextHindiServer, id); setLoading(false); return; }
        if (serverAvailabilityRef.current['AnimePahe'] === true) {
            setSelectedServer(animePaheServerConfig, id); setDubLanguage('english'); setCurrentSubdub('dub'); setLoading(false); return;
        }
        setError(true); setLoading(false);
    }, [animePaheServerConfig, clearAniflixIframeTimeout, id, serverName, setDubLanguage, setSelectedServer]);

    const syncAnimePaheTrack = useCallback((nextTrack) => {
        const normalizedTrack = nextTrack === 'dub' ? 'dub' : 'sub';
        setCurrentSubdub(normalizedTrack);
        setDubLanguage(normalizedTrack === 'dub' ? 'english' : 'sub');
        setSubtype(normalizedTrack, id);
        useNowPlaying.setState((state) => ({
            nowPlaying: {
                ...(state?.nowPlaying || {}),
                provider: 'Beru', subtype: normalizedTrack,
                epNum: epNum || null, epId: resolvedEpId || epId || null,
                downloads: animePaheDownloads, allSources: animePaheSources,
                ids: animePaheIds || animePaheSourceHint?.ids || null, isAnimePahe: true,
            },
        }));
        if (selectedServer?.type !== 'animepahe' || selectedServer?.name !== animePaheServerConfig?.name) {
            setSelectedServer(animePaheServerConfig, id);
        }
        // ── FIX: Don't call setWatchRoute here — it triggers fetchSources loop ──
        // Route is already set when AnimePahe was first loaded.
    }, [animePaheDownloads, animePaheIds, animePaheServerConfig, animePaheSourceHint?.ids, animePaheSources,
        epId, epNum, id, resolvedEpId, selectedServer, setDubLanguage, setSelectedServer, setSubtype]);

    useEffect(() => { aniflixReadyRef.current = isPlayerReady; }, [isPlayerReady]);

    useEffect(() => {
        clearAniflixIframeTimeout();
        if (playerMode !== 'aniflix' || !aniflixEmbedUrl) return undefined;
        aniflixReadyRef.current = false;
        aniflixIframeTimeoutRef.current = setTimeout(() => {
            if (!aniflixReadyRef.current) handleAniflixIframeFailure();
        }, 15000);
        return () => clearAniflixIframeTimeout();
    }, [aniflixEmbedUrl, clearAniflixIframeTimeout, handleAniflixIframeFailure, playerMode]);

    const titles = useMemo(() => {
        if (!data) return [];
        return [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);
    }, [data]);

    // AnimePahe skip times
    useEffect(() => {
        if (playerMode !== 'animepahe') return;
        if (!animePaheMalId || !epNum) { setSkipTimes([]); return; }
        let cancelled = false;
        fetch(`/api/aniskip?malId=${animePaheMalId}&episode=${encodeURIComponent(epNum)}`)
            .then((r) => r.ok ? r.json() : null)
            .then((json) => {
                if (cancelled) return;
                const nextSkips = Array.isArray(json?.results)
                    ? json.results.filter((e) => Number(e?.endTime) > Number(e?.startTime))
                        .map((e) => ({ startTime: Number(e.startTime) || 0, endTime: Number(e.endTime) || 0, text: e.text || (e.skipType === 'ed' ? 'Ending' : 'Opening') }))
                    : [];
                setSkipTimes(nextSkips);
            })
            .catch(() => { if (!cancelled) setSkipTimes([]); });
        return () => { cancelled = true; };
    }, [animePaheMalId, epNum, playerMode]);

    // Reset retry counters on ep/id change
    useEffect(() => {
        zoroRetryRef.current = 0;
        zoroRetryInFlightRef.current = false;
        lastZoroKeyRef.current = null;
        if (failedFallbackRef.current) failedFallbackRef.current.clear();
    }, [id, epNum, resolvedEpId]);

    // Buffer overlay timer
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

    useEffect(() => () => { if (bufferTimerRef.current) { clearTimeout(bufferTimerRef.current); bufferTimerRef.current = null; } }, []);

    const handleZoroPlaybackError = useCallback(async () => {
        if (playerMode !== 'zoro' || !resolvedEpId) return;
        if (zoroRetryInFlightRef.current) return;
        if (zoroRetryRef.current >= MAX_ZORO_RETRIES) {
            const beruServer = getServers().find((s) => s.type === 'animepahe');
            if (beruServer && serverAvailabilityRef.current['AnimePahe'] === true) {
                import('sonner').then(({ toast }) => toast.error('Stream failed. Auto-switching to AnimePahe', { duration: 3000, id: 'zoro-failover' }));
                setSelectedServer(beruServer, id); setDubLanguage(currentSubdub === 'dub' ? 'english' : 'sub');
                zoroRetryInFlightRef.current = false; zoroRetryRef.current = 0; return;
            }
            setError(true); setLoading(false); return;
        }
        zoroRetryInFlightRef.current = true;
        zoroRetryRef.current += 1;
        const attempt = zoroRetryRef.current;
        const excludeKeys = lastZoroKeyRef.current ? [lastZoroKeyRef.current] : [];
        try {
            setError(false); setLoading(true);
            if (attempt === 1) toast.error(`Stream error. Finding alternative source...`, { duration: 2200 });
            const tryZoro = async (category) => {
                const result = await resolveSource({
                    zoroEpisodeId: resolvedEpId, aniflixMatch: aniflixMatchRef.current,
                    episodeNumber: parseInt(epNum), language: category === 'dub' ? 'english' : 'sub',
                    server: 'Zoro', quality: 'hd-2', titles, excludeZoroKeys: excludeKeys,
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
            let zoroResult = await tryZoro(currentSubdub === 'dub' ? 'dub' : 'sub');
            if (!zoroResult && currentSubdub === 'dub') zoroResult = await tryZoro('sub');
            if (zoroResult) {
                const { url: sources, response, category: usedCategory } = zoroResult;
                const subtitlesArray = response.tracks || response.subtitles || [];
                const reFormSubtitles = subtitlesArray.map((i) => ({
                    src: i?.file || i?.url, label: i?.label || i?.lang,
                    kind: i?.kind || (i?.lang?.toLowerCase() === "thumbnails" ? "thumbnails" : "subtitles"),
                    default: i?.default || (i?.lang === "English"),
                }));
                let skiptime = [];
                if (response?.intro?.end > 0) skiptime.push({ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' });
                if (response?.outro?.end > 0) skiptime.push({ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' });
                // Build quality list for Bellion
                const qualitySources = (response.sources || []).filter(s => s?.url).map(s => ({ quality: s.quality || 'auto', url: s.url }));
                setPlayerMode('zoro'); setSrc(sources); setCurrentSubdub(usedCategory);
                setSubtitles(reFormSubtitles.filter(s => s.kind !== 'thumbnails'));
                setThumbnails(reFormSubtitles.filter(s => s.kind === 'thumbnails'));
                setSkipTimes(skiptime); setZoroDownloadUrl(response?.download || null);
                setZoroSources(qualitySources);
                useNowPlaying.setState({ nowPlaying: { download: response?.download || null, skiptimes: skiptime, epId: epId || null, provider: 'Bellion', epNum: epNum || null, subtype: usedCategory, src: sources, isAniflix: false } });
                lastZoroKeyRef.current = response?._zoroKey || null;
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

    useEffect(() => {
        const hasVisibleZoro =
            serverAvailabilityRef.current['Anikai'] === true ||
            serverAvailabilityRef.current['animekai'] === true ||
            serverAvailabilityRef.current['Zoro'] === true;

        if (!hasVisibleZoro) {
            if (resolvedEpId !== null) setResolvedEpId(null);
            return;
        }

        if (!epId && episodeData && epNum) {
            const targetEpNum = Number.parseInt(epNum, 10);
            const currentEp = episodeData.find(e => getEpisodeNumber(e) === targetEpNum);
            const newId = extractZoroEpisodeId(currentEp);
            if (newId && newId !== resolvedEpId) setResolvedEpId(newId);
        } else if (epId && epId !== resolvedEpId) {
            setResolvedEpId(epId);
        }
    }, [epId, episodeData, epNum, resolvedEpId]);

    const thumbnail = useMemo(() => {
        const episodeImage = normalizeImageSource(groupedEp?.currentep?.img || groupedEp?.currentep?.image || groupedEp?.currentep?.thumbnail);
        const fallbackImage = normalizeImageSource(data?.bannerImage || data?.coverImage || data?.coverImage?.extraLarge);
        return episodeImage || fallbackImage || '/default-banner.svg';
    }, [groupedEp?.currentep, data?.bannerImage, data?.coverImage]);

    const saveIframeHistory = useCallback((srvAlias) => {
        const username = userProfile?.username || session?.user?.name || session?.user?.email || 'Guest';
        if (id && epNum) {
            const historyData = {
                aniId: String(id), aniTitle: data?.title?.[animetitle] || data?.title?.romaji,
                epTitle: `EP ${epNum}`, image: thumbnail || data?.bannerImage || '',
                epId: resolvedEpId, epNum: Number(epNum), timeWatched: 0, duration: 0,
                provider: srvAlias, subtype: currentSubdub || 'sub',
                genres: data?.genres || [], isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
                createdAt: new Date().toISOString()
            };
            try { updateEp(historyData, username); } catch (err) { console.warn('[PlayerComponent] Failed to update history:', err); }
            try { UpdateVideoProgress(String(id), historyData); } catch (err) { console.warn('[PlayerComponent] Failed to save progress:', err); }
        }
    }, [userProfile, session, id, epNum, data, animetitle, resolvedEpId, thumbnail, currentSubdub, UpdateVideoProgress]);

    const handleBeruEpisodeComplete = useCallback(() => {
        if (!settings?.autonext) return;
        const nextEpisodeNumber = groupedEp?.nextep?.number || null;
        if (!nextEpisodeNumber) return;
        const watchType = normalizeWatchType(currentSubdub || 'sub');
        const routeServerValue = watchType === 'hindi'
            ? (selectedServer?.name || provider || null)
            : routeServerHint === 'AnimePahe'
                ? (selectedServer?.alias || selectedServer?.name || 'Beru') : null;
        const nextUrl = buildWatchUrl({ animeId: data?.id || id, episodeNumber: nextEpisodeNumber, type: watchType, server: routeServerValue });
        setWatchRoute({ animeId: data?.id || id, epNum: String(nextEpisodeNumber || 1), epId: null, type: watchType, server: routeServerValue });
        if (typeof window !== 'undefined') window.history.pushState({ watch: true }, '', nextUrl);
    }, [currentSubdub, data?.id, groupedEp?.nextep?.number, id, provider, routeServerHint, selectedServer?.alias, selectedServer?.name, setWatchRoute, settings?.autonext]);

    const applyPrefetchSeed = useCallback((key) => {
        if (!prefetchSeed) return { seededAniflix: false, seededAnimePahe: false, aniflixSeed: null, animePaheSeed: null };
        if (prefetchSeed.key && prefetchSeed.key !== key) return { seededAniflix: false, seededAnimePahe: false, aniflixSeed: null, animePaheSeed: null };
        const aniflixSeed = prefetchSeed.aniflix || null;
        const rawAnimePaheSeed = prefetchSeed.animePahe || null;
        let animePaheSeed = null;
        let seededAniflix = false, seededAnimePahe = false;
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

    // ── Bundle-based availability seeding ─────────────────────────────────────
    useEffect(() => {
        if (!bundleEpisode || !id || !epNum) return;
        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current !== key) {
            const prevKey = prefetchKeyRef.current;
            if (prevKey && prevKey !== key) {
                delete _prefetchPromises[prevKey]; delete _serverBuffer[prevKey];
                delete _animePahePrefetchPromises[prevKey]; delete _animePaheBuffer[prevKey];
            }
            prefetchKeyRef.current = key;
        }
        const availability = buildServerAvailability(bundleEpisode);
        const buffer = {};
        for (const entry of bundleEpisode?.servers?.hindi || []) {
            const canonical = normalizeServerName(entry?.server_name || entry?.server_alias || entry?.name);
            if (canonical && entry?.link) buffer[canonical] = { available: true, embedUrl: entry.link, serverName: canonical };
        }
        _serverBuffer[key] = buffer;
        setServerAvailability(availability);
        setGlobalAvailability(availability);
        setPrefetchDone(true);
    }, [bundleEpisode, id, epNum, setGlobalAvailability]);

    // ── Parallel prefetch on mount / ep change ────────────────────────────────
    useEffect(() => {
        if (bundleEpisode) return;
        if (!id || !epNum || !data || titles.length === 0) return;
        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current === key) return;
        const prevKey = prefetchKeyRef.current;
        if (prevKey && prevKey !== key) {
            delete _prefetchPromises[prevKey]; delete _serverBuffer[prevKey];
            delete _animePahePrefetchPromises[prevKey]; delete _animePaheBuffer[prevKey];
        }
        prefetchKeyRef.current = key;
        autoSwitchedRef.current = null;
        // ── FIX: Reset fetch guard when ep/id changes ──
        lastAnimePaheLoadRef.current = null;
        lastFetchKeyRef.current = null;
        setError(false); setLoading(true); setIsPlayerReady(false);
        setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
        setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
        setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);
        setPlayerMode('zoro');
        setPrefetchDone(false);
        setServerAvailability({});
        resetGlobalAvailability();
        const seedResult = applyPrefetchSeed(key);
        const p1 = Promise.resolve(seedResult.animePaheSeed || null);
        const p2 = seedResult.seededAniflix ? Promise.resolve(seedResult.aniflixSeed || null) : prefetchAllServers(titles, parseInt(epNum), id);
        Promise.all([p1, p2]).then(([animePaheJson, aniflixJson]) => {
            if (prefetchKeyRef.current !== key) return;
            if (aniflixJson?.match) { aniflixMatchRef.current = aniflixJson.match; setAniflixMatch(aniflixJson.match); }
            const availability = {};
            for (const [sName, entry] of Object.entries(aniflixJson?.results || {})) {
                availability[sName] = entry.available === true;
            }
            if (animePaheJson?.available) availability['AnimePahe'] = true;
            setServerAvailability(availability);
            setGlobalAvailability(availability);
            setPrefetchDone(true);
            // Auto-switch for Hindi-preferred
            const currentSnapshot = useServerConfig.getState();
            const currentServer = currentSnapshot?.selectedServer || null;
            const currentType = currentServer?.type || null;
            const shouldPreferHindi = isAniflixOnlyId || currentType === 'aniflix' ||
                ((currentType !== 'animepahe' && currentType !== 'zoro') && routeTypeParam === 'hindi');
            const manualHint = normalizeServerName(manualHindiServer);
            const preferredHindiServer =
                (manualHint && aniflixJson?.results?.[manualHint]?.available ? manualHint : null) ||
                (routeServerHint && aniflixJson?.results?.[routeServerHint]?.available ? routeServerHint : null) ||
                aniflixJson?.firstAvailable;
            if (!currentServer && shouldPreferHindi && preferredHindiServer) {
                const autoServer = getServers().find(s => s.name === preferredHindiServer && s.type === 'aniflix');
                const embedUrl = _serverBuffer[key]?.[preferredHindiServer]?.embedUrl;
                if (autoServer && embedUrl) {
                    autoSwitchedRef.current = `${id}:${epNum}:${autoServer.name}`;
                    setSelectedServer(autoServer, id);
                    setAniflixEmbedUrl(embedUrl);
                    setAniflixServerName(autoServer.name);
                    setPlayerMode('aniflix');
                    setCurrentSubdub('hindi');
                    setIsPlayerReady(true);
                    setLoading(false);
                    const srvAlias = autoServer.alias || autoServer.name;
                    useNowPlaying.setState({ nowPlaying: { epId: resolvedEpId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: null, isAniflix: true } });
                    saveIframeHistory(srvAlias);
                }
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, epNum, data, titles, bundleEpisode]);

    // Stale Aniflix normalization
    useEffect(() => {
        if (!prefetchDone) return;
        if (isAniflixOnlyId) return;
        if (selectedServer?.type !== 'aniflix') return;
        if (routeTypeParam === 'hindi') return;
        if (manualHindiServer) return;
        if (isManualHindiSelected) return;
        if (serverName && serverAvailability[serverName] === true) return;
        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
        setPlayerMode('zoro'); setAniflixEmbedUrl(null); setAniflixServerName(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [prefetchDone, id, epNum]);

    // ── MAIN SOURCE RESOLUTION ─────────────────────────────────────────────────
    useEffect(() => {
        useDataInfo.setState({ dataInfo: data });

        const fetchSources = async () => {
            // ── FIX: Build fetch key WITHOUT dubLanguage/serverAvailabilityKey ──
            // These were causing the loop: they change as a RESULT of fetchSources,
            // which then re-triggered fetchSources, causing infinite recursion.
            const currentFetchKey = [
                id,
                epNum,
                routeTypeParam,
                resolvedEpId || 'none',
                prefetchDone ? 'ready' : 'pending',
                routeServerHint || 'none',
                bundleEpisode ? 'bundle' : 'prefetch',
                // Use selectedServer identity, not the full availability map
                selectedServer?.type || 'none',
                selectedServer?.name || 'none',
            ].join('::');

            if (lastFetchKeyRef.current === currentFetchKey) {
                console.log(`[PlayerComponent] fetchSources skipped — same key: ${currentFetchKey}`);
                return;
            }
            lastFetchKeyRef.current = currentFetchKey;

            const isAniflixOnlyAnime = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
            if (isAniflixOnlyAnime) {
                if (!prefetchDone) { setLoading(true); return; }
                if (!aniflixEmbedUrl) { setError(true); setLoading(false); }
                return;
            }

            const typeParam = routeTypeParam;
            const availabilityReady = prefetchDone || Boolean(bundleEpisode);
            // ── FIX: Read availability from ref (snapshot), not from reactive state ──
            const avail = serverAvailabilityRef.current;
            const hindiCandidates = availabilityReady
                ? getServers().filter((srv) => srv.type === 'aniflix' && avail[srv.name] === true) : [];
            const hasHindiAvailable = hindiCandidates.length > 0;
            const hasAnimePaheAvailable = availabilityReady && avail['AnimePahe'] === true;
            const hasZoroAvailable = canUseZoroForEpisode;

            if (!isAniflixServer && !isAnimePaheRoute && !hasZoroAvailable && availabilityReady) {
                if (!resolvedEpId) { setLoading(true); return; }
                const manualHint = normalizeServerName(manualHindiServer);
                const preferredHindi =
                    (manualHint && avail[manualHint] === true && manualHint) ||
                    (routeServerHint && avail[routeServerHint] === true && routeServerHint) ||
                    hindiCandidates[0]?.name || null;
                if (prefersHindiRoute && hasHindiAvailable && preferredHindi) {
                    const hindiServer = getServers().find((srv) => srv.type === 'aniflix' && srv.name === preferredHindi);
                    if (hindiServer && selectedServer?.name !== hindiServer.name) {
                        setSelectedServer(hindiServer, id); setManualHindiServer(preferredHindi);
                        setDubLanguage('hindi'); setCurrentSubdub('hindi');
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: 'hindi', server: hindiServer.alias || hindiServer.name });
                        return;
                    }
                }
                if (hasAnimePaheAvailable && !failedFallbackRef.current?.has('AnimePahe')) {
                    const beruServer = getServers().find((srv) => srv.type === 'animepahe');
                    if (beruServer && selectedServer?.name !== beruServer.name) {
                        setSelectedServer(beruServer, id);
                        setDubLanguage(typeParam === 'dub' ? 'english' : 'sub');
                        setCurrentSubdub(typeParam === 'dub' ? 'dub' : 'sub');
                        setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: typeParam === 'dub' ? 'dub' : 'sub', server: beruServer.alias || beruServer.name });
                        return;
                    }
                }
            }

            if (!id) { setLoading(true); return; }

            // ── FIX: AnimePahe guard — use a stable key that doesn't include dubLanguage ──
            const animePaheLoadKey = `${id}:${epNum}:${typeParam}:${routeServerHint || 'none'}`;

            if (isAnimePaheRoute) {
                if (lastAnimePaheLoadRef.current === animePaheLoadKey) {
                    console.log(`[PlayerComponent] AnimePahe already active for ep${epNum}; skipping reload`);
                    setLoading(false);
                    return;
                }

                // Mark as loading this key BEFORE any async work to prevent re-entry
                lastAnimePaheLoadRef.current = animePaheLoadKey;

                if (!hasZoroAvailable && !hasAnimePaheAvailable && availabilityReady) {
                    setError(true); setLoading(false); return;
                }

                setError(false); setLoading(true); setIsPlayerReady(false);
                setSrc(null); setAniflixEmbedUrl(null);
                setAnimePaheEmbedUrl(null); setAnimePaheSources([]); setAnimePaheQuality(null);
                setShowQualityMenu(false); setAnimePaheDownloads([]); setAnimePaheIds(null);
                setCloudioMode(false);

                setPlayerMode('animepahe');
                // Let the route decide whether AnimePahe should load sub or dub.
                // Keeping dubLanguage out of this decision avoids a feedback loop
                // where the episode list mirrors the store back into the route.
                const wantsDubTrack = typeParam === 'dub';

                const loadAnimePahe = (buf) => {
                    const sources = buf.allSources || [];
                    const subSrcs = sortAnimePahePlayableSources(sources.filter((s) => !s.isDub && (s.streamUrl || s.embed)));
                    const dubSrcs = sortAnimePahePlayableSources(sources.filter((s) => s.isDub && (s.streamUrl || s.embed)));
                    const preferred = wantsDubTrack ? dubSrcs : subSrcs;
                    const fallback = wantsDubTrack ? subSrcs : dubSrcs;
                    const sorted = [...preferred, ...fallback];
                    const best = sorted[0] || null;
                    const embedUrl = best?.embed || buf.embed || null;
                    const playUrl = best?.streamUrl || best?.download || null;
                    const resolvedTrack = best?.isDub ? 'dub' : 'sub';

                    if (!playUrl && !embedUrl) {
                        console.warn(`[PlayerComponent][AnimePahe] No playable source for ep${epNum}`);
                        lastAnimePaheLoadRef.current = null; // allow retry
                        const zoroVisible =
                            serverAvailabilityRef.current['Anikai'] === true ||
                            serverAvailabilityRef.current['animekai'] === true ||
                            serverAvailabilityRef.current['Zoro'] === true;
                        if (zoroVisible && zoroServerConfig) {
                            setWatchRoute({
                                animeId: id,
                                epNum: String(epNum || 1),
                                epId: null,
                                type: 'dub',
                                server: zoroServerConfig.alias || zoroServerConfig.name || null,
                            });
                            setSelectedServer(zoroServerConfig, id); setDubLanguage('sub'); setCurrentSubdub('sub'); setPlayerMode('zoro');
                            return;
                        }
                        setError(true); setLoading(false);
                        return;
                    }

                    const resolvedIds = mergeAnimePaheIds(buf.ids, animePaheSourceHint?.ids);
                    setAnimePaheSources(sorted); setAnimePaheQuality(best);
                    setAnimePaheEmbedUrl(embedUrl); setAnimePaheDownloads(buf.downloads || []);
                    setAnimePaheIds(resolvedIds);
                    // ── FIX: Only set currentSubdub/dubLanguage if they actually changed ──
                    // Calling setDubLanguage unconditionally was causing re-renders → loop.
                    setCurrentSubdub(prev => prev !== resolvedTrack ? resolvedTrack : prev);
                    setDubLanguage(resolvedTrack === 'dub' ? 'english' : 'sub');
                    setSubtype(resolvedTrack, id);
                    if (animePaheServerConfig && (selectedServer?.type !== 'animepahe' || selectedServer?.name !== animePaheServerConfig?.name)) {
                        setSelectedServer(animePaheServerConfig, id);
                    }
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

                // Check buffer first (instant)
                const buffered = getBufferedAnimePahe(id, epNum);
                if (buffered?.available) {
                    console.log(`[PlayerComponent] ⚡ AnimePahe buffer HIT ep${epNum}`);
                    loadAnimePahe(buffered); return;
                }

                // Kick off prefetch if not already in flight
                const key = getPrefetchKey(id, epNum);
                if (!_animePahePrefetchPromises[key]) {
                    prefetchAnimePaheOnDemand(titles, parseInt(epNum), id, id, animePaheSourceHint);
                }
                await (_animePahePrefetchPromises[key] || Promise.resolve(null));
                const nowBuffered = getBufferedAnimePahe(id, epNum);
                if (nowBuffered?.available) {
                    console.log(`[PlayerComponent] ⚡ AnimePahe buffer HIT (post-await) ep${epNum}`);
                    loadAnimePahe(nowBuffered); return;
                }

                // AnimePahe unavailable — fall through to Zoro
                console.warn(`[PlayerComponent] AnimePahe unavailable for ep${epNum}, falling back to Zoro`);
                lastAnimePaheLoadRef.current = null; // reset so Zoro path isn't blocked
                setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                // fall through to Zoro below
            }

            // ── Aniflix path ────────────────────────────────────────────────────
            if (isAniflixServer) {
                const autoKey = `${id}:${epNum}:${serverName}`;
                if (autoSwitchedRef.current === autoKey) {
                    console.log(`[PlayerComponent] fetchSources skipped — auto-switch already handled ${serverName} ep${epNum}`);
                    return;
                }

                setError(false); setLoading(true); setIsPlayerReady(false);
                setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
                setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
                setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);

                setPlayerMode('aniflix');
                const allServers = getServers();
                const activeSrv = allServers.find(s => s.name === serverName);
                const srvAlias = activeSrv?.alias || serverName || 'Bellion';

                // Check buffer first
                const buffered = getBufferedEmbed(id, epNum, serverName);
                if (buffered) {
                    console.log(`[PlayerComponent] ⚡ Buffer HIT for ${serverName} ep${epNum}`);
                    setAniflixEmbedUrl(buffered); setAniflixServerName(serverName);
                    setCurrentSubdub('hindi'); setIsPlayerReady(true);
                    useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: null, isAniflix: true } });
                    saveIframeHistory(srvAlias); setLoading(false); return;
                }

                // Await in-flight prefetch
                try {
                    const key = getPrefetchKey(id, epNum);
                    const json = await (_prefetchPromises[key] || Promise.resolve(null));
                    if (json?.match) { aniflixMatchRef.current = json.match; setAniflixMatch(json.match); }
                    const nowBuffered = getBufferedEmbed(id, epNum, serverName);
                    if (nowBuffered) {
                        setAniflixEmbedUrl(nowBuffered); setAniflixServerName(serverName);
                        setCurrentSubdub('hindi'); setIsPlayerReady(true);
                        useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: null, isAniflix: true } });
                        saveIframeHistory(srvAlias); setLoading(false); return;
                    }
                    if (prefersHindiRoute && !isManualHindiSelected) {
                        const fallbackHindi = allServers.find((srv) => srv.type === 'aniflix' && srv.name !== serverName && avail[srv.name] === true);
                        if (fallbackHindi) { setSelectedServer(fallbackHindi, id); setLoading(false); return; }
                        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null); setAniflixServerName(null);
                    }
                    console.warn(`[PlayerComponent] Prefetch done but ${serverName} unavailable. Falling through to Zoro.`);
                } catch (e) { console.error(`[PlayerComponent] Prefetch await error:`, e); }

                // Absolute fallback — resolveSource
                const resolutionKey = `${id}-${epNum}-${serverName}-hindi-${resolvedEpId}`;
                if (lastResolvedRef.current === resolutionKey) { setLoading(false); return; }
                lastResolvedRef.current = resolutionKey;

                try {
                    const result = await resolveSource({
                        zoroEpisodeId: resolvedEpId || null, aniflixMatch: aniflixMatchRef.current,
                        episodeNumber: parseInt(epNum), language: 'hindi', server: serverName, quality: 'hd-2',
                    });
                    if (result?.type === 'cloudio-hls' && result.src) {
                        setPlayerMode('zoro'); setSrc(result.src); setSubtitles([]); setThumbnails([]);
                        setSkipTimes([]); setCurrentSubdub('dub'); setCloudioMode(true);
                        useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: result.src, isAniflix: false, download: result.downloadUrl || null, skiptimes: [] } });
                        saveIframeHistory(srvAlias); setLoading(false); return;
                    }
                    if (result?.type === 'aniflix' && result.embedUrl) {
                        setPlayerMode('aniflix'); setAniflixEmbedUrl(result.embedUrl); setAniflixServerName(result.serverName);
                        setCurrentSubdub('dub'); setIsPlayerReady(true);
                        useNowPlaying.setState({ nowPlaying: { epId: epId || null, provider: srvAlias, epNum: epNum || null, subtype: 'hindi', src: null, isAniflix: true } });
                        saveIframeHistory(srvAlias); setLoading(false); return;
                    }
                    if (prefersHindiRoute) {
                        const fallbackHindi = allServers.find((srv) => srv.type === 'aniflix' && srv.name !== serverName && avail[srv.name] === true);
                        if (fallbackHindi) { setSelectedServer(fallbackHindi, id); setLoading(false); return; }
                        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null); setAniflixServerName(null);
                    }
                } catch (err) {
                    console.error(`[PlayerComponent] Error resolving ${serverName}:`, err);
                    if (prefersHindiRoute) {
                        const fallbackHindi = allServers.find((srv) => srv.type === 'aniflix' && srv.name !== serverName && avail[srv.name] === true);
                        if (fallbackHindi) { setSelectedServer(fallbackHindi, id); setLoading(false); return; }
                        setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null); setAniflixServerName(null);
                    }
                }
            }

            if (prefersHindiRoute) {
                setSelectedServer(null, id); setDubLanguage('sub'); setCurrentSubdub('sub');
            }

            // ── Zoro path ───────────────────────────────────────────────────────
            if (!canUseZoroForEpisode) {
                console.warn(`[PlayerComponent] Zoro unavailable for ep${epNum}`);
                setError(true); setLoading(false); return;
            }

            // Reset state for Zoro
            lastAnimePaheLoadRef.current = null; // clear so switching back to Beru works
            setError(false); setLoading(true); setIsPlayerReady(false);
            setSrc(null); setAniflixEmbedUrl(null); setAnimePaheEmbedUrl(null);
            setAnimePaheSources([]); setAnimePaheQuality(null); setShowQualityMenu(false);
            setAnimePaheDownloads([]); setAnimePaheIds(null); setCloudioMode(false);
            setPlayerMode('zoro');

            const zoroTitles = [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);
            lastResolvedRef.current = null; // reset so Zoro always attempts fresh resolution
            const tryZoro = async (category) => {
                const zoroResKey = `${id}-${epNum}-Zoro-${category}-${resolvedEpId}`;
                // Only skip if we already have a live src from this exact key
                if (lastResolvedRef.current === zoroResKey && src) return null;
                lastResolvedRef.current = zoroResKey;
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

            let zoroResult = await tryZoro(typeParam === 'dub' ? 'dub' : 'sub');
            if (!zoroResult && typeParam === 'dub') zoroResult = await tryZoro('sub');
            if (!zoroResult) zoroResult = await tryZoro(typeParam === 'dub' ? 'sub' : 'dub');

            if (zoroResult) {
                const { url: sources, response, category: usedCategory } = zoroResult;
                const download = response?.download;
                const subtitlesArray = response.tracks || response.subtitles || [];
                const reFormSubtitles = subtitlesArray.map((i) => ({
                    src: i?.file || i?.url, label: i?.label || i?.lang,
                    kind: i?.kind || (i?.lang?.toLowerCase() === "thumbnails" ? "thumbnails" : "subtitles"),
                    default: i?.default || (i?.lang === "English"),
                }));
                let skiptime = [];
                if (response?.intro?.end > 0) skiptime.push({ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' });
                if (response?.outro?.end > 0) skiptime.push({ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' });
                // ── Build quality variants for Bellion quality menu ──
                const qualitySources = (response.sources || []).filter(s => s?.url).map(s => ({ quality: s.quality || 'auto', url: s.url }));
                setSrc(sources); setCurrentSubdub(usedCategory);
                setSubtitles(reFormSubtitles.filter(s => s.kind !== 'thumbnails'));
                setThumbnails(reFormSubtitles.filter(s => s.kind === 'thumbnails'));
                setSkipTimes(skiptime); setZoroDownloadUrl(download || null);
                setZoroSources(qualitySources);
                lastZoroKeyRef.current = response?._zoroKey || null;
                zoroRetryRef.current = 0;
                useNowPlaying.setState({
                    nowPlaying: { download: download || null, skiptimes: skiptime, epId: epId || null, provider: 'Bellion', epNum: epNum || null, subtype: usedCategory, src: sources, isAniflix: false },
                });
                saveIframeHistory('Bellion');
                setLoading(false); return;
            }

            // Zoro exhausted — try AnimePahe fallback
            if (!isAnimePaheServer) {
                const beruServer = getServers().find((s) => s.type === 'animepahe');
                if (beruServer && avail['AnimePahe'] === true) {
                    import('sonner').then(({ toast }) => toast.error('Zoro unavailable. Auto-switching to AnimePahe', { duration: 3000, id: 'zoro-failover' }));
                    setSelectedServer(beruServer, id);
                    setDubLanguage(currentSubdub === 'dub' ? 'english' : 'sub');
                    setWatchRoute({ animeId: id, epNum: String(epNum || 1), epId: null, type: currentSubdub === 'dub' ? 'dub' : 'sub', server: beruServer.alias || beruServer.name });
                    return;
                }
            }

            console.error(`[PlayerComponent] All sources exhausted for ep${epNum}`);
            setError(true); setLoading(false);
            useNowPlaying.setState({ nowPlaying: { download: null, skiptimes: [], epId: epId || null, provider: 'Bellion', epNum: epNum || null, subtype: subdub || null } });
        };

        fetchSources();
        // ── FIX: Minimal, stable dep list — no serverAvailabilityKey ──
        // serverAvailability changes are read via refs (serverAvailabilityRef)
        // to avoid triggering re-runs when we SET them inside fetchSources.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, epNum, selectedServer?.type, selectedServer?.name, resolvedEpId, prefetchDone,
        routeTypeParam, routeServerHint, bundleEpisode, canUseZoroForEpisode,
        isAniflixServer, isAnimePaheServer, serverName, epId, manualHindiServer,
        // animePaheSourceHint?.links?.join(',')
    ]);

    useEffect(() => {
        if (!Array.isArray(episodeData) || !epNum) return;
        const currentNum = Number.parseInt(epNum, 10);
        const previousep = normalizeEpisode(episodeData.find((e) => getEpisodeNumber(e) === currentNum - 1));
        const nextep = normalizeEpisode(episodeData.find((e) => getEpisodeNumber(e) === currentNum + 1));
        const currentep = normalizeEpisode(episodeData.find((e) => getEpisodeNumber(e) === currentNum));
        setGroupedEp({ previousep, currentep, nextep });
    }, [episodeData, epId, provider, epNum, subdub]);

    // ── Bellion quality overlay (outside Vidstack, positioned over the player) ──
    const BellionOverlay = useMemo(() => {
        if (playerMode !== 'zoro' || !src || cloudioMode) return null;
        return (
            <div className="absolute top-2 left-2 z-10 flex items-center gap-2 pointer-events-auto">
                {/* Quality selector */}
                {zoroSources.length > 1 && (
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
                            <span>{zoroSources.find(s => s.url === src)?.quality || 'Quality'}</span>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-3 h-3 transition-transform ${showZoroQualityMenu ? 'rotate-180' : ''}`}>
                                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z" clipRule="evenodd" />
                            </svg>
                        </button>
                        {showZoroQualityMenu && (
                            <div
                                className="absolute top-full left-0 mt-1 min-w-[120px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)] z-30"
                                style={{ background: 'rgba(10,10,14,0.95)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}
                            >
                                {zoroSources.map((s, i) => (
                                    <button
                                        key={`zq-${i}`}
                                        onClick={() => { setSrc(s.url); setShowZoroQualityMenu(false); }}
                                        className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                                    >
                                        <span>{s.quality}</span>
                                        {s.url === src && (
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-red-400 flex-shrink-0">
                                                <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143z" clipRule="evenodd" />
                                            </svg>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {/* Download */}
                {zoroDownloadUrl && (
                    <a
                        href={zoroDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer no-underline"
                        style={{ background: 'rgba(59,130,246,0.2)', borderColor: 'rgba(59,130,246,0.4)' }}
                        title="Download"
                    >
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

    const shouldBlockControlledPlayback = Boolean(
        watchSession.blocked &&
        watchSession.controlled &&
        (
            (playerMode === 'zoro' && src) ||
            (playerMode === 'animepahe' && animePaheHasDirectSource)
        )
    );

    if (shouldBlockControlledPlayback) {
        return (
            <div className='relative z-20 overflow-visible xl:w-[99%]' id="player-container">
                <div className="relative w-full aspect-video rounded-[8px] overflow-hidden border border-white/10 bg-[#060608]">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(244,211,94,0.16),transparent_42%),linear-gradient(180deg,rgba(255,255,255,0.03),transparent_45%)]" />
                    <div className="relative flex h-full w-full items-center justify-center p-4 sm:p-6">
                        <EconomyWatchBanner
                            className="w-full max-w-2xl"
                            isGuest={!user}
                            isControlled={true}
                            blocked
                            blockReason={watchSession.blockedReason || 'points_exhausted'}
                            sourceLabel={selectedServer?.alias || selectedServer?.name || null}
                            sourceType={selectedServer?.type || null}
                        />
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className='relative z-20 overflow-visible xl:w-[99%]' id="player-container">
            <div>
                <div className="relative w-full aspect-video rounded-[8px] overflow-visible">

                    {/* ── Bellion (Zoro) Vidstack player ──────────────────────────── */}
                    {!error && playerMode === 'zoro' && src && (
                        <div className="h-full w-full relative">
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
                                onPlaybackError={handleZoroPlaybackError}
                            />
                            {/* Bellion quality + download overlay */}
                            {BellionOverlay}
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

                    {/* ── AnimePahe (Beru) direct player ─────────────────────────── */}
                    {!error && playerMode === 'animepahe' && !loading && animePaheHasDirectSource && (
                        <div className="h-full w-full relative overflow-visible rounded-[8px]">
                            <BeruPlayer
                                variant={preferredBeruPlayerUI}
                                id={id}
                                dataInfo={data}
                                title={currentEpisodeTitle || `Episode ${epNum}`}
                                poster={thumbnail}
                                groupedEp={groupedEp}
                                session={session}
                                savedep={savedep}
                                track={currentSubdub === 'dub' ? 'dub' : 'sub'}
                                sources={animePaheSources}
                                downloads={animePaheDownloads}
                                skiptimes={skiptimes || []}
                                onTrackChange={syncAnimePaheTrack}
                                onReady={() => setIsPlayerReady(true)}
                                onEnded={handleBeruEpisodeComplete}
                                onPlaybackError={() => setError(true)}
                            />
                        </div>
                    )}

                    {/* ── AnimePahe iframe fallback + quality/download overlay ───── */}
                    {!error && playerMode === 'animepahe' && !loading && !animePaheHasDirectSource && animePaheEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe
                                key={animePaheEmbedUrl}
                                src={animePaheEmbedUrl}
                                className="w-full h-full border-0"
                                allowFullScreen
                                allow="autoplay; fullscreen; picture-in-picture"
                                title={`Episode ${epNum} - Beru`}
                                onLoad={() => setIsPlayerReady(true)}
                            />
                            {/* Quality + Download overlays — top left */}
                            <div className="absolute top-2 left-2 z-20 flex items-center gap-2">
                                {/* Quality selector */}
                                {animePaheSources.length > 0 && (
                                    <div className="relative">
                                        <button
                                            onClick={() => setShowQualityMenu(v => !v)}
                                            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold text-white backdrop-blur-sm border transition-all hover:opacity-90 active:scale-95 select-none cursor-pointer"
                                            style={{ background: 'rgba(34,197,94,0.2)', borderColor: 'rgba(34,197,94,0.4)' }}
                                        >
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
                                            <div
                                                className="absolute top-full left-0 mt-1 min-w-[130px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
                                                style={{ background: 'rgba(10,10,14,0.9)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}
                                            >
                                                {animePaheSources.filter(s => !s.isDub).length > 0 && (
                                                    <>
                                                        <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30">Sub</div>
                                                        {animePaheSources.filter(s => !s.isDub).map((src, i) => (
                                                            <button key={`sub-${src.resolution}-${i}`}
                                                                onClick={() => { setAnimePaheQuality(src); setAnimePaheEmbedUrl(src.embed); setShowQualityMenu(false); }}
                                                                className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                                                            >
                                                                <span>{src.resolution}p</span>
                                                                {animePaheQuality?.embed === src.embed && (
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
                                                        {animePaheSources.filter(s => s.isDub).map((src, i) => (
                                                            <button key={`dub-${src.resolution}-${i}`}
                                                                onClick={() => { setAnimePaheQuality(src); setAnimePaheEmbedUrl(src.embed); setShowQualityMenu(false); }}
                                                                className="w-full text-left px-3 py-2 text-[12px] font-medium text-white/80 hover:bg-white/10 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                                                            >
                                                                <span>{src.resolution}p · Dub</span>
                                                                {animePaheQuality?.embed === src.embed && (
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
                                {/* Download */}
                                <DownloadMenu downloads={animePaheDownloads} sources={animePaheSources} />
                            </div>
                        </div>
                    )}

                    {/* ── Aniflix iframe embed ────────────────────────────────────── */}
                    {!error && playerMode === 'aniflix' && !loading && aniflixEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe
                                key={aniflixEmbedUrl}
                                src={aniflixEmbedUrl}
                                className="w-full h-full border-0"
                                allowFullScreen
                                allow="autoplay; fullscreen; picture-in-picture"
                                title={`Episode ${epNum} - Hindi Dub (${aniflixServerName})`}
                                onLoad={() => { aniflixReadyRef.current = true; clearAniflixIframeTimeout(); setIsPlayerReady(true); }}
                                onError={handleAniflixIframeFailure}
                            />
                            <div
                                className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border pointer-events-none"
                                style={{ background: `${activeServerTheme}33`, borderColor: `${activeServerTheme}55` }}
                            >
                                {aniflixServerName} · Hindi Dub
                            </div>
                        </div>
                    )}

                    {/* ── Loading / Error overlay ─────────────────────────────────── */}
                    <AnimatePresence>
                        {(error || showBuffer) && (
                            <motion.div
                                initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}
                                className="absolute inset-0 z-20 h-full w-full flex items-center justify-center rounded-[8px] overflow-hidden"
                            >
                                {thumbnail && (
                                    <div
                                        className="absolute inset-0 bg-cover bg-center transition-all duration-700"
                                        style={{ backgroundImage: `url(${thumbnail})`, filter: error ? 'blur(20px) brightness(0.5)' : 'blur(10px) brightness(0.7)' }}
                                    />
                                )}
                                {error ? (
                                    <div className='relative z-30 flex h-full w-full items-center justify-center px-4 py-5'>
                                        <div className="w-[min(92vw,30rem)] space-y-4 rounded-[24px] border border-white/15 bg-black/55 p-5 text-center shadow-[0_18px_45px_rgba(0,0,0,0.45)] backdrop-blur-lg sm:max-w-md sm:space-y-5 sm:rounded-[28px] sm:p-8">
                                            <div className="flex justify-center">
                                                <div className="rounded-full bg-red-500/20 p-3 sm:p-4">
                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-8 w-8 text-red-500 sm:h-10 sm:w-10">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                                                    </svg>
                                                </div>
                                            </div>
                                            <h2 className="text-[1.35rem] font-bold tracking-tight text-white sm:text-2xl">Stream Unavailable</h2>
                                            <p className="mx-auto max-w-[28ch] text-sm leading-relaxed text-white/70 sm:text-base">This episode is unavailable on the current server. Please try switching to a different server.</p>
                                            <div className="pt-3 sm:pt-4">
                                                <button onClick={() => window.location.reload()} className="w-full rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition-all hover:bg-white/90 active:scale-95 sm:w-auto">
                                                    Refresh Page
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="relative z-30 flex w-full max-w-[min(92vw,30rem)] flex-col items-center gap-5 px-4 text-center sm:gap-6 sm:px-6">
                                        <div className="relative">
                                            <BrandSpinner size={96} accentColor={activeServerTheme} logoScale={0.18} ringWidth={4} label={loadingMessage} />
                                        </div>
                                        <div className="space-y-2">
                                            <p className="text-[1.1rem] font-semibold text-white sm:text-lg">
                                                {loadingMessage}
                                            </p>
                                            {currentEpisodeTitle && <p className="mx-auto max-w-[24ch] break-words text-sm leading-snug text-white/60 sm:text-base">{currentEpisodeTitle}</p>}
                                        </div>
                                        <div className="flex w-full items-center justify-center gap-2 px-2">
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 flex-shrink-0" style={{ color: activeServerTheme }}>
                                                <path d="M12 2a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7ZM9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1Zm0-2h6v-1H9v1Z" />
                                            </svg>
                                            <p className="max-w-[24ch] text-center text-[11px] italic leading-snug text-white/50 sm:text-xs">{randomTip}</p>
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
