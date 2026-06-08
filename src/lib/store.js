import { create } from "zustand";
import { persist } from 'zustand/middleware'
import { serverNameToSegment, normalizeServerName, normalizeWatchType } from "@/utils/watchUrl";

export const DEFAULT_SETTINGS = {
    autoplay: false,
    autoskip: false,
    autonext: false,
    load: 'idle',
    audio: false,
    herotrailer: true,
    ambilight: true, 
    playerUI: 'jwplayer-s2',
    playerUIPinned: false,
    nextDelay: 5,
    continueWatchingLayout: 'toast', // 'toast' | 'stacked' | 'both' (mobile only)
    playbackPriority: 'hindi-english-sub',
    collapseLanguageUI: true,
    hideAdultContent: false,
    hindiOnlyMode: 'all', // 'all' | 'hin' — global content language filter
    homeLayoutMode: 'default', // 'default' | 'custom'
    homeLayoutOrder: [],
    homeLayoutHidden: {},
};

const normalizeServerIdentity = (server) => {
    if (!server) return null;
    return {
        name: String(server?.name || '').trim().toLowerCase(),
        type: String(server?.type || '').trim().toLowerCase(),
    };
};

const isSameServerSelection = (a, b) => {
    const left = normalizeServerIdentity(a);
    const right = normalizeServerIdentity(b);
    if (!left && !right) return true;
    if (!left || !right) return false;
    return left.name === right.name && left.type === right.type;
};

export const useSettings = create(
    persist(
        (set) => ({
            settings: { ...DEFAULT_SETTINGS },
            setSettings: (settings) => set({ settings }),
            updateSettings: (patch) => set((state) => ({
                settings: {
                    ...state.settings,
                    ...(typeof patch === "function" ? patch(state.settings) : patch),
                },
            })),
            resetSettings: () => set({ settings: { ...DEFAULT_SETTINGS } }),
        }),
        {
            name: "settings",
        }
    )
);

export const useTitle = create(
    persist(
        (set) => ({
            animetitle: 'english',
            setAnimeTitle: (animetitle) => set({ animetitle }),
        }),
        {
            name: "selectedLanguage",
        }
    )
);

export const useSubtype = create(
    persist(
        (set) => ({
            currentAnimeId: null,
            subtype: 'sub',
            setSubType: (subtype, animeId = null) => set((state) => {
                const nextAnimeId = animeId === null || animeId === undefined
                    ? state.currentAnimeId
                    : String(animeId);
                if (state.subtype === subtype && state.currentAnimeId === nextAnimeId) {
                    return state;
                }
                return { subtype, currentAnimeId: nextAnimeId };
            }),
            syncAnimeScope: (animeId, initialSubtype = 'sub') => set((state) => {
                const nextAnimeId = animeId === null || animeId === undefined
                    ? null
                    : String(animeId);
                const normalizedSubtype = initialSubtype === 'sub' ? 'sub' : 'dub';
                if (state.currentAnimeId === nextAnimeId) {
                    return state;
                }
                return {
                    currentAnimeId: nextAnimeId,
                    subtype: normalizedSubtype,
                };
            }),
        }),
        {
            name: "selectedType",
        }
    )
);

export const useSearchbar = create(
    (set) => ({
        Isopen: false,
        setSubType: (Isopen) => set({ Isopen }),
    }),
);

export const useNowPlaying = create(
    (set) => ({
        nowPlaying: {},
        setNowPlaying: (nowPlaying) => set({ nowPlaying }),
    }),
);

const DEFAULT_ECONOMY_WATCH_SESSION = {
    active: false,
    blocked: false,
    blockedReason: null,
    controlled: false,
    sourceName: null,
    sourceType: null,
    pointsRemaining: 0,
    secondsToNextPoint: 60,
    unlimitedUntil: null,
    sessionId: null,
    startedAt: null,
    lastTickAt: null,
    showBanner: false,
    message: null,
};

export const useEconomyStore = create((set) => ({
    wallet: null,
    watchSession: { ...DEFAULT_ECONOMY_WATCH_SESSION },
    setWallet: (wallet) => set({ wallet }),
    patchWallet: (patch) => set((state) => ({
        wallet: {
            ...(state.wallet || {}),
            ...(typeof patch === 'function' ? patch(state.wallet || {}) : patch || {}),
        },
    })),
    setWatchSession: (patch) => set((state) => {
        const nextPatch = typeof patch === 'function' ? patch(state.watchSession) : patch;
        return {
            watchSession: {
                ...state.watchSession,
                ...(nextPatch || {}),
            },
        };
    }),
    resetWatchSession: () => set({ watchSession: { ...DEFAULT_ECONOMY_WATCH_SESSION } }),
}));

export const useHomeLayoutEditor = create(
    (set) => ({
        isOpen: false,
        source: null,
        open: (source = "nav") => set({ isOpen: true, source }),
        close: () => set({ isOpen: false, source: null }),
    }),
);

export const useServerConfig = create(
    (set) => ({
        currentAnimeId: null,
        selectedServer: null,
        selectedServers: { eng: null, sub: null, hindi: null },
        setSelectedServer: (selectedServer, animeId = null, lang = null) => set((state) => {
            const nextAnimeId = animeId === null || animeId === undefined
                ? state.currentAnimeId
                : String(animeId);

            const resolvedLang = lang || (selectedServer?.language === 'hindi' ? 'hindi' : (selectedServer?.type === 'animepahe' || selectedServer?.type === 'zoro' || selectedServer?.type === 'reanime' ? 'eng' : 'sub'));

            const currentLangServer = state.selectedServers?.[resolvedLang] || null;

            if (isSameServerSelection(state.selectedServer, selectedServer) && isSameServerSelection(currentLangServer, selectedServer)) {
                if (state.currentAnimeId === nextAnimeId) {
                    return state;
                }
                // Keep the existing server object stable when only the anime scope changes.
                // This avoids rerunning effects that depend on selectedServer identity.
                return {
                    currentAnimeId: nextAnimeId,
                };
            }
            return {
                currentAnimeId: nextAnimeId,
                selectedServer,
                selectedServers: {
                    ...state.selectedServers,
                    [resolvedLang]: selectedServer
                }
            };
        }),
        // 'sub' | 'dub' | 'hindi' — desired audio track for the Zoro path
        dubLanguage: 'sub',
        setDubLanguage: (dubLanguage, animeId = null) => set((state) => {
            const nextAnimeId = animeId === null || animeId === undefined
                ? state.currentAnimeId
                : String(animeId);
            if (state.dubLanguage === dubLanguage && state.currentAnimeId === nextAnimeId) {
                return state;
            }
            return {
                currentAnimeId: nextAnimeId,
                dubLanguage,
            };
        }),
        // Manual Hindi server preference (keeps user choice from snapping back)
        manualHindiServer: null,
        setManualHindiServer: (serverName, animeId = null) => set((state) => {
            const nextAnimeId = animeId === null || animeId === undefined
                ? state.currentAnimeId
                : String(animeId);
            const normalizedServerName = serverName
                ? (normalizeServerName(serverName) || serverName)
                : null;
            if (state.manualHindiServer === normalizedServerName && state.currentAnimeId === nextAnimeId) {
                return state;
            }
            return {
                currentAnimeId: nextAnimeId,
                manualHindiServer: normalizedServerName,
            };
        }),
        clearManualHindiServer: () => set((state) => (
            state.manualHindiServer ? { manualHindiServer: null } : state
        )),
        syncAnimeScope: (animeId, defaults = {}) => set((state) => {
            const nextAnimeId = animeId === null || animeId === undefined
                ? null
                : String(animeId);
            const nextSelectedServer = defaults.selectedServer ?? null;
            const resolvedSelectedServer = isSameServerSelection(state.selectedServer, nextSelectedServer)
                ? state.selectedServer
                : nextSelectedServer;
            const nextDubLanguage = defaults.dubLanguage ?? 'sub';
            const nextManualHindiServer = defaults.manualHindiServer
                ? (normalizeServerName(defaults.manualHindiServer) || defaults.manualHindiServer)
                : null;
            if (
                state.currentAnimeId === nextAnimeId &&
                state.dubLanguage === nextDubLanguage &&
                state.manualHindiServer === nextManualHindiServer &&
                isSameServerSelection(state.selectedServer, resolvedSelectedServer)
            ) {
                return state;
            }
            return {
                currentAnimeId: nextAnimeId,
                selectedServer: resolvedSelectedServer,
                dubLanguage: nextDubLanguage,
                manualHindiServer: nextManualHindiServer,
            };
        }),
        resetServerConfig: (animeId = null, defaults = {}) => set((state) => {
            const nextAnimeId = animeId === null || animeId === undefined
                ? null
                : String(animeId);
            const nextSelectedServer = defaults.selectedServer ?? null;
            const resolvedSelectedServer = isSameServerSelection(state.selectedServer, nextSelectedServer)
                ? state.selectedServer
                : nextSelectedServer;
            const nextDubLanguage = defaults.dubLanguage ?? 'sub';
            const nextManualHindiServer = defaults.manualHindiServer
                ? (normalizeServerName(defaults.manualHindiServer) || defaults.manualHindiServer)
                : null;
            if (
                state.currentAnimeId === nextAnimeId &&
                state.dubLanguage === nextDubLanguage &&
                state.manualHindiServer === nextManualHindiServer &&
                isSameServerSelection(state.selectedServer, resolvedSelectedServer)
            ) {
                return state;
            }
            return {
                currentAnimeId: nextAnimeId,
                selectedServer: resolvedSelectedServer,
                dubLanguage: nextDubLanguage,
                manualHindiServer: nextManualHindiServer,
            };
        }),
    })
);

export const useDataInfo = create(
    (set) => ({
        dataInfo: {},
        setDataInfo: (dataInfo) => set({ dataInfo }),
    }),
);

export const useAccentColor = create(
    (set) => ({
        accentColor: 'rgb(var(--primary-color))', // Default theme color
        setAccentColor: (accentColor) => set({ accentColor }),
    }),
);

// ── Server availability (set by PlayerComponent after prefetch, read by WatchInfoSection) ──
// availability: { Filemoon: true|false, RpmShare: true|false, Cloudio: true|false }
// prefetchDone: false until the first prefetch completes
export const useServerAvailability = create(
    (set) => ({
        availability: {},
        prefetchDone: false,
        setAvailability: (availability) => set({ availability, prefetchDone: true }),
        resetAvailability: () => set({ availability: {}, prefetchDone: false }),
    }),
);

// Global episode store to share data between Info and Watch pages
export const useEpisodeStore = create(
    (set) => ({
        animeId: null,
        episodes: null,
        setEpisodes: (id, episodes) => set((state) => {
            const nextAnimeId = String(id);
            if (state.animeId === nextAnimeId && state.episodes === episodes) {
                return state;
            }
            return { animeId: nextAnimeId, episodes };
        }),
        clearEpisodes: () => set({ animeId: null, episodes: null }),
    })
);

// Aggregated episode bundle store (from /api/anime/episodes)
export const useEpisodeBundleStore = create(
    (set) => ({
        anilistId: null,
        bundle: null,
        loading: false,
        setBundle: (id, bundle) => set((state) => {
            const nextAnilistId = String(id);
            if (state.anilistId === nextAnilistId && state.bundle === bundle && !state.loading) {
                return state;
            }
            return { anilistId: nextAnilistId, bundle, loading: false };
        }),
        clearBundle: () => set({ anilistId: null, bundle: null, loading: false }),
    })
);

// Watch route state for in-page episode switching (no full route transition).
// Values mirror the watch URL but live client-side so only player/info/list update.
export const useWatchRoute = create(
    (set) => ({
        animeId: null,
        epNum: null,
        epId: null,
        type: 'sub',
        server: null,
        setRoute: (route) => set((state) => {
            if (!route) return state;

            const nextAnimeId = route.animeId !== undefined 
                ? (route.animeId === null ? null : String(route.animeId)) 
                : state.animeId;
            const nextEpNum = route.epNum !== undefined 
                ? (route.epNum === null ? null : String(route.epNum)) 
                : state.epNum;
            const nextEpId = route.epId !== undefined 
                ? (route.epId === null ? null : String(route.epId)) 
                : state.epId;
            const nextType = route.type !== undefined 
                ? (normalizeWatchType(route.type) || 'sub') 
                : state.type;
            const nextServer = route.server !== undefined 
                ? (route.server ? serverNameToSegment(route.server) || null : null) 
                : state.server;

            const unchanged =
                state.animeId === nextAnimeId &&
                state.epNum === nextEpNum &&
                state.epId === nextEpId &&
                state.type === nextType &&
                state.server === nextServer;

            if (unchanged) return state;

            return {
                ...state,
                animeId: nextAnimeId,
                epNum: nextEpNum,
                epId: nextEpId,
                type: nextType,
                server: nextServer,
            };
        }),
        resetRoute: () => set({
            animeId: null,
            epNum: null,
            epId: null,
            type: 'sub',
            server: null,
        }),
    }),
);

// Performance/motion profile (computed client-side; not persisted)
export const usePerf = create((set) => ({
    ready: false,
    tier: 'mid', // 'low' | 'mid' | 'high'
    prefersReducedMotion: false,
    saveData: false,
    effectiveType: '',
    deviceMemory: null,
    hardwareConcurrency: null,
    motionEnabled: true,
    motionDurationFactor: 1,
    motionIntensity: 1,
    heroProgressMs: 45000,
    allowHeroTrailer: true,
    allowAutoSlide: true,
    allowCarouselMotion: true,
    smoothScroll: true,
    setPerf: (perf) => set((state) => ({ ...state, ...perf, ready: true })),
}));
