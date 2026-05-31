"use client";

import { cacheEpisodeBundle, getEpisodeBundleCache } from "@/lib/cacheManager";
import { normalizeServerName } from "@/utils/watchUrl";

const inFlight = new Map();

function createTraceId(anilistId) {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${anilistId || "na"}:${suffix}`;
}

function serializeError(error) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ? error.stack.split("\n").slice(0, 3).join("\n") : null,
    };
  }

  return {
    message: String(error || "unknown error"),
  };
}

function truncateForLog(value, max = 400) {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function decodeTokenExp(token) {
  try {
    if (!token || !token.startsWith("pahetk:")) return null;
    const parts = token.slice("pahetk:".length).split(".");
    if (parts.length < 2) return null;
    const base64Url = parts[0];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    const parsed = JSON.parse(jsonPayload);
    return parsed?.exp || null;
  } catch (err) {
    console.warn("Error decoding token exp:", err);
    return null;
  }
}

export function isEpisodeTokenExpired(episode) {
  if (!episode) return true;

  // Check in animepahe_links
  if (Array.isArray(episode.animepahe_links)) {
    for (const link of episode.animepahe_links) {
      if (typeof link === 'string' && link.startsWith('pahetk:')) {
        const exp = decodeTokenExp(link);
        if (!exp || exp - 60 * 1000 < Date.now()) {
          return true; // Expired or expiring soon
        }
      }
    }
  }

  // Check in servers.eng / servers.jap
  const serverLists = [
    ...(episode.servers?.eng || []),
    ...(episode.servers?.jap || []),
  ];
  for (const entry of serverLists) {
    const canonical = normalizeServerName(entry?.server_name || entry?.server_alias || entry?.name);
    if (canonical === "AnimePahe" && typeof entry?.link === 'string' && entry.link.startsWith('pahetk:')) {
      const exp = decodeTokenExp(entry.link);
      if (!exp || exp - 60 * 1000 < Date.now()) {
        return true; // Expired or expiring soon
      }
    }
  }

  return false;
}

function shouldRefreshBundleForEpisode(bundle, episodeNumber) {
  const target = Number.parseInt(episodeNumber, 10);
  if (!bundle || !Number.isFinite(target) || target <= 0) return false;

  const episode = getBundleEpisode(bundle, target);
  if (!episode) return true;
  if (!episode?.animepahe_ids?.mal_id && !episode?.animepahe_mal_id) return true;
  if (!Array.isArray(episode?.animepahe_links) || episode.animepahe_links.length === 0) return true;

  if (isEpisodeTokenExpired(episode)) return true;

  return !episode.thumbnail;
}

export async function fetchEpisodeBundle({ anilistId, animeTitle, titles = [], malId = null, episodeNumber = null, forceRefresh = false } = {}) {
  if (!anilistId || !animeTitle) return null;
  const cacheKey = String(anilistId);
  const requestEpisodeNumber = Number.parseInt(episodeNumber, 10);
  const requestKey =
    Number.isFinite(requestEpisodeNumber) && requestEpisodeNumber > 0
      ? `${cacheKey}:${requestEpisodeNumber}`
      : cacheKey;
  const staleBundle = await getEpisodeBundleCache(cacheKey);
  const traceId = createTraceId(anilistId);

  if (!forceRefresh) {
    if (staleBundle && !shouldRefreshBundleForEpisode(staleBundle, episodeNumber)) {
      return staleBundle;
    }
  }

  if (inFlight.has(requestKey)) {
    return inFlight.get(requestKey);
  }

  const params = new URLSearchParams();
  params.set("anilistId", String(anilistId));
  params.set("animeTitle", animeTitle);
  if (malId) params.set("malId", String(malId));
  if (episodeNumber) params.set("ep", String(episodeNumber));
  (titles || []).filter(Boolean).forEach((t) => params.append("titles[]", t));

  console.log(`[EpisodeBundleClient][${traceId}] fetch start`, {
    anilistId,
    animeTitle,
    malId,
    episodeNumber,
    titleCount: titles.length,
    forceRefresh,
  });

  const promise = (async () => {
    // Try up to 2 times for deployment resilience
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
        const apiUrl = workerUrl ? `${workerUrl}/api/anime/episodes?${params.toString()}` : `/api/anime/episodes?${params.toString()}`;
        const res = await fetch(apiUrl, {
          cache: "no-store",
        });
        
        const routeTraceId = res.headers.get("x-debug-request-id");
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          console.error(`[EpisodeBundleClient][${traceId}] fetch failed attempt ${attempt}`, {
            status: res.status,
            routeTraceId,
            body: truncateForLog(body),
          });
          
          if (attempt === 1) {
            await new Promise(r => setTimeout(r, 300));
            continue;
          }
          return staleBundle;
        }

        const json = await res.json();
        console.log(`[EpisodeBundleClient][${traceId}] fetch ok`, {
          routeTraceId,
          episodeCount: json?.anime?.episode_count ?? null,
        });
        if (json) {
          await cacheEpisodeBundle(cacheKey, json);
        }
        return json || staleBundle;
      } catch (error) {
        console.error(`[EpisodeBundleClient][${traceId}] network error attempt ${attempt}`, serializeError(error));
        if (attempt === 1) {
          await new Promise(r => setTimeout(r, 300));
          continue;
        }
        return staleBundle;
      }
    }
    return staleBundle;
  })()
    .finally(() => {
      inFlight.delete(requestKey);
    });

  inFlight.set(requestKey, promise);
  return promise;
}

export function getBundleEpisode(bundle, epNum) {
  if (!bundle?.anime?.episodes || !epNum) return null;
  const target = Number.parseInt(epNum, 10);
  if (!Number.isFinite(target)) return null;
  return bundle.anime.episodes.find((ep) => Number(ep.ep_no) === target) || null;
}

export function buildServerAvailability(bundleEpisode) {
  const availability = {};
  if (bundleEpisode?.servers) {
    for (const list of Object.values(bundleEpisode.servers)) {
      for (const entry of list || []) {
        const canonical = normalizeServerName(entry.server_name || entry.server_alias || entry.name);
        if (canonical) availability[canonical] = true;
      }
    }
  }
  if (Array.isArray(bundleEpisode?.animepahe_links) && bundleEpisode.animepahe_links.length > 0) {
    availability.AnimePahe = true;
  }
  return availability;
}

function extractAnimePaheLink(bundleEpisode) {
  if (Array.isArray(bundleEpisode?.animepahe_links) && bundleEpisode.animepahe_links.length > 0) {
    return bundleEpisode.animepahe_links[0];
  }

  const serverLists = [
    ...(bundleEpisode?.servers?.eng || []),
    ...(bundleEpisode?.servers?.jap || []),
  ];
  const animePaheEntry = serverLists.find(
    (entry) => normalizeServerName(entry?.server_name || entry?.server_alias || entry?.name) === "AnimePahe",
  );
  return animePaheEntry?.link || null;
}

function normalizeEpisodeForUI(bundleEpisode) {
  if (!bundleEpisode) return null;
  const num = Number.parseInt(bundleEpisode.ep_no, 10);
  return {
    number: Number.isFinite(num) ? num : bundleEpisode.ep_no,
    title: bundleEpisode.ep_title || `Episode ${bundleEpisode.ep_no}`,
    description: bundleEpisode.synopsis || "",
    img: bundleEpisode.thumbnail || null,
    rating: bundleEpisode.rating || null,
    isFiller: bundleEpisode.is_filler === true,
    isHindi: Array.isArray(bundleEpisode.servers?.hindi) && bundleEpisode.servers.hindi.length > 0,
  };
}

export function buildLegacyEpisodeProviders(bundle) {
  if (!bundle?.anime?.episodes) return { providers: [], episodes: [] };

  const episodes = bundle.anime.episodes;
  const zoroSub = [];
  const zoroDub = [];
  const hindiByServer = {};
  const beruEpisodes = [];

  for (const ep of episodes) {
    const base = normalizeEpisodeForUI(ep);
    if (!base) continue;

    const zoroSubEntry = (ep.servers?.jap || []).find(
      (s) => normalizeServerName(s.server_name || s.server_alias) === "Anikai",
    );
    const zoroDubEntry = (ep.servers?.eng || []).find(
      (s) => normalizeServerName(s.server_name || s.server_alias) === "Anikai",
    );

    if (zoroSubEntry?.link) {
      zoroSub.push({
        ...base,
        id: zoroSubEntry.link,
        episodeId: zoroSubEntry.link,
      });
    }
    if (zoroDubEntry?.link) {
      zoroDub.push({
        ...base,
        id: zoroDubEntry.link,
        episodeId: zoroDubEntry.link,
      });
    }

    for (const entry of ep.servers?.hindi || []) {
      const canonical = normalizeServerName(entry.server_name || entry.server_alias) || entry.server_name;
      if (!canonical) continue;
      if (!hindiByServer[canonical]) hindiByServer[canonical] = [];
      hindiByServer[canonical].push({
        ...base,
        id: null,
        episodeId: null,
        embedUrl: entry.link,
        serverLink: entry.link,
      });
    }

    const beruLink = extractAnimePaheLink(ep);

    if (beruLink) {
      beruEpisodes.push({
        ...base,
        id: null,
        episodeId: null,
        animePaheSession: beruLink,
      });
    }
  }

  const providers = [];

  // 1. Add Hindi providers first (priority)
  const hindiServerNames = Object.keys(hindiByServer);
  for (const serverName of hindiServerNames) {
    providers.push({
      providerId: serverName,
      episodes: hindiByServer[serverName],
    });
  }

  // 2. Add AnimePahe (Beru)
  if (beruEpisodes.length > 0) {
    providers.push({
      providerId: "AnimePahe",
      episodes: beruEpisodes,
    });
  }

  // 3. Add Anikai (Zoro/AnimeKai)
  const hasZoro = zoroSub.length || zoroDub.length;
  if (hasZoro) {
    providers.push({
      providerId: "Anikai",
      episodes: {
        sub: zoroSub,
        dub: zoroDub,
      },
    });
  }

  return { providers, episodes };
}
