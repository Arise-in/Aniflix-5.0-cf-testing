import { cache } from "react";
import { redis } from "@/lib/rediscache";
import { AnimeInfoAnilist } from "@/lib/anilist/watch";
import {
  findAniflixMatchByTitles,
  findAniflixMatchByAnilistId,
  getAniflixDataById,
} from "@/utils/aniflixFetcher";
import { getAniflixEpisodeEmbed } from "@/utils/aniflixEpisodeFetcher";
import {
  findAnimePaheMatch,
  getAnimePaheEpisodeSession,
  getAnimePaheSources,
  resolveAnimePaheEpisodeNumber,
} from "@/utils/animePaheFetcher";
import { buildProtectedAnimePaheLink, buildProtectedFrameUrl, buildProtectedMediaUrl } from "@/lib/playbackTokens";
import { resolveAnilistIdFromSlug } from "@/lib/anilistResolver";
import { protectAniflixEmbedUrl, shouldProtectMedia, isKwikEmbed } from "@/lib/protectedPlayback";

const ONE_HOUR = 60 * 60;
const ONE_DAY = ONE_HOUR * 24;
const ANILIST_INFO_RETRY_DELAYS_MS = [0, 180, 420];

const ANIFLIX_PRIORITY = ["Filemoon", "Cloudio", "RpmShare"];
const ANIFLIX_CNAME_ALIAS_MAP = {
  igris: "Filemoon",
  filemoon: "Filemoon",
  tusk: "RpmShare",
  rpmshare: "RpmShare",
  rpmdshare: "RpmShare",
  tank: "Cloudio",
  aniflix: "Cloudio",
  cloudio: "Cloudio",
};

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveEpisodeTitle(title) {
  if (!title) return null;
  if (typeof title === "string") return title;
  if (typeof title === "number") return String(title);
  if (Array.isArray(title)) {
    for (const entry of title) {
      const resolved = resolveEpisodeTitle(entry);
      if (resolved) return resolved;
    }
    return null;
  }
  if (typeof title === "object") {
    const candidate =
      title.en ||
      title["x-jat"] ||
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

function normalizeTitleText(title) {
  return String(title || "")
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildTitleVariants(titles) {
  const out = new Set();
  for (const raw of titles || []) {
    const base = normalizeTitleText(raw);
    if (!base) continue;
    out.add(base);

    const colonSplit = base.split(":")[0]?.trim();
    const dashSplit = base.split(" - ")[0]?.trim();
    const quoteSplit = base.split('"')[0]?.trim();

    if (colonSplit && colonSplit.length >= 4) out.add(colonSplit);
    if (dashSplit && dashSplit.length >= 4) out.add(dashSplit);
    if (quoteSplit && quoteSplit.length >= 4) out.add(quoteSplit);
  }
  return [...out];
}

export function buildSyntheticData(af) {
  if (!af) return null;
  return {
    id: af?.anilist_id || (af?.aid ? `a${af.aid}` : null),
    title: {
      romaji: af.name || "",
      english: af.name || "",
      native: af.jname || "",
    },
    description: (af.synopsis && af.synopsis !== "N/A") ? af.synopsis : "",
    coverImage: {
      extraLarge: (Array.isArray(af.poster) ? af.poster.find(p => p && p !== "N/A") : null) || null,
      large: (Array.isArray(af.poster) ? af.poster.find(p => p && p !== "N/A") : null) || null,
    },
    bannerImage: (Array.isArray(af.banner) ? af.banner.find(b => b && b !== "N/A") : null) || null,
    genres: Array.isArray(af.genre) ? af.genre.filter(g => g && g !== "N/A") : [],
    episodes: af.total_episodes || null,
    status: af.status ? af.status.toUpperCase() : null,
    format: af.type || null,
    studios: {
      nodes: (af.studio && af.studio !== "N/A") 
        ? String(af.studio).split(",").map(s => ({ name: s.trim() })).filter(n => n.name && n.name !== "N/A")
        : [],
    },
    producers: (af.producers && af.producers !== "N/A")
        ? String(af.producers).split(",").map(s => s.trim()).filter(s => s && s !== "N/A")
        : [],
    trailer: (() => {
      const t = Array.isArray(af.trailer) ? af.trailer.find(x => x && x !== "N/A") : null;
      if (!t) return null;
      const m = t.match(/(?:embed\/|v=|youtu\.be\/)([^?&/]+)/);
      return m ? { id: m[1] } : null;
    })(),
    averageScore: af.imdb_rating && af.imdb_rating !== "N/A" ? Math.round(parseFloat(af.imdb_rating) * 10) : null,
    source: null,
    season: null,
    seasonYear: null,
    duration: null,
    popularity: null,
    countryOfOrigin: null,
    startDate: { year: null, month: null, day: null },
    endDate: { year: null, month: null, day: null },
    nextAiringEpisode: null,
    airing: af.airing || false,
    characters: { edges: [] },
    relations: { edges: [] },
    recommendations: { nodes: [] },
    _isAniflixOnly: true,
    _aniflixAid: af?.aid || null,
    _aniflixData: af,
  };
}

function mergeAniflixAvailabilityIntoAnilist(anilist, af) {
  const synthetic = buildSyntheticData(af);
  if (!anilist) return synthetic;

  const merged = {
    ...anilist,
    _isAniflixOnly: true,
    _aniflixAid: af?.aid || null,
    _aniflixData: af,
  };

  merged.title = {
    ...(synthetic?.title || {}),
    ...(anilist?.title || {}),
  };

  merged.description = anilist?.description || synthetic?.description || "";
  merged.coverImage = {
    ...(synthetic?.coverImage || {}),
    ...(anilist?.coverImage || {}),
  };
  merged.bannerImage = anilist?.bannerImage || synthetic?.bannerImage || null;
  merged.genres = Array.isArray(anilist?.genres) && anilist.genres.length > 0
    ? anilist.genres
    : synthetic?.genres || [];
  merged.episodes = anilist?.episodes || synthetic?.episodes || null;
  merged.status = anilist?.status || synthetic?.status || null;
  merged.format = anilist?.format || synthetic?.format || null;
  merged.studios = anilist?.studios || synthetic?.studios || { nodes: [] };
  merged.producers = anilist?.producers || synthetic?.producers || [];
  merged.trailer = anilist?.trailer || synthetic?.trailer || null;
  merged.averageScore = anilist?.averageScore || synthetic?.averageScore || null;
  merged.relations = anilist?.relations || { edges: [] };
  merged.recommendations = anilist?.recommendations || { nodes: [] };

  return merged;
}

export async function getAniflixInfo(aid) {
  try {
    return await getAniflixDataById(aid);
  } catch (e) {
    console.error("[watch bundle] getAniflixInfo error:", e.message);
    return null;
  }
}

export async function resolveAnilistId(rawId) {
  if (!rawId) return null;
  try {
    return await resolveAnilistIdFromSlug(rawId);
  } catch (err) {
    console.error("[watch bundle] resolveAnilistId error:", err);
    return null;
  }
}

export const getAnizipEpisodes = cache(async (anilistId) => {
  if (!anilistId) return [];
  const cacheKey = `anizip:${anilistId}`;
  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    }
    const url = `https://api.ani.zip/mappings?anilist_id=${anilistId}`;
    const resp = await fetch(url, { next: { revalidate: ONE_DAY } });
    if (!resp.ok) return [];
    const json = await resp.json();
    const episodes = json?.episodes ? Object.values(json.episodes) : [];
    if (redis && episodes.length > 0) {
      await redis.set(cacheKey, JSON.stringify(episodes), "EX", ONE_DAY);
    }
    return episodes;
  } catch {
    return [];
  }
});

export const getAnilistInfo = cache(async (anilistId) => {
  if (!anilistId) return null;
  try {
    const cacheKey = `info_v2:${anilistId}`;
    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed) return parsed;
          await redis.del(cacheKey);
        } catch {
          await redis.del(cacheKey);
        }
      }
    }

    let data = null;
    for (const delayMs of ANILIST_INFO_RETRY_DELAYS_MS) {
      if (delayMs > 0) {
        await wait(delayMs);
      }
      data = await AnimeInfoAnilist(anilistId);
      if (data) break;
    }

    const cacheTime = data?.nextAiringEpisode?.episode ? ONE_HOUR * 2 : ONE_DAY * 45;
    if (redis && data) {
      await redis.set(cacheKey, JSON.stringify(data), "EX", cacheTime);
    }
    return data;
  } catch (error) {
    console.error("[watch bundle] getAnilistInfo error:", error);
    return null;
  }
});

export async function prefetchAniflix({ titles = [], anilistId = null, aid = null, epNum = 1 }) {
  if (!titles.length && !aid && !anilistId) {
    return { match: null, results: {}, availableServers: [], firstAvailable: null };
  }

  const titleVariants = buildTitleVariants(titles);
  let match = null;
  try {
    if (aid && !isNaN(aid)) {
      match = await getAniflixDataById(parseInt(aid, 10));
    } else if (anilistId && !isNaN(anilistId)) {
      match = await findAniflixMatchByAnilistId(String(parseInt(anilistId, 10)));
    } else {
      match = await findAniflixMatchByTitles(titleVariants);
    }

    if (!match && titleVariants.length > 0) {
      match = await findAniflixMatchByTitles(titleVariants);
    }
  } catch (e) {
    console.error("[watch bundle] aniflix match failed:", e.message);
  }

  if (!match) {
    return { match: null, results: {}, availableServers: [], firstAvailable: null };
  }

  const serverEntries = Object.entries(match.servers || {});
  const probeResults = [];
  const activeProbes = serverEntries.filter(([cname, folderId]) => folderId && ANIFLIX_CNAME_ALIAS_MAP[cname.toLowerCase()]);
  
  // Sort probes by priority
  activeProbes.sort((a, b) => {
    const nameA = ANIFLIX_CNAME_ALIAS_MAP[a[0].toLowerCase()];
    const nameB = ANIFLIX_CNAME_ALIAS_MAP[b[0].toLowerCase()];
    return ANIFLIX_PRIORITY.indexOf(nameA) - ANIFLIX_PRIORITY.indexOf(nameB);
  });

  for (const [cname, folderId] of activeProbes) {
    const canonicalName = ANIFLIX_CNAME_ALIAS_MAP[cname.toLowerCase()];
    try {
      const embedUrl = await getAniflixEpisodeEmbed(cname, folderId, epNum);
      if (embedUrl) {
        probeResults.push({
          canonicalName,
          cname,
          available: true,
          embedUrl: embedUrl,
          serverName: canonicalName,
        });
        // Optimization: If we have the top priority server, we could stop.
        // But for bundle completeness we continue for now.
      } else {
        probeResults.push({ canonicalName, cname, available: false });
      }
    } catch (e) {
      probeResults.push({ canonicalName, cname, available: false, error: e.message });
    }
  }
  const results = {};
  for (const r of probeResults) {
    if (!results[r.canonicalName] || (r.available && !results[r.canonicalName].available)) {
      results[r.canonicalName] = r.available
        ? { available: true, embedUrl: r.embedUrl, serverName: r.canonicalName }
        : { available: false };
    }
  }

  for (const sName of ANIFLIX_PRIORITY) {
    if (!results[sName]) results[sName] = { available: false };
  }

  const availableServers = ANIFLIX_PRIORITY.filter((s) => results[s]?.available);
  const firstAvailable = availableServers[0] || null;

  return {
    match: { aid: match.aid, name: match.name, servers: match.servers },
    results,
    availableServers,
    firstAvailable,
  };
}

export async function prefetchAnimePahe({ titles = [], anilistId = null, epNum = 1 }) {
  if (!titles.length) {
    return { match: null, available: false, src: null, downloadUrl: null };
  }

  let match = null;
  try {
    match = await findAnimePaheMatch(titles, anilistId ? parseInt(anilistId, 10) : null);
  } catch (e) {
    console.error("[watch bundle] animepahe match error:", e.message);
  }

  if (!match) {
    return { match: null, available: false, src: null, downloadUrl: null };
  }

  let episodeSession = null;
  try {
    const animePaheEpisodeNumber = await resolveAnimePaheEpisodeNumber(epNum, anilistId);
    const epResult = await getAnimePaheEpisodeSession(match.session, animePaheEpisodeNumber);
    episodeSession = epResult?.episodeSession || null;
  } catch (e) {
    console.error("[watch bundle] animepahe episode session error:", e.message);
  }

  if (!episodeSession) {
    return {
      match: { session: null, title: match.title, animeId: match.animeId },
      available: false,
      src: null,
      downloadUrl: null,
      episodeSession: null,
    };
  }

  let sources = null;
  try {
    console.log("[DEBUG-ANIMEPAHE] Calling getAnimePaheSources for session:", match.session, episodeSession);
    sources = await getAnimePaheSources(match.session, episodeSession);
    console.log("[DEBUG-ANIMEPAHE] getAnimePaheSources returned:", JSON.stringify(sources, null, 2));
  } catch (e) {
    console.error("[watch bundle] animepahe sources error:", e.message);
  }

  if (!sources?.embed && !sources?.src && !(sources?.allSources || []).length) {
    return {
      match: { session: null, title: match.title, animeId: match.animeId },
      available: false,
      src: null,
      downloadUrl: null,
      episodeSession,
    };
  }

  const proxiedSrc = shouldProtectMedia(sources.src, sources.isPlayable) ? await buildProtectedMediaUrl(sources.src, sources.embed || null) : sources.src || null;
  const proxiedAllSources = await Promise.all(
    (sources.allSources || []).map(async (source) => ({
      ...source,
      embed: source?.embed ? await buildProtectedFrameUrl(source.embed) : null,
      proxiedUrl: shouldProtectMedia(source?.url, source?.isPlayable) ? await buildProtectedMediaUrl(source.url, source.embed || null) : source?.url || null,
      download: shouldProtectMedia(source?.download, source?.isPlayable)
        ? await buildProtectedMediaUrl(source.download, source.embed || null)
        : source?.download || null,
      mp4: shouldProtectMedia(source?.mp4, source?.isPlayable) ? await buildProtectedMediaUrl(source.mp4, source.embed || null) : source?.mp4 || null,
    })),
  );
  const protectedDownloads = await Promise.all(
    (sources.downloads || []).map(async (download) => ({
      ...download,
      download: shouldProtectMedia(download?.download, download?.isPlayable)
        ? await buildProtectedMediaUrl(download.download, download.embed || null)
        : download?.download || null,
      link: shouldProtectMedia(download?.link, download?.isPlayable) ? await buildProtectedMediaUrl(download.link, download.embed || null) : download?.link || null,
      mp4: shouldProtectMedia(download?.mp4, download?.isPlayable) ? await buildProtectedMediaUrl(download.mp4, download.embed || null) : download?.mp4 || null,
      embed: download?.embed ? await buildProtectedFrameUrl(download.embed) : null,
    })),
  );

  return {
    match: { session: null, title: match.title, animeId: match.animeId },
    available: true,
    src: proxiedSrc,
    embed: sources.embed && !isKwikEmbed(sources.embed) ? await buildProtectedFrameUrl(sources.embed) : null,
    isM3U8: sources.isM3U8,
    downloadUrl: shouldProtectMedia(sources.downloadUrl, sources.isPlayable)
      ? await buildProtectedMediaUrl(sources.downloadUrl, sources.embed || null)
      : sources.downloadUrl || null,
    resolution: sources.resolution,
    isDub: sources.isDub,
    allSources: proxiedAllSources,
    downloads: protectedDownloads,
    ids: sources.ids || null,
    anilistId: sources.anilistId || null,
    episodeSession: await buildProtectedAnimePaheLink(
      `pahe://episode?session=${encodeURIComponent(match.session)}&ep=${encodeURIComponent(episodeSession)}`,
    ),
  };
}

function buildEpisodeMeta(episodes, epNum) {
  if (!Array.isArray(episodes) || !epNum) return { title: null, description: null };
  const match = episodes.find(
    (e) => String(e.episode || e.number) === String(epNum),
  );
  if (!match) return { title: null, description: null };
  return {
    title: resolveEpisodeTitle(match?.title) || `Episode ${epNum}`,
    description: match?.overview || match?.description || match?.summary || null,
    image: match?.img || match?.image || match?.thumbnail || null,
    duration: match?.runtime || null,
  };
}

export async function getWatchBundle({ animeId, episodeNumber = 1, includePrefetch = true, includeAnimePahe = true } = {}) {
  const rawId = String(animeId || "");
  if (!rawId) return { ok: false, error: "Missing anime id" };

  const isAniflixOnly = rawId.startsWith("a") && !isNaN(rawId.slice(1));
  if (isAniflixOnly) {
    const aid = parseInt(rawId.slice(1), 10);
    const af = await getAniflixInfo(aid);
    
    // If we have an anilist_id, fetch full metadata
    const anilistId = af?.anilist_id;
    let anilist = null;
    let anizipEpisodes = [];
    
    if (anilistId) {
      [anilist, anizipEpisodes] = await Promise.all([
        getAnilistInfo(anilistId),
        getAnizipEpisodes(anilistId),
      ]);
    }

    const displayData = mergeAniflixAvailabilityIntoAnilist(anilist, af);

    const titles = [
      displayData?.title?.english,
      displayData?.title?.romaji,
      displayData?.title?.native,
    ].filter(Boolean);

    const [aniflixPrefetch, animePahePrefetch] = includePrefetch
      ? await Promise.all([
          prefetchAniflix({ titles, aid, epNum: Number(episodeNumber) || 1 }),
          includeAnimePahe
            ? prefetchAnimePahe({ titles, anilistId, epNum: Number(episodeNumber) || 1 })
            : Promise.resolve(null),
        ])
      : [null, null];

    return {
      ok: true,
      animeId: rawId,
      resolvedAnilistId: anilistId || null,
      isAniflixOnly: true,
      anilist: displayData,
      aniflix: af,
      anizipEpisodes: anizipEpisodes || [],
      episodeMeta: buildEpisodeMeta(anizipEpisodes, episodeNumber) || { title: `Episode ${episodeNumber}`, description: null },
      prefetch: includePrefetch
        ? {
            key: `${rawId}:${episodeNumber || 1}`,
            aniflix: aniflixPrefetch,
            animePahe: animePahePrefetch,
          }
        : null,
    };
  }

  const resolvedId = await resolveAnilistId(rawId);
  if (!resolvedId) {
    return { ok: false, error: "Failed to resolve AniList id", animeId: rawId };
  }

  const [anilist, anizipEpisodes] = await Promise.all([
    getAnilistInfo(resolvedId),
    getAnizipEpisodes(resolvedId),
  ]);

  const titles = [
    anilist?.title?.english,
    anilist?.title?.romaji,
    anilist?.title?.native,
  ].filter(Boolean);

  const [aniflixPrefetch, animePahePrefetch] = includePrefetch
    ? await Promise.all([
        prefetchAniflix({
          titles,
          anilistId: resolvedId,
          epNum: Number(episodeNumber) || 1,
        }),
        includeAnimePahe
          ? prefetchAnimePahe({
              titles,
              anilistId: resolvedId,
              epNum: Number(episodeNumber) || 1,
            })
          : Promise.resolve(null),
      ])
    : [null, null];

  return {
    ok: true,
    animeId: rawId,
    resolvedAnilistId: resolvedId,
    isAniflixOnly: false,
    anilist,
    anizipEpisodes,
    episodeMeta: buildEpisodeMeta(anizipEpisodes, episodeNumber),
    prefetch: includePrefetch
      ? {
          key: `${rawId}:${episodeNumber || 1}`,
          aniflix: aniflixPrefetch,
          animePahe: animePahePrefetch,
        }
      : null,
  };
}
