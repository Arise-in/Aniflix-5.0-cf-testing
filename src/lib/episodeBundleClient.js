"use client";

import { cacheEpisodeBundle, getEpisodeBundleCache } from "@/lib/cacheManager";
import { normalizeServerName } from "@/utils/watchUrl";

const inFlight = new Map();

export async function fetchEpisodeBundle({ anilistId, animeTitle, titles = [], forceRefresh = false } = {}) {
  if (!anilistId || !animeTitle) return null;
  const cacheKey = String(anilistId);
  const staleBundle = await getEpisodeBundleCache(cacheKey);

  if (!forceRefresh) {
    if (staleBundle) return staleBundle;
  }

  if (inFlight.has(cacheKey)) {
    return inFlight.get(cacheKey);
  }

  const params = new URLSearchParams();
  params.set("anilistId", String(anilistId));
  params.set("animeTitle", animeTitle);
  (titles || []).filter(Boolean).forEach((t) => params.append("titles[]", t));

  const promise = fetch(`/api/anime/episodes?${params.toString()}`)
    .then(async (res) => {
      if (!res.ok) return staleBundle;
      const json = await res.json();
      if (json) {
        await cacheEpisodeBundle(cacheKey, json);
      }
      return json || staleBundle;
    })
    .catch(() => staleBundle)
    .finally(() => {
      inFlight.delete(cacheKey);
    });

  inFlight.set(cacheKey, promise);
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
  if (!availability.Anikai && bundleEpisode?.zoro_episode_id) {
    availability.Anikai = true;
  }
  if (!availability.animekai && bundleEpisode?.zoro_episode_id) {
    availability.animekai = true;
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
  if (zoroSub.length || zoroDub.length) {
    providers.push({
      providerId: "Anikai",
      episodes: {
        sub: zoroSub,
        dub: zoroDub,
      },
    });
  } else {
    const hindiServerNames = Object.keys(hindiByServer);
    if (hindiServerNames.length > 0) {
      const serverName = hindiServerNames[0];
      providers.push({
        providerId: serverName,
        episodes: hindiByServer[serverName],
      });
    } else if (beruEpisodes.length > 0) {
      providers.push({
        providerId: "AnimePahe",
        episodes: beruEpisodes,
      });
    }
  }

  return { providers, episodes };
}
