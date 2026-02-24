import { create } from "zustand";
import { persist } from 'zustand/middleware'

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
                nextDelay: 5,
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
    persist(
        (set) => ({
            selectedServer: null,
            setSelectedServer: (selectedServer) => set({ selectedServer }),
            // 'sub' | 'dub' | 'hindi' — desired audio track for the Zoro path
            dubLanguage: 'sub',
            setDubLanguage: (dubLanguage) => set({ dubLanguage }),
        }),
        {
            name: "selectedServer",
        }
    )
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