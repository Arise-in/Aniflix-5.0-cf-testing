import { create } from "zustand";
import { persist } from 'zustand/middleware'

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
            settings: {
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
            },
            setSettings: (settings) => set({ settings }),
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
            subtype: 'sub',
            setSubType: (subtype) => set({ subtype }),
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

export const useServerConfig = create(
    (set) => ({
        selectedServer: null,
        setSelectedServer: (selectedServer) => set((state) => (
            isSameServerSelection(state.selectedServer, selectedServer)
                ? state
                : { selectedServer }
        )),
        // 'sub' | 'dub' | 'hindi' — desired audio track for the Zoro path
        dubLanguage: 'sub',
        setDubLanguage: (dubLanguage) => set((state) => (
            state.dubLanguage === dubLanguage ? state : { dubLanguage }
        )),
        // Manual Hindi server preference (keeps user choice from snapping back)
        manualHindiServer: null,
        setManualHindiServer: (serverName) => set((state) => (
            state.manualHindiServer === serverName ? state : { manualHindiServer: serverName }
        )),
        clearManualHindiServer: () => set((state) => (
            state.manualHindiServer ? { manualHindiServer: null } : state
        )),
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
        setBundle: (id, bundle) => set((state) => {
            const nextAnilistId = String(id);
            if (state.anilistId === nextAnilistId && state.bundle === bundle) {
                return state;
            }
            return { anilistId: nextAnilistId, bundle };
        }),
        clearBundle: () => set({ anilistId: null, bundle: null }),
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
            const next = { ...state, ...route };
            const unchanged =
                state.animeId === next.animeId &&
                state.epNum === next.epNum &&
                state.epId === next.epId &&
                state.type === next.type &&
                state.server === next.server;
            return unchanged ? state : next;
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
