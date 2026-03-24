"use client"
import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { resolveSource } from '@/actions/source';
import Player from './VidstackPlayer/player';
import BeruPlayer from './BeruPlayer';
import { Spinner } from '@vidstack/react';
import { toast } from 'sonner';
import { useTitle, useNowPlaying, useDataInfo, useServerConfig, useSettings, useServerAvailability, useWatchRoute, useEpisodeBundleStore, useSubtype } from '../../lib/store';
import { useAuth } from '@/components/providers/AuthContext';
import useVideoProgressSave from '@/utils/VideoProgressSave';
import { getServers, getMyServerAlias } from '@/utils/serverConfig';
import { updateEp } from '@/lib/EpHistoryfunctions';
import { buildWatchUrl, normalizeServerName, normalizeWatchType, parseWatchRoute } from '@/utils/watchUrl';
import { getBundleEpisode, buildServerAvailability } from '@/lib/episodeBundleClient';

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

// â”€â”€ Server buffer: holds prefetched embed URLs per server â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Shape: { Filemoon: { available: true, embedUrl: '...' }, Cloudio: { available: false }, ... }
const _serverBuffer = {};
// AnimePahe buffer: { `${animeId}:${epNum}`: { available, embed, downloadUrl, resolution, allSources } }
const _animePaheBuffer = {};
// Per-(animeId+epNum) prefetch promise â€” avoid duplicate fetches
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
            value.extraLarge ||
            value.large ||
            value.medium ||
            value.original ||
            value.preview ||
            value.thumbnail ||
            value.url ||
            value.src ||
            value.path ||
            value.file ||
            null;
        if (candidate) return normalizeImageSource(candidate);
        if (value.image) return normalizeImageSource(value.image);
        if (value.img) return normalizeImageSource(value.img);
    }
    return null;
}

function getEpisodeNumber(episode) {
    const num = Number(
        episode?.number ??
        episode?.episode ??
        episode?.ep ??
        episode?.episodeNumber ??
        episode?.ep_no ??
        episode?.epNo ??
        episode?.epNum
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
            title.en ||
            title['x-jat'] ||
            title.english ||
            title.romaji ||
            title.ja ||
            title.jp ||
            title.native ||
            title.userPreferred ||
            title.title ||
            title.name ||
            null;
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
    const direct =
        entry?.id ||
        entry?.episodeId ||
        entry?.zoro_episode_id ||
        entry?.zoroEpisodeId ||
        entry?.zoroId ||
        null;
    if (direct) return direct;

    const serverLists = [
        ...(entry?.servers?.jap || []),
        ...(entry?.servers?.eng || []),
    ];
    for (const srv of serverLists) {
        const canonical = normalizeServerName(srv?.server_name || srv?.server_alias || srv?.name);
        if (canonical === "Zoro" && srv?.link) return srv.link;
    }
    return null;
}

function extractAnimePaheSourceHint(entry) {
    if (!entry) return null;

    const hintedLinks = Array.isArray(entry?.animepahe_links)
        ? entry.animepahe_links.filter(Boolean)
        : [];
    const ids = entry?.animepahe_ids || (entry?.animepahe_mal_id ? { mal_id: entry.animepahe_mal_id } : null);

    if (hintedLinks.length > 0) {
        return {
            links: hintedLinks,
            ids,
            malId: ids?.mal_id || null,
        };
    }

    const serverLists = [
        ...(entry?.servers?.eng || []),
        ...(entry?.servers?.jap || []),
    ];
    const links = [];
    const seen = new Set();

    for (const srv of serverLists) {
        const canonical = normalizeServerName(srv?.server_name || srv?.server_alias || srv?.name);
        if (canonical === "AnimePahe" && srv?.link) {
            const raw = String(srv.link);
            if (raw.includes('session=') && raw.includes('ep=')) {
                if (!seen.has(raw)) {
                    seen.add(raw);
                    links.push(raw);
                }
            }
        }
    }
    if (links.length === 0 && !ids) return null;

    return {
        links,
        ids,
        malId: ids?.mal_id || null,
    };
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
        merged[key] =
            primaryValue !== null && primaryValue !== undefined && primaryValue !== ''
                ? primaryValue
                : fallbackValue ?? null;
    }

    return merged;
}

function inferAnimePaheMediaType(url) {
    if (!url) return 'video/mp4';
    return /\.m3u8($|\?)/i.test(url) ? 'application/x-mpegurl' : 'video/mp4';
}

function getAnimePahePreferredDirect(entry) {
    return entry?.mp4 || entry?.streamUrl || entry?.download || entry?.link || null;
}

function getAnimePaheSourcePriority(entry) {
    const direct = getAnimePahePreferredDirect(entry);
    let score = 0;

    if (entry?.mp4) score += 200;
    if (entry?.streamUrl) score += 120;
    if (entry?.download) score += 60;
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
    if (!entry?.streamUrl && !entry?.embed && !entry?.download) return;

    const key = [
        entry?.isDub === true ? 'dub' : 'sub',
        entry?.resolution || '',
        entry?.fanSub || entry?.fansub || '',
    ].join('|');

    const existing = map.get(key);
    if (!existing) {
        map.set(key, entry);
        return;
    }

    const preferNext = getAnimePaheSourcePriority(entry) > getAnimePaheSourcePriority(existing);
    const preferred = preferNext ? entry : existing;
    const fallback = preferNext ? existing : entry;
    const preferredDirect = getAnimePahePreferredDirect(preferred);
    const fallbackDirect = getAnimePahePreferredDirect(fallback);

    map.set(key, {
        ...existing,
        ...entry,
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
        const streamUrl = source?.mp4 || source?.download || source?.proxiedUrl || source?.url || source?.src || null;
        return {
            embed: source?.embed || null,
            proxiedUrl: source?.proxiedUrl || null,
            url: source?.url || source?.src || source?.proxiedUrl || null,
            streamUrl,
            mp4: source?.mp4 || source?.download || source?.link || null,
            resolution: source?.resolution || null,
            isDub: forcedDub === null ? source?.isDub === true : forcedDub,
            fanSub: source?.fanSub || source?.fansub || null,
            download: source?.download || source?.link || source?.mp4 || null,
            type: source?.type || inferAnimePaheMediaType(streamUrl || source?.embed || null),
        };
    };
    const groupedSources = [
        ...(Array.isArray(json?.sources?.jap)
            ? json.sources.jap.map((source) => normalizeSource(source, false))
            : []),
        ...(Array.isArray(json?.sources?.eng)
            ? json.sources.eng.map((source) => normalizeSource(source, true))
            : []),
    ];
    const groupedMp4Sources = [
        ...(Array.isArray(json?.mp4?.jap)
            ? json.mp4.jap.map((source) => normalizeSource({
                ...source,
                mp4: source?.mp4 || null,
                download: source?.mp4 || null,
            }, false))
            : []),
        ...(Array.isArray(json?.mp4?.eng)
            ? json.mp4.eng.map((source) => normalizeSource({
                ...source,
                mp4: source?.mp4 || null,
                download: source?.mp4 || null,
            }, true))
            : []),
    ];
    const flatSources = Array.isArray(json?.allSources)
        ? json.allSources.map((source) => normalizeSource(source, source?.isDub === true))
        : [];
    const normalizeDownload = (download, forcedDub = null) => {
        const isDub = forcedDub === null ? download?.isDub === true : forcedDub;
        const streamUrl = download?.mp4 || download?.download || download?.link || null;
        return {
        name: download?.name || null,
        quality: download?.quality || null,
        resolution: download?.resolution || null,
        filesize: download?.filesize || null,
        isDub,
        language: isDub ? 'eng' : 'jap',
        fansub: download?.fanSub || download?.fansub || null,
        fanSub: download?.fanSub || download?.fansub || null,
        pahe: download?.pahe || null,
        download: download?.download || download?.link || download?.mp4 || null,
        link: download?.download || download?.link || download?.mp4 || null,
        embed: download?.embed || null,
        mp4: download?.mp4 || download?.download || download?.link || null,
        streamUrl,
        type: inferAnimePaheMediaType(streamUrl),
        };
    };
    const groupedDownloads = [
        ...(Array.isArray(json?.downloads?.jap)
            ? json.downloads.jap.map((download) => normalizeDownload(download, false))
            : []),
        ...(Array.isArray(json?.downloads?.eng)
            ? json.downloads.eng.map((download) => normalizeDownload(download, true))
            : []),
    ];
    const flatDownloadsInput = Array.isArray(json?.downloads)
        ? json.downloads.map((download) => normalizeDownload(download, download?.isDub === true))
        : [];
    const normalizedDownloads = flatDownloadsInput.length > 0 ? flatDownloadsInput : groupedDownloads;
    const flatDownloads = normalizedDownloads.length > 0
        ? normalizedDownloads.sort((a, b) => (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0))
        : [];
    const mergedSourceMap = new Map();
    for (const source of [...groupedMp4Sources, ...(flatSources.length > 0 ? flatSources : groupedSources)]) {
        mergeAnimePaheSourceEntry(mergedSourceMap, source);
    }
    for (const download of flatDownloads) {
        mergeAnimePaheSourceEntry(mergedSourceMap, {
            embed: download?.embed || null,
            resolution: download?.resolution || null,
            isDub: download?.isDub === true,
            fanSub: download?.fanSub || download?.fansub || null,
            download: download?.download || download?.link || null,
            mp4: download?.mp4 || download?.download || download?.link || null,
            streamUrl: download?.streamUrl || download?.mp4 || download?.download || download?.link || null,
            type: download?.type || inferAnimePaheMediaType(download?.streamUrl || download?.mp4 || download?.download || null),
        });
    }
    const allSources = [...mergedSourceMap.values()]
        .filter((source) => source?.streamUrl || source?.embed || source?.download)
        .sort((a, b) => {
            const scoreDelta = getAnimePaheSourcePriority(b) - getAnimePaheSourcePriority(a);
            if (scoreDelta !== 0) return scoreDelta;
            return (parseInt(b.resolution, 10) || 0) - (parseInt(a.resolution, 10) || 0);
        });
    const fallbackDownloads = flatDownloads.length > 0
        ? flatDownloads
        : allSources
            .filter((source) => source?.download || source?.streamUrl)
            .map((source) => ({
                isDub: source.isDub === true,
                resolution: source.resolution || null,
                fansub: source.fanSub || null,
                fanSub: source.fanSub || null,
                download: source.download || source.streamUrl || null,
                link: source.download || source.streamUrl || null,
                embed: source.embed || null,
                language: source.isDub === true ? 'eng' : 'jap',
                mp4: source.mp4 || source.download || source.streamUrl || null,
                streamUrl: source.streamUrl || source.download || null,
                type: source.type || inferAnimePaheMediaType(source.streamUrl || source.download || null),
            }));
    const bestSub = allSources.find((source) => source.isDub !== true && (source.streamUrl || source.embed)) || null;
    const bestDub = allSources.find((source) => source.isDub === true && (source.streamUrl || source.embed)) || null;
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

/**
 * Fire-and-forget parallel prefetch for all Aniflix servers.
 * Fills _serverBuffer[key] as each server resolves.
 * Returns the promise so callers can await the first available server.
 */
function prefetchAllServers(titles, epNum, animeId) {
    const key = getPrefetchKey(animeId, epNum);
    if (_prefetchPromises[key]) return _prefetchPromises[key];

    const params = new URLSearchParams();
    // For aniflix-only anime (id starts with 'a'), use aid for a direct lookup â€” faster & exact
    const isAniflixOnly = typeof animeId === 'string' && animeId.startsWith('a') && !isNaN(animeId.slice(1));
    if (isAniflixOnly) {
        params.set('aid', animeId.slice(1));
    } else {
        titles.filter(Boolean).forEach(t => params.append('titles[]', t));
        if (!isNaN(Number(animeId))) {
            params.set('anilistId', String(animeId));
        }
    }
    params.set('ep', String(epNum));

    const promise = fetch(`/api/aniflix/prefetch?${params.toString()}`)
        .then(r => r.ok ? r.json() : null)
        .then(json => {
            if (!json) {
                console.warn('[PlayerComponent][Prefetch] API returned no data');
                delete _prefetchPromises[key];
                return null;
            }
            if (!json?.match) {
                // Do not pin a "no match" result forever; allow retry on next interaction.
                console.warn(`[PlayerComponent][Prefetch] No Aniflix match for ep${epNum}; will retry later`);
                _serverBuffer[key] = {};
                delete _prefetchPromises[key];
                return json;
            }
            console.log(`[PlayerComponent][Prefetch] Results for ep${epNum}:`, json.results);
            console.log(`[PlayerComponent][Prefetch] Available servers: [${json.availableServers?.join(', ')}]`);
            console.log(`[PlayerComponent][Prefetch] First available: ${json.firstAvailable}`);
            _serverBuffer[key] = json.results || {};
            return json;
        })
        .catch(e => {
            console.error('[PlayerComponent][Prefetch] fetch error:', e);
            delete _prefetchPromises[key];
            return null;
        });

    _prefetchPromises[key] = promise;
    return promise;
}

/**
 * Get buffered embed URL for a specific server+episode.
 * Returns null if not yet fetched or not available.
 */
function getBufferedEmbed(animeId, epNum, serverName) {
    const key = getPrefetchKey(animeId, epNum);
    const buf = _serverBuffer[key];
    if (!buf) return null;
    const entry = buf[serverName];
    if (!entry?.available) return null;
    return entry.embedUrl || null;
}

/**
 * Fire-and-forget prefetch for AnimePahe (Beru).
 * Fills _animePaheBuffer[key] when resolved.
 */
function buildAnimePaheBufferEntry(normalized) {
    if (!normalized?.available || (!normalized.embed && normalized.allSources.length === 0)) {
        return { available: false, checkedAt: Date.now() };
    }

    return {
        available: true,
        checkedAt: Date.now(),
        link: normalized.link || null,
        embed: normalized.embed || null,
        downloadUrl: normalized.downloadUrl || null,
        resolution: normalized.resolution || '720',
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
    if (buffered?.available) {
        return Promise.resolve(_animePaheBuffer[key]);
    }
    if (buffered?.checkedAt && (Date.now() - buffered.checkedAt) < ANIMEPAHE_RETRY_COOLDOWN_MS) {
        return Promise.resolve(buffered);
    }

    const params = new URLSearchParams();
    params.set('episode', String(epNum));
    if (anilistId) params.set('anilistId', String(anilistId));
    dedupedLinks.forEach((link) => params.append('animepaheLink[]', link));

    const promise = fetch(`/api/anime/sources?${params.toString()}`)
        .then((response) => response.ok ? response.json() : null)
        .then((json) => {
            const normalized = normalizeAnimePahePrefetchPayload(json);
            const bufferEntry = buildAnimePaheBufferEntry(normalized);
            _animePaheBuffer[key] = bufferEntry;
            return bufferEntry.available ? bufferEntry : normalized;
        })
        .catch((error) => {
            console.error('[PlayerComponent][AnimePahe] source fetch error:', error);
            _animePaheBuffer[key] = { available: false, checkedAt: Date.now() };
            return null;
        })
        .finally(() => {
            delete _animePahePrefetchPromises[key];
        });

    _animePahePrefetchPromises[key] = promise;
    return promise;
}

/*
function prefetchAnimePahe(_titles, epNum, animeId, anilistId = null, sourceHint = null) {
    const titles = [...new Set((_titles || []).filter(Boolean))];
    const links = Array.isArray(sourceHint?.links)
        ? [...new Set(sourceHint.links.filter(Boolean))]
        : [];
    if (links.length > 0) {
        return fetchAnimePaheFromSourceApi(epNum, animeId, anilistId, links);
    }
    if (titles.length === 0) {
        return Promise.resolve(null);
    }

    const key = getPrefetchKey(animeId, epNum);
    if (_animePahePrefetchPromises[key]) return _animePahePrefetchPromises[key];
    if (_animePaheBuffer[key]?.available) {
        return Promise.resolve(_animePaheBuffer[key]);
    }

    const params = new URLSearchParams();
    params.set('ep', String(epNum));
    if (anilistId) params.set('anilistId', String(anilistId));
    titles.forEach((title) => params.append('titles[]', title));

    const promise = fetch(`/api/animepahe/prefetch?${params.toString()}`)
        .then((response) => response.ok ? response.json() : null)
        .then((json) => {
            const normalized = normalizeAnimePahePrefetchPayload(json);
            const bufferEntry = buildAnimePaheBufferEntry(normalized);
            _animePaheBuffer[key] = bufferEntry;
                console.log(`[PlayerComponent][AnimePahe] âœ“ ep${epNum} available â†’ ${json.src.slice(0, 60)}...`);
            } else {
                _animePaheBuffer[key] = { available: false };
                console.log(`[PlayerComponent][AnimePahe] âœ— ep${epNum} not available`);
            }
            return json;
        })
        .catch(e => {
            console.error('[PlayerComponent][AnimePahe] prefetch error:', e);
            _animePaheBuffer[key] = { available: false };
            return null;
        });

    _animePahePrefetchPromises[key] = promise;
    return promise;
}
*/

function prefetchAnimePaheViaLibrary(_titles, epNum, animeId, anilistId = null) {
    const titles = [...new Set((_titles || []).filter(Boolean))];
    if (titles.length === 0) {
        return Promise.resolve(null);
    }

    const key = getPrefetchKey(animeId, epNum);
    if (_animePahePrefetchPromises[key]) return _animePahePrefetchPromises[key];
    const buffered = _animePaheBuffer[key] || null;
    if (buffered?.available) {
        return Promise.resolve(buffered);
    }
    if (buffered?.checkedAt && (Date.now() - buffered.checkedAt) < ANIMEPAHE_RETRY_COOLDOWN_MS) {
        return Promise.resolve(buffered);
    }

    const params = new URLSearchParams();
    params.set('ep', String(epNum));
    if (anilistId) params.set('anilistId', String(anilistId));
    titles.forEach((title) => params.append('titles[]', title));

    const promise = fetch(`/api/animepahe/prefetch?${params.toString()}`)
        .then((response) => response.ok ? response.json() : null)
        .then((json) => {
            const normalized = normalizeAnimePahePrefetchPayload(json);
            const bufferEntry = buildAnimePaheBufferEntry(normalized);
            _animePaheBuffer[key] = bufferEntry;
            return bufferEntry.available ? bufferEntry : normalized;
        })
        .catch((error) => {
            console.error('[PlayerComponent][AnimePahe] library prefetch error:', error);
            _animePaheBuffer[key] = { available: false, checkedAt: Date.now() };
            return null;
        })
        .finally(() => {
            delete _animePahePrefetchPromises[key];
        });

    _animePahePrefetchPromises[key] = promise;
    return promise;
}

function prefetchAnimePaheOnDemand(titles, epNum, animeId, anilistId = null, sourceHint = null) {
    const links = Array.isArray(sourceHint?.links)
        ? sourceHint.links.filter(Boolean)
        : [];
    if (links.length > 0) {
        return fetchAnimePaheFromSourceApi(epNum, animeId, anilistId, links);
    }

    return prefetchAnimePaheViaLibrary(titles, epNum, animeId, anilistId);
}

function getBufferedAnimePahe(animeId, epNum) {
    const key = getPrefetchKey(animeId, epNum);
    return _animePaheBuffer[key] || null;
}

function PlayerComponent({ id, epId: propEpId, provider: propProvider, epNum: propEpNum, subdub: propSubdub, data, episodeData: initialEpisodeData, session, savedep, prefetchSeed }) {
    const { userProfile } = useAuth();
    const [getVideoProgress, UpdateVideoProgress] = useVideoProgressSave();
    const router = useRouter();
    const searchParams = useSearchParams();
    const animetitle = useTitle((state) => state.animetitle) ?? 'english';
    const selectedServer = useServerConfig((s) => s.selectedServer) ?? null;
    const setSelectedServer = useServerConfig((s) => s.setSelectedServer);
    const setDubLanguage = useServerConfig((s) => s.setDubLanguage);
    const dubLanguage = useServerConfig((s) => s.dubLanguage) ?? 'sub';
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
    const bundleEpisode = useMemo(
        () => getBundleEpisode(bundle, epNum),
        [bundle, epNum],
    );
    const animePaheSourceHint = useMemo(
        () => extractAnimePaheSourceHint(bundleEpisode),
        [bundleEpisode],
    );

    const isAniflixOnlyId = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));

    // Initialize watch-route store from server-provided route when entering the page.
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

    // Keep client state in sync with browser back/forward without remounting the page.
    useEffect(() => {
        const handlePopState = () => {
            if (typeof window === 'undefined') return;
            const pathnameParts = window.location.pathname.split('/').filter(Boolean);
            const watchSegments = pathnameParts.slice(2); // ['anime','watch',...]
            const parsed = parseWatchRoute({
                watchSegments,
                searchParams: new URLSearchParams(window.location.search),
            });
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

    // Update state if prop changes
    useEffect(() => {
        if (initialEpisodeData) {
            setepisodeData(initialEpisodeData);
        }
    }, [initialEpisodeData]);

    // If episodeData is still null and it's not aniflix-only, try bundle cache
    useEffect(() => {
        if (!episodeData && !isAniflixOnlyId && bundle?.anime?.episodes?.length) {
            setepisodeData(bundle.anime.episodes);
        }
    }, [episodeData, isAniflixOnlyId, bundle]);

    // Zoro mode
    const [src, setSrc] = useState(null);
    const [subtitles, setSubtitles] = useState(null);
    const [thumbnails, setThumbnails] = useState(null);
    const [skiptimes, setSkipTimes] = useState(null);

    // Aniflix (iframe) mode
    const [aniflixEmbedUrl, setAniflixEmbedUrl] = useState(null);
    const [aniflixServerName, setAniflixServerName] = useState(null);

    // Cloudio HLS mode â€” shows a badge over Vidstack player
    const [cloudioMode, setCloudioMode] = useState(false);

    // AnimePahe direct player + iframe fallback
    const [animePaheEmbedUrl, setAnimePaheEmbedUrl] = useState(null);
    const [animePaheSources, setAnimePaheSources] = useState([]); // all quality variants
    const [animePaheQuality, setAnimePaheQuality] = useState(null); // current best source for active track
    const [showQualityMenu, setShowQualityMenu] = useState(false);
    const [animePaheDownloads, setAnimePaheDownloads] = useState([]);
    const [animePaheIds, setAnimePaheIds] = useState(null);

    // Shared state
    // For aniflix-only anime, start in aniflix mode immediately
    const [playerMode, setPlayerMode] = useState(isAniflixOnlyId ? 'aniflix' : 'zoro');
    const [error, setError] = useState(false);
    const [isPlayerReady, setIsPlayerReady] = useState(false);

    // Prefetch state â€” tracks availability of each server for current ep
    const [serverAvailability, setServerAvailability] = useState({}); // { Filemoon: true/false, ... }
    const [prefetchDone, setPrefetchDone] = useState(false);
    const prefetchKeyRef = useRef(null);
    const setGlobalAvailability = useServerAvailability((s) => s.setAvailability);
    const resetGlobalAvailability = useServerAvailability((s) => s.resetAvailability);
    const aniflixIframeTimeoutRef = useRef(null);
    const aniflixReadyRef = useRef(false);

    // Aniflix match (from prefetch)
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const aniflixMatchRef = useRef(null);
    const autoSwitchedRef = useRef(null); // tracks "animeId:ep:serverName" auto-switched combos
    const lastFetchKeyRef = useRef(null); // guard for fetchSources loop prevention
    const lastResolvedRef = useRef(null); // guard for duplicate resolveSource attempts
    const zoroRetryRef = useRef(0);
    const zoroRetryInFlightRef = useRef(false);
    const lastZoroKeyRef = useRef(null);

    const randomTip = useMemo(() => PLAYER_TIPS[Math.floor(Math.random() * PLAYER_TIPS.length)], []);
    const currentEpisodeTitle = useMemo(
        () => resolveEpisodeTitle(groupedEp?.currentep?.title),
        [groupedEp?.currentep?.title],
    );

    const serverName = useMemo(() => selectedServer?.name || null, [selectedServer]);
    const isSelectedAniflixServer = useMemo(() => selectedServer?.type === 'aniflix', [selectedServer]);
    const manualHindiNormalized = useMemo(
        () => normalizeServerName(manualHindiServer),
        [manualHindiServer],
    );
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
    const animePaheServerConfig = useMemo(
        () => servers.find((srv) => srv.type === 'animepahe') || { name: 'AnimePahe', type: 'animepahe' },
        [servers],
    );
    const zoroServerConfig = useMemo(
        () => servers.find((srv) => srv.type === 'zoro') || null,
        [servers],
    );

    // Determine active server theme
    const activeServerTheme = useMemo(() => {
        if (isAniflixServer) {
            const srv = servers.find(s => s.name === serverName);
            return srv?.theme || '#ff9933';
        }
        if (isAnimePaheServer) {
            const beruSrv = servers.find((srv) => srv.type === 'animepahe');
            return beruSrv?.theme || '#a855f7';
        }
        return zoroServerConfig?.theme || '#ff0000';
    }, [isAniflixServer, isAnimePaheServer, serverName, servers, zoroServerConfig]);

    const [currentSubdub, setCurrentSubdub] = useState(normalizeWatchType(subdub || 'sub'));
    const [resolvedEpId, setResolvedEpId] = useState(epId);
    const routeTypeParam = normalizeWatchType(routeType || searchParams?.get('type') || subdub || 'sub');
    const routeServerHint = normalizeServerName(routeServer || searchParams?.get('server') || provider || null);
    const prefersHindiRoute = useMemo(() => {
        const selectedType = selectedServer?.type;
        if (selectedType === 'animepahe' || selectedType === 'zoro') return false;
        if (selectedType === 'aniflix') return true;
        return routeTypeParam === 'hindi';
    }, [routeTypeParam, selectedServer]);
    const preferredBeruPlayerUI = settings?.playerUI || 'vidstack';
    const animePaheHasDirectSource = useMemo(
        () => animePaheSources.some((source) => source?.streamUrl),
        [animePaheSources],
    );
    const overlayLoading =
        loading ||
        (playerMode === 'zoro' && !src) ||
        (playerMode === 'animepahe' && !animePaheHasDirectSource && !animePaheEmbedUrl);
    const animePaheMalId = useMemo(() => {
        const raw = animePaheIds?.mal_id || animePaheSourceHint?.malId || animePaheSourceHint?.ids?.mal_id || bundleEpisode?.animepahe_mal_id || bundleEpisode?.animepahe_ids?.mal_id;
        const parsed = Number.parseInt(raw, 10);
        return Number.isFinite(parsed) ? parsed : null;
    }, [animePaheIds, animePaheSourceHint, bundleEpisode]);
    const serverAvailabilityKey = useMemo(
        () =>
            Object.entries(serverAvailability || {})
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([name, available]) => `${name}:${available === true ? 1 : 0}`)
                .join('|'),
        [serverAvailability],
    );
    const canUseZoroForEpisode = Boolean(zoroServerConfig && resolvedEpId);

    const clearAniflixIframeTimeout = useCallback(() => {
        if (aniflixIframeTimeoutRef.current) {
            clearTimeout(aniflixIframeTimeoutRef.current);
            aniflixIframeTimeoutRef.current = null;
        }
    }, []);

    const handleAniflixIframeFailure = useCallback(() => {
        clearAniflixIframeTimeout();
        const allServers = getServers();
        const nextHindiServer = allServers.find(
            (srv) =>
                srv.type === 'aniflix' &&
                srv.name !== serverName &&
                serverAvailability[srv.name] === true,
        );

        if (nextHindiServer) {
            console.warn(`[PlayerComponent] ${serverName || 'Aniflix'} iframe failed; switching to ${nextHindiServer.name}`);
            setSelectedServer(nextHindiServer);
            setLoading(false);
            return;
        }

        if (serverAvailability['AnimePahe'] === true) {
            console.warn('[PlayerComponent] Hindi iframe failed; switching to AnimePahe');
            setSelectedServer(animePaheServerConfig);
            setDubLanguage('english');
            setCurrentSubdub('dub');
            setLoading(false);
            return;
        }

        console.warn('[PlayerComponent] Hindi iframe failed; no fallback available');
        setError(true);
        setLoading(false);
    }, [
        animePaheServerConfig,
        clearAniflixIframeTimeout,
        serverAvailability,
        serverName,
        setDubLanguage,
        setSelectedServer,
    ]);

    const syncAnimePaheTrack = useCallback((nextTrack) => {
        const normalizedTrack = nextTrack === 'dub' ? 'dub' : 'sub';

        setCurrentSubdub(normalizedTrack);
        setDubLanguage(normalizedTrack === 'dub' ? 'english' : 'sub');
        useSubtype.setState({ subtype: normalizedTrack });
        useNowPlaying.setState((state) => ({
            nowPlaying: {
                ...(state?.nowPlaying || {}),
                provider: 'Beru',
                subtype: normalizedTrack,
                epNum: epNum || null,
                epId: resolvedEpId || epId || null,
                downloads: animePaheDownloads,
                allSources: animePaheSources,
                ids: animePaheIds || animePaheSourceHint?.ids || null,
                isAnimePahe: true,
            },
        }));

        if (selectedServer?.type !== 'animepahe' || selectedServer?.name !== animePaheServerConfig?.name) {
            setSelectedServer(animePaheServerConfig);
        }

        setWatchRoute({
            animeId: id,
            epNum: String(epNum || 1),
            epId: resolvedEpId || epId || null,
            type: normalizedTrack,
            server: animePaheServerConfig?.name || 'AnimePahe',
        });
    }, [animePaheDownloads, animePaheIds, animePaheServerConfig, animePaheSourceHint?.ids, animePaheSources, epId, epNum, id, resolvedEpId, selectedServer, setDubLanguage, setSelectedServer, setWatchRoute]);

    useEffect(() => {
        aniflixReadyRef.current = isPlayerReady;
    }, [isPlayerReady]);

    useEffect(() => {
        clearAniflixIframeTimeout();

        if (playerMode !== 'aniflix' || !aniflixEmbedUrl) {
            return undefined;
        }

        aniflixReadyRef.current = false;
        aniflixIframeTimeoutRef.current = setTimeout(() => {
            if (!aniflixReadyRef.current) {
                handleAniflixIframeFailure();
            }
        }, 15000);

        return () => {
            clearAniflixIframeTimeout();
        };
    }, [aniflixEmbedUrl, clearAniflixIframeTimeout, handleAniflixIframeFailure, playerMode]);

    const titles = useMemo(() => {
        if (!data) return [];
        return [
            data?.title?.english,
            data?.title?.romaji,
            data?.title?.native,
        ].filter(Boolean);
    }, [data]);

    useEffect(() => {
        if (playerMode !== 'animepahe') return;
        if (!animePaheMalId || !epNum) {
            setSkipTimes([]);
            return;
        }

        let cancelled = false;

        fetch(`/api/aniskip?malId=${animePaheMalId}&episode=${encodeURIComponent(epNum)}`)
            .then((response) => response.ok ? response.json() : null)
            .then((json) => {
                if (cancelled) return;
                const nextSkips = Array.isArray(json?.results)
                    ? json.results
                        .filter((entry) => Number(entry?.endTime) > Number(entry?.startTime))
                        .map((entry) => ({
                            startTime: Number(entry.startTime) || 0,
                            endTime: Number(entry.endTime) || 0,
                            text: entry.text || (entry.skipType === 'ed' ? 'Ending' : 'Opening'),
                        }))
                    : [];
                setSkipTimes(nextSkips);
            })
            .catch(() => {
                if (!cancelled) setSkipTimes([]);
            });

        return () => {
            cancelled = true;
        };
    }, [animePaheMalId, epNum, playerMode]);

    useEffect(() => {
        zoroRetryRef.current = 0;
        zoroRetryInFlightRef.current = false;
        lastZoroKeyRef.current = null;
    }, [id, epNum, resolvedEpId]);

    useEffect(() => {
        if (error) {
            if (bufferTimerRef.current) {
                clearTimeout(bufferTimerRef.current);
                bufferTimerRef.current = null;
            }
            setShowBuffer(true);
            return;
        }

        if (overlayLoading) {
            if (!bufferTimerRef.current) {
                bufferTimerRef.current = setTimeout(() => {
                    bufferTimerRef.current = null;
                    setShowBuffer(true);
                }, 220);
            }
            return;
        }

        if (bufferTimerRef.current) {
            clearTimeout(bufferTimerRef.current);
            bufferTimerRef.current = null;
        }
        if (showBuffer) setShowBuffer(false);
    }, [error, overlayLoading, showBuffer]);

    useEffect(() => {
        return () => {
            if (bufferTimerRef.current) {
                clearTimeout(bufferTimerRef.current);
                bufferTimerRef.current = null;
            }
        };
    }, []);

    const handleZoroPlaybackError = useCallback(async () => {
        if (playerMode !== 'zoro' || !resolvedEpId) return;
        if (zoroRetryInFlightRef.current) return;

        if (zoroRetryRef.current >= MAX_ZORO_RETRIES) {
            const beruServer = getServers().find((srv) => srv.type === 'animepahe');
            if (beruServer && serverAvailability['AnimePahe'] === true) {
                import('sonner').then(({ toast }) => toast.error('Stream failed. Auto-switching to AnimePahe', { duration: 3000, id: 'zoro-failover' }));
                setSelectedServer(beruServer);
                setDubLanguage(currentSubdub === 'dub' ? 'english' : 'sub');
                zoroRetryInFlightRef.current = false;
                zoroRetryRef.current = 0;
                return;
            }
            setError(true);
            setLoading(false);
            return;
        }

        zoroRetryInFlightRef.current = true;
        zoroRetryRef.current += 1;

        const attempt = zoroRetryRef.current;
        const excludeKeys = lastZoroKeyRef.current ? [lastZoroKeyRef.current] : [];

        try {
            setError(false);
            setLoading(true);
            if (attempt === 1) toast.error(`Stream error. Finding alternative source...`, { duration: 2200 });

            const tryZoro = async (category) => {
                const result = await resolveSource({
                    zoroEpisodeId: resolvedEpId,
                    aniflixMatch: aniflixMatchRef.current,
                    episodeNumber: parseInt(epNum),
                    language: category === 'dub' ? 'english' : 'sub',
                    server: 'Zoro',
                    quality: 'hd-2',
                    titles,
                    excludeZoroKeys: excludeKeys,
                });
                const response = result?.data || result;
                if (!response?.sources?.length) return null;
                const url =
                    response.sources.find(i => i.quality === "default" || i.quality === "auto")?.url ||
                    response.sources.find(i => i.quality === "1080p")?.url ||
                    response.sources.find(i => i.type === "hls" || i.isM3U8)?.url ||
                    response.sources[0]?.url;
                if (!url) return null;
                return { url, response, category };
            };

            let zoroResult = await tryZoro(currentSubdub === 'dub' ? 'dub' : 'sub');
            if (!zoroResult && currentSubdub === 'dub') {
                zoroResult = await tryZoro('sub');
            }

            if (zoroResult) {
                const { url: sources, response, category: usedCategory } = zoroResult;
                const subtitlesArray = response.tracks || response.subtitles || [];
                const reFormSubtitles = subtitlesArray.map((i) => ({
                    src: i?.file || i?.url,
                    label: i?.label || i?.lang,
                    kind: i?.kind || (i?.lang?.toLowerCase() === "thumbnails" ? "thumbnails" : "subtitles"),
                    default: i?.default || (i?.lang === "English"),
                }));

                let skiptime = [];
                if (response?.intro?.end > 0) skiptime.push({ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' });
                if (response?.outro?.end > 0) skiptime.push({ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' });

                setPlayerMode('zoro');
                setSrc(sources);
                setCurrentSubdub(usedCategory);
                setSubtitles(reFormSubtitles.filter(s => s.kind !== 'thumbnails'));
                setThumbnails(reFormSubtitles.filter(s => s.kind === 'thumbnails'));
                setSkipTimes(skiptime);
                useNowPlaying.setState({
                    nowPlaying: {
                        download: response?.download || null,
                        skiptimes: skiptime,
                        epId: epId || null,
                        provider: 'Bellion',
                        epNum: epNum || null,
                        subtype: usedCategory,
                        src: sources,
                        isAniflix: false,
                    },
                });
                lastZoroKeyRef.current = response?._zoroKey || null;
                setLoading(false);
                zoroRetryInFlightRef.current = false;
                return;
            }

            setLoading(false);
            if (attempt >= MAX_ZORO_RETRIES) {
                setError(true);
            }
        } catch (err) {
            console.error('[PlayerComponent] Zoro rotation error:', err);
            setLoading(false);
            if (attempt >= MAX_ZORO_RETRIES) {
                setError(true);
            }
        } finally {
            zoroRetryInFlightRef.current = false;
        }
    }, [playerMode, resolvedEpId, epNum, titles, currentSubdub, epId, serverAvailability, setDubLanguage, setSelectedServer]);

    useEffect(() => {
        if (!epId && episodeData && epNum) {
            const targetEpNum = Number.parseInt(epNum, 10);
            const currentEp = episodeData.find(e => getEpisodeNumber(e) === targetEpNum);
            const newId = extractZoroEpisodeId(currentEp);
            if (newId && newId !== resolvedEpId) {
                setResolvedEpId(newId);
            }
        } else if (epId && epId !== resolvedEpId) {
            setResolvedEpId(epId);
        }
    }, [epId, episodeData, epNum, resolvedEpId]);

    // Honor explicit Hindi server target from URL early (e.g. /.../hindi/filemoon).
    useEffect(() => {
        if (routeTypeParam !== 'hindi' || !routeServerHint) return;
        if (selectedServer?.type === 'animepahe' || selectedServer?.type === 'zoro') return;
        if (routeServerHint !== normalizeServerName(manualHindiServer)) {
            setManualHindiServer(routeServerHint);
        }
        if (dubLanguage !== 'hindi' && selectedServer?.type !== 'aniflix') return;
        const targetServer = getServers().find(
            (srv) => srv.type === 'aniflix' && srv.name?.toLowerCase() === routeServerHint.toLowerCase(),
        );
        if (!targetServer) return;
        if (prefetchDone && serverAvailability[routeServerHint] !== true) return;
        if (selectedServer?.type === targetServer.type && selectedServer?.name === targetServer.name) return;
        setSelectedServer(targetServer);
    }, [prefetchDone, routeServerHint, routeTypeParam, selectedServer, serverAvailability, setSelectedServer, dubLanguage, manualHindiServer, setManualHindiServer]);

    const thumbnail = useMemo(() => {
        const episodeImage = normalizeImageSource(
            groupedEp?.currentep?.img || groupedEp?.currentep?.image || groupedEp?.currentep?.thumbnail
        );
        const fallbackImage = normalizeImageSource(data?.bannerImage || data?.coverImage || data?.coverImage?.extraLarge);
        return episodeImage || fallbackImage || '/default-banner.svg';
    }, [groupedEp?.currentep, data?.bannerImage, data?.coverImage]);

    const saveIframeHistory = useCallback((srvAlias) => {
        const username = userProfile?.username || session?.user?.name || session?.user?.email || 'Guest';
        if (id && epNum) {
            const historyData = {
                aniId: String(id),
                aniTitle: data?.title?.[animetitle] || data?.title?.romaji,
                epTitle: `EP ${epNum}`,
                image: thumbnail || data?.bannerImage || '',
                epId: resolvedEpId,
                epNum: Number(epNum),
                timeWatched: 0,
                duration: 0,
                provider: srvAlias,
                subtype: currentSubdub || 'sub',
                genres: data?.genres || [],
                isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
                createdAt: new Date().toISOString()
            };

            // 1. Update Aniflix-specific history (always)
            try {
                updateEp(historyData, username);
            } catch (err) {
                console.warn('[PlayerComponent] Failed to update history:', err);
            }

            // 2. Update Vidstack-compatible progress for local guest toast
            try {
                UpdateVideoProgress(String(id), historyData);
            } catch (err) {
                console.warn('[PlayerComponent] Failed to save progress:', err);
            }
        }
    }, [userProfile, session, id, epNum, data, animetitle, resolvedEpId, thumbnail, currentSubdub, UpdateVideoProgress]);

    const handleBeruEpisodeComplete = useCallback(() => {
        if (!settings?.autonext) return;

        const nextEpisodeNumber = groupedEp?.nextep?.number || null;
        if (!nextEpisodeNumber) return;

        const nextEpisodeId = groupedEp?.nextep?.id || groupedEp?.nextep?.episodeId || null;
        const watchType = normalizeWatchType(currentSubdub || 'sub');
        const routeServerValue =
            selectedServer?.type === 'animepahe'
                ? selectedServer.name
                : watchType === 'hindi'
                    ? (selectedServer?.name || provider || null)
                    : null;
        const nextUrl = buildWatchUrl({
            animeId: data?.id || id,
            episodeNumber: nextEpisodeNumber,
            type: watchType,
            server: routeServerValue,
            episodeId: watchType === 'hindi' ? null : nextEpisodeId,
        });

        setWatchRoute({
            animeId: data?.id || id,
            epNum: String(nextEpisodeNumber || 1),
            epId: watchType === 'hindi' ? null : nextEpisodeId,
            type: watchType,
            server: routeServerValue,
        });

        if (typeof window !== 'undefined') {
            window.history.pushState({ watch: true }, '', nextUrl);
        }
    }, [currentSubdub, data?.id, groupedEp?.nextep?.episodeId, groupedEp?.nextep?.id, groupedEp?.nextep?.number, id, provider, selectedServer?.name, selectedServer?.type, setWatchRoute, settings?.autonext]);

    const applyPrefetchSeed = useCallback((key) => {
        if (!prefetchSeed) return { seededAniflix: false, seededAnimePahe: false, aniflixSeed: null, animePaheSeed: null };
        if (prefetchSeed.key && prefetchSeed.key !== key) {
            return { seededAniflix: false, seededAnimePahe: false, aniflixSeed: null, animePaheSeed: null };
        }

        const aniflixSeed = prefetchSeed.aniflix || null;
        const rawAnimePaheSeed = prefetchSeed.animePahe || null;
        let animePaheSeed = null;
        let seededAniflix = false;
        let seededAnimePahe = false;

        if (aniflixSeed?.results) {
            _serverBuffer[key] = aniflixSeed.results || {};
            _prefetchPromises[key] = Promise.resolve(aniflixSeed);
            if (aniflixSeed.match) {
                aniflixMatchRef.current = aniflixSeed.match;
                setAniflixMatch(aniflixSeed.match);
            }
            seededAniflix = true;
        }

        if (rawAnimePaheSeed) {
            const normalizedAnimePaheSeed = normalizeAnimePahePrefetchPayload(rawAnimePaheSeed);
            const animePaheBufferEntry = buildAnimePaheBufferEntry(normalizedAnimePaheSeed);
            _animePaheBuffer[key] = animePaheBufferEntry;
            animePaheSeed = animePaheBufferEntry.available ? animePaheBufferEntry : null;
            _animePahePrefetchPromises[key] = Promise.resolve(animePaheSeed);
            seededAnimePahe = animePaheBufferEntry.available;
        }

        return { seededAniflix, seededAnimePahe, aniflixSeed, animePaheSeed };
    }, [prefetchSeed]);

    // Seed availability from aggregated bundle (if present)
    useEffect(() => {
        if (!bundleEpisode || !id || !epNum) return;

        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current !== key) {
            const prevKey = prefetchKeyRef.current;
            if (prevKey && prevKey !== key) {
                delete _prefetchPromises[prevKey];
                delete _serverBuffer[prevKey];
                delete _animePahePrefetchPromises[prevKey];
                delete _animePaheBuffer[prevKey];
            }
            prefetchKeyRef.current = key;
        }

        const availability = buildServerAvailability(bundleEpisode);
        const buffer = {};
        for (const entry of bundleEpisode?.servers?.hindi || []) {
            const canonical = normalizeServerName(entry?.server_name || entry?.server_alias || entry?.name);
            if (canonical && entry?.link) {
                buffer[canonical] = { available: true, embedUrl: entry.link, serverName: canonical };
            }
        }
        _serverBuffer[key] = buffer;

        setServerAvailability(availability);
        setGlobalAvailability(availability);
        setPrefetchDone(true);
    }, [bundleEpisode, id, epNum, setGlobalAvailability]);

    // â”€â”€ Parallel prefetch: fire immediately on mount / ep change â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    useEffect(() => {
        if (bundleEpisode) return;
        if (!id || !epNum || !data || titles.length === 0) return;

        const key = getPrefetchKey(id, epNum);
        if (prefetchKeyRef.current === key) return;

        // Evict stale cache for the previous key
        const prevKey = prefetchKeyRef.current;
        if (prevKey && prevKey !== key) {
            delete _prefetchPromises[prevKey];
            delete _serverBuffer[prevKey];
            delete _animePahePrefetchPromises[prevKey];
            delete _animePaheBuffer[prevKey];
        }

        prefetchKeyRef.current = key;
        autoSwitchedRef.current = null;
        setPrefetchDone(false);
        setServerAvailability({});
        resetGlobalAvailability();

        const isAniflixOnlyId = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
        const storeSnapshot = useServerConfig.getState();
        const snapshotServer = storeSnapshot?.selectedServer || null;
        const snapshotType = snapshotServer?.type || null;
        const shouldPreferHindiNow =
            isAniflixOnlyId ||
            snapshotType === 'aniflix' ||
            ((snapshotType !== 'animepahe' && snapshotType !== 'zoro') &&
                routeTypeParam === 'hindi');
        const seedResult = applyPrefetchSeed(key);
        // Skip AnimePahe prefetch here; load on-demand when user selects Beru.
        const p1 = Promise.resolve(seedResult.animePaheSeed || null);
        const p2 = seedResult.seededAniflix
            ? Promise.resolve(seedResult.aniflixSeed || null)
            : prefetchAllServers(titles, parseInt(epNum), id);

        Promise.all([p1, p2]).then(([animePaheJson, aniflixJson]) => {
            if (prefetchKeyRef.current !== key) return;

            if (aniflixJson?.match) {
                aniflixMatchRef.current = aniflixJson.match;
                setAniflixMatch(aniflixJson.match);
            }

            const availability = {};
            for (const [sName, entry] of Object.entries(aniflixJson?.results || {})) {
                availability[sName] = entry.available === true;
            }
            if (animePaheJson?.available) availability['AnimePahe'] = true;

            setServerAvailability(availability);
            setGlobalAvailability(availability);
            setPrefetchDone(true);

            // Auto-switch logic
            const currentSnapshot = useServerConfig.getState();
            const currentServer = currentSnapshot?.selectedServer || null;
            const currentType = currentServer?.type || null;
            const shouldPreferHindi =
                isAniflixOnlyId ||
                currentType === 'aniflix' ||
                ((currentType !== 'animepahe' && currentType !== 'zoro') &&
                    routeTypeParam === 'hindi');
            const manualHint = normalizeServerName(manualHindiServer);
            const preferredHindiServer =
                manualHint && aniflixJson?.results?.[manualHint]?.available
                    ? manualHint
                    : routeServerHint && aniflixJson?.results?.[routeServerHint]?.available
                        ? routeServerHint
                        : aniflixJson?.firstAvailable;

            if (!currentServer && shouldPreferHindi && preferredHindiServer) {
                const autoServer = getServers().find(s => s.name === preferredHindiServer && s.type === 'aniflix');
                const embedUrl = _serverBuffer[key]?.[preferredHindiServer]?.embedUrl;
                if (autoServer && embedUrl) {
                    autoSwitchedRef.current = `${id}:${epNum}:${autoServer.name}`;
                    setSelectedServer(autoServer);
                    setAniflixEmbedUrl(embedUrl);
                    setAniflixServerName(autoServer.name);
                    setPlayerMode('aniflix');
                    setCurrentSubdub('hindi');
                    setIsPlayerReady(true);
                    setLoading(false);

                    const srvAlias = autoServer.alias || autoServer.name;
                    useNowPlaying.setState({
                        nowPlaying: {
                            epId: resolvedEpId || null,
                            provider: srvAlias,
                            epNum: epNum || null,
                            subtype: 'hindi',
                            src: null,
                            isAniflix: true,
                        },
                    });
                    saveIframeHistory(srvAlias);
                }
            }
        });
        // We omit saveIframeHistory and other stable store setters to avoid loops
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, epNum, data, titles, resolvedEpId, routeTypeParam, routeServerHint, applyPrefetchSeed, bundleEpisode, manualHindiServer, animePaheSourceHint]);

    // If a stale Aniflix selection is carried over but this anime/episode has no
    // Aniflix availability, normalize immediately to Zoro + Sub.
    // Skip this entirely for aniflix-only anime (they never use Zoro).
    useEffect(() => {
        if (!prefetchDone) return;
        const isAniflixOnlyAnime = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
        if (isAniflixOnlyAnime) return; // never normalize away for aniflix-only
        if (selectedServer?.type !== 'aniflix') return;
        // Don't clear if user explicitly requested Hindi via route or manual selection
        if (routeTypeParam === 'hindi') return;
        if (manualHindiServer) return;
        if (isManualHindiSelected) return;
        if (serverName && serverAvailability[serverName] === true) return;

        console.log(`[PlayerComponent] Clearing unavailable Aniflix selection (${serverName || 'unknown'}) for ep${epNum}`);
        setSelectedServer(null);
        setDubLanguage('sub');
        setCurrentSubdub('sub');
        setPlayerMode('zoro');
        setAniflixEmbedUrl(null);
        setAniflixServerName(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [prefetchDone, id, epNum]);

    // â”€â”€ Main source resolution effect â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    useEffect(() => {
        useDataInfo.setState({ dataInfo: data });

        const fetchSources = async () => {
            // Guard: don't re-resolve if we're already resolving the exact same target
            const currentFetchKey = [
                id,
                epNum,
                selectedServer?.type || 'auto',
                serverName || 'auto',
                routeTypeParam,
                resolvedEpId || 'none',
                prefetchDone ? 'ready' : 'pending',
                routeServerHint || 'none',
                manualHindiNormalized || 'none',
                dubLanguage || 'sub',
                bundleEpisode ? 'bundle' : 'prefetch',
                serverAvailabilityKey || 'empty',
            ].join('::');
            const currentResKey = currentFetchKey;
            if (lastFetchKeyRef.current === currentFetchKey) {
                console.log(`[PlayerComponent] fetchSources skipped — already resolved for ${currentResKey}`);
                return;
            }
            lastFetchKeyRef.current = currentFetchKey;

            // â”€â”€ Aniflix-only anime: NEVER go to Zoro/AnimePahe â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            const isAniflixOnlyAnime = typeof id === 'string' && id.startsWith('a') && !isNaN(id.slice(1));
            if (isAniflixOnlyAnime) {
                // Just wait for the prefetch to finish â€” the prefetch effect handles auto-switch
                if (!prefetchDone) {
                    setLoading(true);
                    return;
                }
                // Prefetch done but no server was auto-switched (all servers unavailable)
                if (!aniflixEmbedUrl) {
                    setError(true);
                    setLoading(false);
                }
                return;
            }

            const typeParam = routeTypeParam;

            const availabilityReady = prefetchDone || Boolean(bundleEpisode);
            const hindiCandidates = availabilityReady
                ? getServers().filter(
                    (srv) => srv.type === 'aniflix' && serverAvailability[srv.name] === true,
                )
                : [];
            const hasHindiAvailable = hindiCandidates.length > 0;
            const hasAnimePaheAvailable = availabilityReady && serverAvailability['AnimePahe'] === true;
            const hasZoroAvailable = canUseZoroForEpisode;

            if (!isAniflixServer && !isAnimePaheServer && !hasZoroAvailable && availabilityReady) {
                const manualHint = normalizeServerName(manualHindiServer);
                const preferredHindi =
                    (manualHint && serverAvailability[manualHint] === true && manualHint) ||
                    (routeServerHint && serverAvailability[routeServerHint] === true && routeServerHint) ||
                    hindiCandidates[0]?.name ||
                    null;

                // Only auto-fallback to Hindi if Hindi is preferred!
                if (prefersHindiRoute && hasHindiAvailable && preferredHindi) {
                    const hindiServer = getServers().find(
                        (srv) => srv.type === 'aniflix' && srv.name === preferredHindi,
                    );
                    if (hindiServer && selectedServer?.name !== hindiServer.name) {
                        setSelectedServer(hindiServer);
                        setManualHindiServer(preferredHindi);
                        setDubLanguage('hindi');
                        setCurrentSubdub('hindi');
                        return;
                    }
                }

                // Otherwise, fallback to AnimePahe if possible
                if (hasAnimePaheAvailable) {
                    const beruServer = getServers().find((srv) => srv.type === 'animepahe');
                    if (beruServer && selectedServer?.name !== beruServer.name) {
                        setSelectedServer(beruServer);
                        setDubLanguage(typeParam === 'dub' ? 'english' : 'sub');
                        setCurrentSubdub(typeParam === 'dub' ? 'dub' : 'sub');
                        return;
                    }
                }
                
                // If neither match, just let it proceed to Zoro to show error
            }

            if (!id) {
                setLoading(true);
                return;
            }

            if (!hasZoroAvailable && !isAniflixServer && !isAnimePaheServer) {
                if (availabilityReady) {
                    setError(true);
                    setLoading(false);
                } else {
                    setLoading(true);
                }
                return;
            }

            // â”€â”€ Early-exit: buffer already loaded this server+ep, nothing to do â”€â”€
            if (isAniflixServer && serverName) {
                const autoKey = `${id}:${epNum}:${serverName}`;
                if (autoSwitchedRef.current === autoKey) {
                    console.log(`[PlayerComponent] fetchSources skipped â€” auto-switch or bundle data already handled ${serverName} ep${epNum}`);
                    return;
                }
            }

            setError(false);
            setLoading(true);
            setIsPlayerReady(false);
            setSrc(null);
            setAniflixEmbedUrl(null);
            setAnimePaheEmbedUrl(null);
            setAnimePaheSources([]);
            setAnimePaheQuality(null);
            setShowQualityMenu(false);
            setAnimePaheDownloads([]);
            setAnimePaheIds(null);
            setCloudioMode(false);

            const language = isAniflixServer
                ? 'hindi'
                : typeParam === 'dub'
                    ? 'english'
                    : typeParam === 'hindi'
                        ? 'hindi'
                        : 'sub';

            console.log(`[PlayerComponent] Resolving source â€” server=${serverName} isAniflix=${isAniflixServer} lang=${language} ep=${epNum}`);

            const allServers = getServers();
            const activeSrv = allServers.find(s => s.name === serverName);
            const srvAlias = activeSrv?.alias || serverName || 'Bellion';

            if (prefersHindiRoute && !isAniflixServer && !isAnimePaheServer) {
                if (!prefetchDone) {
                    console.log(`[PlayerComponent] Hindi requested for ep${epNum}; waiting for Aniflix prefetch...`);
                    setLoading(true);
                    return;
                }

                const key = getPrefetchKey(id, epNum);
                const json = await (_prefetchPromises[key] || Promise.resolve(null));
                if (json?.match) {
                    aniflixMatchRef.current = json.match;
                    setAniflixMatch(json.match);
                }

                const manualHint = normalizeServerName(manualHindiServer);
                const manualAvailable = manualHint
                    && (json?.results?.[manualHint]?.available || serverAvailability[manualHint] === true);
                const firstAvailableHindi =
                    (manualAvailable ? manualHint : null) ||
                    json?.firstAvailable ||
                    Object.entries(serverAvailability).find(([name, isAvailable]) => {
                        if (!isAvailable) return false;
                        return allServers.some((srv) => srv.name === name && srv.type === 'aniflix');
                    })?.[0] ||
                    null;

                if (firstAvailableHindi) {
                    const hindiServer = allServers.find((srv) => srv.name === firstAvailableHindi && srv.type === 'aniflix');
                    if (hindiServer) {
                        const buffered = getBufferedEmbed(id, epNum, firstAvailableHindi);
                        autoSwitchedRef.current = `${id}:${epNum}:${hindiServer.name}`;
                        setSelectedServer(hindiServer);

                        if (buffered) {
                            const hindiAlias = hindiServer.alias || hindiServer.name;
                            setAniflixEmbedUrl(buffered);
                            setAniflixServerName(hindiServer.name);
                            setPlayerMode('aniflix');
                            setCurrentSubdub('hindi');
                            setIsPlayerReady(true);
                            useNowPlaying.setState({
                                nowPlaying: {
                                    epId: epId || null,
                                    provider: hindiAlias,
                                    epNum: epNum || null,
                                    subtype: 'hindi',
                                    src: null,
                                    isAniflix: true,
                                },
                            });
                            saveIframeHistory(hindiAlias);
                            setLoading(false);
                            return;
                        }

                        // Server selected; next effect run resolves via Aniflix block.
                        return;
                    }
                }

                if (serverAvailability['AnimePahe'] === true) {
                    const beruServer = allServers.find((srv) => srv.type === 'animepahe');
                    if (beruServer) {
                        setSelectedServer(beruServer);
                        setDubLanguage('english');
                        setCurrentSubdub('dub');
                        return;
                    }
                }

                setCurrentSubdub('sub');
                setDubLanguage('sub');
                console.log(`[PlayerComponent] Hindi server unavailable for ep${epNum}; falling back to Bellion.`);
            }

            // â”€â”€ AnimePahe (Beru) path â€” iframe embed mode â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            if (isAnimePaheServer) {
                setPlayerMode('animepahe');
                const wantsDubTrack = typeParam === 'dub' || dubLanguage === 'english';

                const loadAnimePahe = (buf) => {
                    const sources = buf.allSources || [];
                    const subSrcs = sortAnimePahePlayableSources(
                        sources.filter((s) => !s.isDub && (s.streamUrl || s.embed)),
                    );
                    const dubSrcs = sortAnimePahePlayableSources(
                        sources.filter((s) => s.isDub && (s.streamUrl || s.embed)),
                    );
                    const preferred = wantsDubTrack ? dubSrcs : subSrcs;
                    const fallback = wantsDubTrack ? subSrcs : dubSrcs;
                    const sorted = [...preferred, ...fallback];
                    const best = sorted[0] || null;
                    const embedUrl = best?.embed || buf.embed || null;
                    const playUrl = best?.streamUrl || best?.download || null;
                    const resolvedTrack = best?.isDub ? 'dub' : 'sub';

                    if (!playUrl && !embedUrl) {
                        console.warn(`[PlayerComponent][AnimePahe] No playable source for ep${epNum}`);
                        setSelectedServer(null);
                        setDubLanguage('sub');
                        setCurrentSubdub('sub');
                        setPlayerMode('zoro');
                        return;
                    }

                    console.log(
                        `[PlayerComponent][AnimePahe] requested=${wantsDubTrack ? 'dub' : 'sub'} resolved=${resolvedTrack} ep=${epNum}`,
                    );
                    const resolvedIds = mergeAnimePaheIds(buf.ids, animePaheSourceHint?.ids);

                    setAnimePaheSources(sorted);
                    setAnimePaheQuality(best);
                    setAnimePaheEmbedUrl(embedUrl);
                    setAnimePaheDownloads(buf.downloads || []);
                    setAnimePaheIds(resolvedIds);
                    setCurrentSubdub(resolvedTrack);
                    setDubLanguage(resolvedTrack === 'dub' ? 'english' : 'sub');
                    useSubtype.setState({ subtype: resolvedTrack });
                    if (animePaheServerConfig) {
                        setSelectedServer(animePaheServerConfig);
                    }
                    setWatchRoute({
                        animeId: id,
                        epNum: String(epNum || 1),
                        epId: resolvedEpId || epId || null,
                        type: resolvedTrack,
                        server: animePaheServerConfig?.name || 'AnimePahe',
                    });
                    useNowPlaying.setState({
                        nowPlaying: {
                            download: buf.downloadUrl || null,
                            downloads: buf.downloads || [],
                            allSources: sources,
                            skiptimes: [],
                            epId: epId || null,
                            provider: 'Beru',
                            epNum: epNum || null,
                            subtype: resolvedTrack,
                            src: playUrl || embedUrl,
                            isAniflix: false,
                            isAnimePahe: true,
                            ids: resolvedIds,
                        },
                    });
                    saveIframeHistory('Beru');
                    setLoading(false);
                };

                // Check buffer first (instant)
                const buffered = getBufferedAnimePahe(id, epNum);
                if (buffered?.available) {
                    console.log(`[PlayerComponent] âš¡ AnimePahe buffer HIT ep${epNum}`);
                    loadAnimePahe(buffered);
                    return;
                }

                // Always go through the structured prefetch path so Beru keeps
                // the correct sub/dub indicator, quality list, and downloads.
                const key = getPrefetchKey(id, epNum);
                if (!_animePahePrefetchPromises[key]) {
                    prefetchAnimePaheOnDemand(
                        titles,
                        parseInt(epNum),
                        id,
                        id,
                        animePaheSourceHint,
                    );
                }
                await (_animePahePrefetchPromises[key] || Promise.resolve(null));
                const nowBuffered = getBufferedAnimePahe(id, epNum);
                if (nowBuffered?.available) {
                    console.log(`[PlayerComponent] âš¡ AnimePahe buffer HIT (post-await) ep${epNum}`);
                    loadAnimePahe(nowBuffered);
                    return;
                }

                // AnimePahe unavailable â€” fall through to Zoro
                console.warn(`[PlayerComponent] AnimePahe unavailable for ep${epNum}, falling back to Zoro`);
                setSelectedServer(null);
                setDubLanguage('sub');
                setCurrentSubdub('sub');
            }


            // â”€â”€ Aniflix path â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            if (isAniflixServer) {
                setPlayerMode('aniflix');

                // âœ… Check buffer FIRST â€” instant switch if already prefetched
                const buffered = getBufferedEmbed(id, epNum, serverName);
                if (buffered) {
                    console.log(`[PlayerComponent] âš¡ Buffer HIT for ${serverName} ep${epNum} â†’ ${buffered}`);
                    setAniflixEmbedUrl(buffered);
                    setAniflixServerName(serverName);
                    setCurrentSubdub('dub');
                    setIsPlayerReady(true);
                    useNowPlaying.setState({
                        nowPlaying: {
                            epId: epId || null,
                            provider: srvAlias,
                            epNum: epNum || null,
                            subtype: 'hindi',
                            src: null,
                            isAniflix: true,
                        },
                    });
                    saveIframeHistory(srvAlias);
                    setLoading(false);
                    return;
                }

                console.log(`[PlayerComponent] Buffer MISS for ${serverName} ep${epNum} â€” awaiting in-flight prefetch...`);

                // Prefetch is already in-flight â€” just await it and use the buffer result directly
                try {
                    const key = getPrefetchKey(id, epNum);
                    const json = await (_prefetchPromises[key] || Promise.resolve(null));

                    if (json?.match) {
                        aniflixMatchRef.current = json.match;
                        setAniflixMatch(json.match);
                    }

                    // After prefetch resolves, check buffer again â€” it should now be populated
                    const nowBuffered = getBufferedEmbed(id, epNum, serverName);
                    if (nowBuffered) {
                        console.log(`[PlayerComponent] âš¡ Buffer HIT (post-await) for ${serverName} ep${epNum} â†’ ${nowBuffered}`);
                        setAniflixEmbedUrl(nowBuffered);
                        setAniflixServerName(serverName);
                        setCurrentSubdub('dub');
                        setIsPlayerReady(true);
                        useNowPlaying.setState({
                            nowPlaying: {
                                epId: epId || null,
                                provider: srvAlias,
                                epNum: epNum || null,
                                subtype: 'hindi',
                                src: null,
                                isAniflix: true,
                            },
                        });
                        saveIframeHistory(srvAlias);
                        setLoading(false);
                        return;
                    }

                    if (prefersHindiRoute && !isManualHindiSelected) {
                        const fallbackHindi = allServers.find(
                            (srv) =>
                                srv.type === 'aniflix' &&
                                srv.name !== serverName &&
                                serverAvailability[srv.name] === true,
                        );
                        if (fallbackHindi) {
                            console.warn(`[PlayerComponent] ${serverName} unavailable; switching to ${fallbackHindi.name}`);
                            setSelectedServer(fallbackHindi);
                            setLoading(false);
                            return;
                        }
                        console.warn(`[PlayerComponent] No Hindi fallback available for ep${epNum}`);
                        setSelectedServer(null);
                        setDubLanguage('sub');
                        setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null);
                        setAniflixServerName(null);
                    }
                    console.warn(`[PlayerComponent] Prefetch completed but ${serverName} is unavailable. Falling through to Zoro.`);
                    // fall through â€” do NOT return; Zoro path continues below
                } catch (e) {
                    console.error(`[PlayerComponent] Failed to await prefetch:`, e);
                }

                // Absolute fallback â€” resolveSource (should rarely reach here)
                let localMatch = aniflixMatchRef.current;

                // â”€â”€ Guard: don't re-resolve if we just did the exact same thing â”€â”€
                const resolutionKey = `${id}-${epNum}-${serverName}-hindi-${resolvedEpId}`;
                if (lastResolvedRef.current === resolutionKey) {
                    console.log(`[PlayerComponent] Skipping resolution â€” already resolved for ${resolutionKey}`);
                    setLoading(false);
                    return;
                }
                lastResolvedRef.current = resolutionKey;

                try {
                    const result = await resolveSource({
                        zoroEpisodeId: resolvedEpId || null,
                        aniflixMatch: localMatch,
                        episodeNumber: parseInt(epNum),
                        language: 'hindi',
                        server: serverName,
                        quality: 'hd-2',
                    });

                    console.log(`[PlayerComponent] resolveSource result for ${serverName}:`, result?.type, result?.embedUrl || result?.src);

                    if (result?.type === 'cloudio-hls' && result.src) {
                        console.log(`[PlayerComponent] âœ“ Cloudio HLS: ${result.src}`);
                        setPlayerMode('zoro');
                        setSrc(result.src);
                        setSubtitles([]);
                        setThumbnails([]);
                        setSkipTimes([]);
                        setCurrentSubdub('dub');
                        setCloudioMode(true);
                        useNowPlaying.setState({
                            nowPlaying: {
                                epId: epId || null,
                                provider: srvAlias,
                                epNum: epNum || null,
                                subtype: 'hindi',
                                src: result.src,
                                isAniflix: false,
                                download: result.downloadUrl || null,
                                skiptimes: [],
                            },
                        });
                        saveIframeHistory(srvAlias);
                        setLoading(false);
                        return;
                    }

                    if (result?.type === 'aniflix' && result.embedUrl) {
                        console.log(`[PlayerComponent] âœ“ Aniflix iframe: ${result.embedUrl}`);
                        setPlayerMode('aniflix');
                        setAniflixEmbedUrl(result.embedUrl);
                        setAniflixServerName(result.serverName);
                        setCurrentSubdub('dub');
                        setIsPlayerReady(true);
                        useNowPlaying.setState({
                            nowPlaying: {
                                epId: epId || null,
                                provider: srvAlias,
                                epNum: epNum || null,
                                subtype: 'hindi',
                                src: null,
                                isAniflix: true,
                            },
                        });
                        saveIframeHistory(srvAlias);
                        setLoading(false);
                        return;
                    }

                    if (prefersHindiRoute) {
                        const fallbackHindi = allServers.find(
                            (srv) =>
                                srv.type === 'aniflix' &&
                                srv.name !== serverName &&
                                serverAvailability[srv.name] === true,
                        );
                        if (fallbackHindi) {
                            console.warn(`[PlayerComponent] ${serverName} invalid; switching to ${fallbackHindi.name}`);
                            setSelectedServer(fallbackHindi);
                            setLoading(false);
                            return;
                        }
                        setSelectedServer(null);
                        setDubLanguage('sub');
                        setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null);
                        setAniflixServerName(null);
                    }
                    console.warn(`[PlayerComponent] ${serverName} returned no valid result. Falling back to Zoro.`);
                } catch (err) {
                    console.error(`[PlayerComponent] Error resolving ${serverName}:`, err);
                    if (prefersHindiRoute) {
                        const fallbackHindi = allServers.find(
                            (srv) =>
                                srv.type === 'aniflix' &&
                                srv.name !== serverName &&
                                serverAvailability[srv.name] === true,
                        );
                        if (fallbackHindi) {
                            setSelectedServer(fallbackHindi);
                            setLoading(false);
                            return;
                        }
                        setSelectedServer(null);
                        setDubLanguage('sub');
                        setCurrentSubdub('sub');
                        setAniflixEmbedUrl(null);
                        setAniflixServerName(null);
                    }
                }
            }

            if (prefersHindiRoute) {
                console.warn(`[PlayerComponent] Hindi mode active; falling back to sub for ep${epNum}`);
                setSelectedServer(null);
                setDubLanguage('sub');
                setCurrentSubdub('sub');
            }

            // â”€â”€ Zoro path â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            if (!canUseZoroForEpisode) {
                console.warn(`[PlayerComponent] Zoro is disabled or unavailable for ep${epNum}`);
                setError(true);
                setLoading(false);
                return;
            }
            setPlayerMode('zoro');

            console.log(`[PlayerComponent] Zoro path â€” epId=${resolvedEpId} trying dub first then sub`);

            const zoroTitles = [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);

            // Helper: attempt one Zoro category and return parsed response or null
            const tryZoro = async (category) => {
                // â”€â”€ Guard: don't re-resolve if we just did the exact same thing â”€â”€
                const zoroResKey = `${id}-${epNum}-Zoro-${category}-${resolvedEpId}`;
                if (lastResolvedRef.current === zoroResKey) {
                    console.log(`[PlayerComponent] Skipping Zoro resolution â€” already resolved for ${zoroResKey}`);
                    return null;
                }
                lastResolvedRef.current = zoroResKey;

                try {
                    const result = await resolveSource({
                        zoroEpisodeId: resolvedEpId,
                        aniflixMatch: aniflixMatchRef.current,
                        episodeNumber: parseInt(epNum),
                        language: category === 'dub' ? 'english' : 'sub',
                        server: 'Zoro',
                        quality: 'hd-2',
                        titles: zoroTitles,
                    });
                    const response = result?.data || result;
                    if (!response?.sources?.length) return null;
                    const url =
                        response.sources.find(i => i.quality === "default" || i.quality === "auto")?.url ||
                        response.sources.find(i => i.quality === "1080p")?.url ||
                        response.sources.find(i => i.type === "hls" || i.isM3U8)?.url ||
                        response.sources[0]?.url;
                    if (!url) return null;
                    return { url, response, category };
                } catch {
                    return null;
                }
            };

            // Try dub first, silently fall back to sub
            let zoroResult = await tryZoro('dub');
            if (!zoroResult) {
                console.log('[PlayerComponent] Zoro dub unavailable, falling back to sub');
                zoroResult = await tryZoro('sub');
            }

            if (zoroResult) {
                const { url: sources, response, category: usedCategory } = zoroResult;
                console.log(`[PlayerComponent] âœ“ Zoro ${usedCategory} resolved: ${sources.slice(0, 60)}...`);
                const download = response?.download;
                const subtitlesArray = response.tracks || response.subtitles || [];
                const reFormSubtitles = subtitlesArray.map((i) => ({
                    src: i?.file || i?.url,
                    label: i?.label || i?.lang,
                    kind: i?.kind || (i?.lang?.toLowerCase() === "thumbnails" ? "thumbnails" : "subtitles"),
                    default: i?.default || (i?.lang === "English"),
                }));

                let skiptime = [];
                if (response?.intro?.end > 0) skiptime.push({ startTime: response.intro.start, endTime: response.intro.end, text: 'Opening' });
                if (response?.outro?.end > 0) skiptime.push({ startTime: response.outro.start, endTime: response.outro.end, text: 'Ending' });

                setSrc(sources);
                setCurrentSubdub(usedCategory);
                setSubtitles(reFormSubtitles.filter(s => s.kind !== 'thumbnails'));
                setThumbnails(reFormSubtitles.filter(s => s.kind === 'thumbnails'));
                setSkipTimes(skiptime);
                lastZoroKeyRef.current = response?._zoroKey || null;
                zoroRetryRef.current = 0;
                useNowPlaying.setState({
                    nowPlaying: {
                        download: download || null,
                        skiptimes: skiptime,
                        epId: epId || null,
                        provider: 'Bellion',
                        epNum: epNum || null,
                        subtype: usedCategory,
                        src: sources,
                        isAniflix: false,
                    },
                });
                saveIframeHistory(usedCategory === 'dub' ? 'Bellion' : 'Bellion'); // just call it
                setLoading(false);
                return;
            }

            if (!isAnimePaheServer) {
                const beruServer = getServers().find((srv) => srv.type === 'animepahe');
                if (beruServer && serverAvailability['AnimePahe'] === true) {
                    import('sonner').then(({ toast }) => toast.error('Zoro unavailable. Auto-switching to AnimePahe', { duration: 3000, id: 'zoro-failover' }));
                    setSelectedServer(beruServer);
                    setDubLanguage(currentSubdub === 'dub' ? 'english' : 'sub');
                    return;
                }
            }

            // All paths exhausted
            console.error(`[PlayerComponent] All sources exhausted for ep${epNum}`);
            setError(true);
            setLoading(false);
            useNowPlaying.setState({
                nowPlaying: {
                    download: null,
                    skiptimes: [],
                    epId: epId || null,
                    provider: 'Bellion',
                    epNum: epNum || null,
                    subtype: subdub || null,
                },
            });
        };

        fetchSources();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, epNum, selectedServer, resolvedEpId, prefetchDone, routeTypeParam, dubLanguage, serverAvailability, isAniflixServer, isAnimePaheServer, serverName, epId, manualHindiServer, bundleEpisode, routeServerHint, setManualHindiServer, animePaheSourceHint, manualHindiNormalized, serverAvailabilityKey, canUseZoroForEpisode]);

    useEffect(() => {
        if (!Array.isArray(episodeData) || !epNum) return;
        const currentNum = Number.parseInt(epNum, 10);
        const previousep = normalizeEpisode(
            episodeData.find((entry) => getEpisodeNumber(entry) === currentNum - 1)
        );
        const nextep = normalizeEpisode(
            episodeData.find((entry) => getEpisodeNumber(entry) === currentNum + 1)
        );
        const currentep = normalizeEpisode(
            episodeData.find((entry) => getEpisodeNumber(entry) === currentNum)
        );
        setGroupedEp({ previousep, currentep, nextep });
    }, [episodeData, epId, provider, epNum, subdub]);

    return (
        <div className='relative z-20 overflow-visible xl:w-[99%]' id="player-container">
            <div>
                <div className="relative w-full aspect-video rounded-[8px] overflow-visible">

                    {/* â”€â”€ Zoro Vidstack player â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
                    {!error && playerMode === 'zoro' && src && (
                        <div className="h-full w-full">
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

                    {/* â”€â”€ AnimePahe (Beru) iframe + quality selector â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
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

                            {/* Quality badge + dropdown â€” top left */}
                            {animePaheSources.length > 0 && (
                                <div className="absolute top-2 left-2 z-20">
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

                                    {/* Dropdown menu */}
                                    {showQualityMenu && (
                                        <div
                                            className="absolute top-full left-0 mt-1 min-w-[130px] rounded-lg overflow-hidden border shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
                                            style={{ background: 'rgba(10,10,14,0.9)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(8px)' }}
                                        >
                                            {/* Sub sources */}
                                            {animePaheSources.filter(s => !s.isDub).length > 0 && (
                                                <>
                                                    <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30">Sub</div>
                                                    {animePaheSources.filter(s => !s.isDub).map((src, i) => (
                                                        <button
                                                            key={`sub-${src.resolution}-${i}`}
                                                            onClick={() => {
                                                                setAnimePaheQuality(src);
                                                                setAnimePaheEmbedUrl(src.embed);
                                                                setShowQualityMenu(false);
                                                            }}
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
                                            {/* Dub sources */}
                                            {animePaheSources.filter(s => s.isDub).length > 0 && (
                                                <>
                                                    <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-white/30 border-t border-white/5">Dub</div>
                                                    {animePaheSources.filter(s => s.isDub).map((src, i) => (
                                                        <button
                                                            key={`dub-${src.resolution}-${i}`}
                                                            onClick={() => {
                                                                setAnimePaheQuality(src);
                                                                setAnimePaheEmbedUrl(src.embed);
                                                                setShowQualityMenu(false);
                                                            }}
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
                        </div>
                    )}

                    {/* â”€â”€ Aniflix iframe embed â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
                    {!error && playerMode === 'aniflix' && !loading && aniflixEmbedUrl && (
                        <div className="h-full w-full relative overflow-hidden rounded-[8px]">
                            <iframe
                                key={aniflixEmbedUrl}
                                src={aniflixEmbedUrl}
                                className="w-full h-full border-0"
                                allowFullScreen
                                allow="autoplay; fullscreen; picture-in-picture"
                                title={`Episode ${epNum} - Hindi Dub (${aniflixServerName})`}
                                onLoad={() => {
                                    aniflixReadyRef.current = true;
                                    clearAniflixIframeTimeout();
                                    setIsPlayerReady(true);
                                }}
                                onError={handleAniflixIframeFailure}
                            />
                            <div
                                className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold text-white/80 backdrop-blur-sm border"
                                style={{ background: `${activeServerTheme}33`, borderColor: `${activeServerTheme}55` }}
                            >
                                {aniflixServerName} · Hindi Dub
                            </div>
                        </div>
                    )}

                    {/* â”€â”€ Loading / Error overlay â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
                    <AnimatePresence>
                        {(error || showBuffer) && (
                            <motion.div
                                initial={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.5 }}
                                className="absolute inset-0 z-20 h-full w-full flex items-center justify-center rounded-[8px] overflow-hidden"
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

                                {error ? (
                                    <div className='relative z-30 w-full h-full flex items-center justify-center p-4'>
                                        <div className="bg-black/55 backdrop-blur-lg border border-white/15 p-8 rounded-2xl shadow-[0_18px_45px_rgba(0,0,0,0.45)] max-w-md w-full text-center space-y-4">
                                            <div className="flex justify-center">
                                                <div className="bg-red-500/20 p-4 rounded-full">
                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-10 h-10 text-red-500">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                                                    </svg>
                                                </div>
                                            </div>
                                            <h2 className="text-2xl font-bold text-white tracking-tight">Stream Unavailable</h2>
                                            <p className="text-white/70 text-sm leading-relaxed">
                                                This episode is unavailable on the current server. Please try switching to a different server.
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
                                                    : playerMode === 'animepahe'
                                                        ? 'Loading Beru...'
                                                        : cloudioMode
                                                            ? `Loading Cloudio HLS...`
                                                            : 'Initializing Player...'}
                                            </p>
                                            {currentEpisodeTitle && (
                                                <p className="text-white/60 text-sm max-w-[300px] truncate">
                                                    {currentEpisodeTitle}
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
