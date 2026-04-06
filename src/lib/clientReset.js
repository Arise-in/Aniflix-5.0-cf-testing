"use client";

import { clearAllCache } from "@/lib/cacheManager";
import {
  DEFAULT_SETTINGS,
  useAccentColor,
  useDataInfo,
  useEpisodeBundleStore,
  useEpisodeStore,
  useNowPlaying,
  useSearchbar,
  useServerAvailability,
  useServerConfig,
  useSettings,
  useSubtype,
  useTitle,
  useWatchRoute,
} from "@/lib/store";
import { useThemeStore } from "@/utils/themeStore";

const DEFAULT_ACCENT_COLOR = "rgb(var(--primary-color))";

function clearCookies() {
  if (typeof document === "undefined") return;

  const cookies = document.cookie ? document.cookie.split(";") : [];
  if (!cookies.length) return;

  const host = typeof window !== "undefined" ? window.location.hostname : "";
  const domainParts = host ? host.split(".") : [];
  const domains = new Set(["", host, `.${host}`]);

  for (let i = 0; i < domainParts.length; i++) {
    domains.add(domainParts.slice(i).join("."));
    domains.add(`.${domainParts.slice(i).join(".")}`);
  }

  for (const cookie of cookies) {
    const name = cookie.split("=")[0].trim();
    if (!name) continue;

    for (const domain of domains) {
      try {
        const domainFragment = domain ? `; domain=${domain}` : "";
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domainFragment}`;
      } catch {
        // Best-effort only.
      }
    }
  }
}

async function clearIndexedDbDatabases() {
  if (typeof indexedDB === "undefined") return;

  const deleteDatabase = (name) =>
    new Promise((resolve) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve(true);
      request.onerror = () => resolve(false);
      request.onblocked = () => resolve(false);
    });

  try {
    if (typeof indexedDB.databases === "function") {
      const databases = await indexedDB.databases();
      const names = databases.map((db) => db?.name).filter(Boolean);
      await Promise.all(names.map((name) => deleteDatabase(name)));
      return;
    }
  } catch {
    // Fall back to the app cache database name below.
  }

  await deleteDatabase("AniflixCache");
}

async function clearBrowserStorage() {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.clear();
  } catch {
    // Ignore storage access failures.
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // Ignore storage access failures.
  }

  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Ignore cache storage failures.
  }

  clearCookies();
  await clearIndexedDbDatabases();
}

function resetZustandStores() {
  const settingsStore = useSettings.getState();
  if (typeof settingsStore.resetSettings === "function") {
    settingsStore.resetSettings();
  } else {
    useSettings.setState({ settings: { ...DEFAULT_SETTINGS } });
  }
  useTitle.setState({ animetitle: "english" });
  useSubtype.setState({ currentAnimeId: null, subtype: "sub" });
  const serverConfigStore = useServerConfig.getState();
  if (typeof serverConfigStore.resetServerConfig === "function") {
    serverConfigStore.resetServerConfig();
  }
  const serverAvailabilityStore = useServerAvailability.getState();
  if (typeof serverAvailabilityStore.resetAvailability === "function") {
    serverAvailabilityStore.resetAvailability();
  }
  const episodeStore = useEpisodeStore.getState();
  if (typeof episodeStore.clearEpisodes === "function") {
    episodeStore.clearEpisodes();
  }
  const bundleStore = useEpisodeBundleStore.getState();
  if (typeof bundleStore.clearBundle === "function") {
    bundleStore.clearBundle();
  }
  const watchRouteStore = useWatchRoute.getState();
  if (typeof watchRouteStore.resetRoute === "function") {
    watchRouteStore.resetRoute();
  }
  useNowPlaying.setState({ nowPlaying: {} });
  useDataInfo.setState({ dataInfo: {} });
  useSearchbar.setState({ Isopen: false });
  useAccentColor.setState({ accentColor: DEFAULT_ACCENT_COLOR });
  useThemeStore.setState({ theme: "default" });
}

export async function resetAppClientState() {
  resetZustandStores();
  await clearAllCache();
  await clearBrowserStorage();
}
