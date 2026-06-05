export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchMiruroEpisodes, flattenMiruroEpisodes } from "@/lib/miruro";
import { getMiruroServerAlias } from "@/lib/serverAliases";
import { buildPaheEpisodeLink } from "@/lib/pahe";
import { redis } from "@/lib/rediscache";
import { findAniflixMatchByAnilistId, findAniflixMatchByTitles } from "@/utils/aniflixFetcher";
import { fetchAniflixEpisodes } from "@/utils/aniflixEpisodeFetcher";
import { DESIDUB_SERVER_NAMES, fetchDesiDubAnime, fetchDesiDubServers, fetchMALTitle, getDesiDubEpisodeByNumber, malToDesidubSlug } from "@/utils/desidubProvider";
import { findAnimeKaiInfoByTitles } from "@/utils/animeKaiFetcher";
import { fetchAnimePaheEpisodesByTitles } from "@/utils/animePaheFetcher";
import { fetchTMDBMetadataForRange } from "@/utils/tmdbFallback";
import { AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { normalizeServerName } from "@/utils/watchUrl";
import { isDefaultImage } from "@/utils/EpisodeFunctions";
import { fetchAllJikanEpisodes } from "@/utils/jikanFallback";
import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { protectAnimePaheLinks, protectAniflixEmbedUrl } from "@/lib/protectedPlayback";
import { buildProtectedMediaUrl } from "@/lib/playbackTokens";

const CACHE_TTL = 60 * 30; // 30 minutes
const ANIZIP_TTL = 60 * 60 * 24; // 24h
const ANIZIP_CACHE_TTL = 60 * 60 * 6; // 6 hours for anizip data
const ZORO_TIMEOUT = 3500; // Reduced from 4500
const ZORO_SEARCH_TIMEOUT = 1500; // Reduced from 2000
const ZORO_EPISODES_TIMEOUT = 3000; // Reduced from 3500
const MAX_ZORO_SEARCH_TITLES = 4;
const MAX_FETCH_TIME_MS = 8000; // Reduced from 9000 (leaving 2s buffer for response)
const DEFAULT_EPISODE_THUMBNAIL = "/default-banner.svg";
const ANIFLIX_FETCH_TIMEOUT = 2000;
const MIRURO_FETCH_TIMEOUT = 4500; // Add timeout for Aniflix fetches

const SERVER_CANONICAL = {
  igris: "Filemoon",
  tusk: "RpmShare",
  tank: "Cloudio",

  zoro: "Zoro",

  iron: "Anikoto",
  anikoto: "Anikoto",
};

const SERVER_ALIASES = {
  Filemoon: process.env.NEXT_PUBLIC_SERVER_1_NAME || "Igris",
  RpmShare: process.env.NEXT_PUBLIC_SERVER_2_NAME || "Tusk",
  Cloudio: "Tank",


  Anikoto: "Iron",
  Vmoly: "Vmoly",
  Mirror: "Mirror",

  Kamish: "Kamish",
  Jima: "Jima",
};

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function createTraceId(anilistId, animeTitle) {
  const titleSlug = normalizeTitleText(animeTitle)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 18) || "untitled";
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${anilistId || "na"}:${titleSlug}:${suffix}`;
}

function serializeError(error) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ? error.stack.split("\n").slice(0, 4).join("\n") : null,
    };
  }

  return {
    message: String(error || "unknown error"),
  };
}

function logRouteEvent(traceId, level, message, details) {
  const logger =
    level === "error"
      ? console.error
      : level === "warn"
        ? console.warn
        : console.log;

  if (details === undefined) {
    logger(`[api/anime/episodes][${traceId}] ${message}`);
    return;
  }

  logger(`[api/anime/episodes][${traceId}] ${message}`, details);
}

function logTimedResult(label, startedAt, extra = "") {
  const elapsed = Math.round(nowMs() - startedAt);
  const suffix = extra ? ` ${extra}` : "";
  console.log(`[api/anime/episodes] ${label} ${elapsed}ms${suffix}`);
}

async function withTiming(label, task) {
  const startedAt = nowMs();
  try {
    const result = await task();
    logTimedResult(label, startedAt);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error || "unknown error");
    logTimedResult(label, startedAt, `failed=${message}`);
    throw error;
  }
}

function envBool(value, fallback = true) {
  if (value === undefined || value === null || value === "") return fallback;
  const v = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off"].includes(v)) return false;
  if (["true", "1", "yes", "on"].includes(v)) return true;
  return fallback;
}

function parsePositiveInt(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function nullableString(value) {
  const text = String(value || "").trim();
  return text ? text : null;
}

function collectGraphifyTitles(media) {
  const titles = new Set();
  const push = (value) => {
    const text = nullableString(value);
    if (text) titles.add(text);
  };

  push(media?.title?.english);
  push(media?.title?.romaji);
  push(media?.title?.native);
  push(media?.title?.userPreferred);
  for (const synonym of media?.synonyms || []) push(synonym);

  return [...titles];
}

async function resolveGraphifyIdentity(anilistId, traceId) {
  const numericAnilistId = parsePositiveInt(anilistId);
  if (!numericAnilistId) return null;

  try {
    const media = await AnimeInfoAnilist(numericAnilistId, { timeoutMs: 3000 });
    if (!media) return null;

    return {
      anilistId: parsePositiveInt(media.id) || numericAnilistId,
      malId: parsePositiveInt(media.idMal),
      titles: collectGraphifyTitles(media),
      tmdbThumb: media?.coverImage?.extraLarge || media?.coverImage?.large || null,
    };
  } catch (error) {
    logRouteEvent(traceId, "warn", "Graphify identity resolution failed", {
      anilistId: numericAnilistId,
      error: serializeError(error),
    });
    return null;
  }
}

function getServerToggles() {
  return {
    igris: envBool(process.env.SERVER_IGRIS_ENABLED, true),
    tusk: envBool(process.env.SERVER_TUSK_ENABLED, true),
    tank: envBool(process.env.SERVER_TANK_ENABLED, true),


    zoro: envBool(process.env.SERVER_ZORO_ENABLED, false),
    anikoto: envBool(process.env.SERVER_ANIKOTO_ENABLED, true)
  };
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

function getAniZipMeta(ep) {
  if (!ep) return null;
  const title = resolveEpisodeTitle(ep.title) || ep.name || null;
  const thumbnail = ep.img || ep.image || ep.thumbnail || ep.screenshot || null;
  const synopsis = ep.overview || ep.description || ep.summary || null;
  const airedAt = ep.airdate || ep.airDate || ep.aired || ep.date || null;
  const rating = typeof ep.rating === "number" ? ep.rating : Number.parseFloat(ep.rating);
  const isFiller = ep.filler ?? ep.isFiller ?? false;
  return {
    ep_title: title,
    thumbnail,
    synopsis,
    aired_at: airedAt,
    rating: Number.isFinite(rating) ? rating : 0,
    is_filler: Boolean(isFiller),
  };
}

async function fetchAniZipEpisodes(anilistId, traceId = "na") {
  if (!anilistId) return null;
  const url = `https://api.ani.zip/mappings?anilist_id=${encodeURIComponent(anilistId)}`;
  const startedAt = nowMs();
  const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
  
  try {
    const resp = await fetch(url, { 
      next: { revalidate: ANIZIP_TTL },
      headers: { "User-Agent": userAgent }
    });
    const elapsed = Math.round(nowMs() - startedAt);
    
    if (!resp.ok) {
      console.error(`[api/anime/episodes][${traceId}] ANIZIP_ERROR: ${resp.status} | URL: ${url} | Time: ${elapsed}ms`);
      return null;
    }
    
    const json = await resp.json();
    console.log(`[api/anime/episodes][${traceId}] ANIZIP_SUCCESS: ${resp.status} | Time: ${elapsed}ms`);
    return json || null;
  } catch (error) {
    console.error(`[api/anime/episodes][${traceId}] ANIZIP_FATAL: ${error.message} | Time: ${Math.round(nowMs() - startedAt)}ms`);
    return null;
  }
}

function mapServerEntry(name, link, m3u8, extra = null) {
  const resolvedName =
    extra?.stream_provider === "anikai"
      ? "Reanime"
      : name;

  return {
    server_name: resolvedName,
    server_alias: SERVER_ALIASES[resolvedName] || SERVER_ALIASES[name] || resolvedName,
    link,
    m3u8: Boolean(m3u8),
    ...(extra && typeof extra === "object" ? extra : {}),
  };
}

function buildAnimePaheEpisodeLink(animeSession, episodeSession, episodeNumber = null) {
  return buildPaheEpisodeLink(animeSession, episodeSession, episodeNumber);
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function countAvailableServers(servers) {
  const names = new Set();
  for (const list of Object.values(servers || {})) {
    for (const entry of list || []) {
      const canonical = normalizeServerName(entry?.server_name || entry?.server_alias || entry?.name);
      if (canonical) names.add(canonical);
    }
  }
  return names.size;
}

function resolveAniflixFolder(match, canonicalName) {
  if (!match?.servers) return null;
  const serverKeys = Object.keys(match.servers);
  const aliases = {
    Filemoon: ["Filemoon", "Igris", "filemoon", "igris"],
    RpmShare: ["RpmShare", "RpmDShare", "RpmdShare", "RpmDshare", "rpmdshare", "Tusk", "tusk"],
    Cloudio: ["Cloudio", "Aniflix", "cloudio", "aniflix", "Tank", "tank"],
  }[canonicalName] || [canonicalName];

  for (const alias of aliases) {
    const key = serverKeys.find((k) => k.toLowerCase() === alias.toLowerCase());
    if (key && match.servers[key]) {
      return { cname: key, cid: match.servers[key] };
    }
  }
  return null;
}

function buildAnimePaheLinks(animeSession, entries) {
  if (!animeSession || !Array.isArray(entries) || entries.length === 0) return null;

  const seen = new Set();
  const links = [];

  for (const entry of entries) {
    const episodeSession = entry?.episodeSession || entry?.session || null;
    const episodeNumber = parsePositiveInt(entry?.absoluteNumber || entry?.number);
    const dedupeKey = episodeSession || (episodeNumber ? `episode:${episodeNumber}` : null);
    if (!dedupeKey || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const episodeUrl =
      buildAnimePaheEpisodeLink(animeSession, episodeSession, episodeNumber) ||
      (isHttpUrl(episodeSession) ? episodeSession : null);
    if (episodeUrl) links.push(episodeUrl);
  }

  return links.length > 0 ? links : null;
}

function collectEpisodeNumbers(arr, getter) {
  const set = new Set();
  for (const item of arr || []) {
    const value = getter(item);
    const num = Number.parseInt(value, 10);
    if (Number.isFinite(num) && num > 0) set.add(num);
  }
  return set;
}

function getZoroBases() {
  const bases = [];
  for (let i = 1; i <= 10; i++) {
    const url = process.env[`ZORO_KEY_${i}_URL`];
    if (url && url.trim() !== "") bases.push(url.trim().replace(/\/$/, ""));
  }
  if (!bases.length) {
    const fallback =
      process.env.API_ZORO ||
      process.env.ZORO_URI ||
      process.env.NEXT_PUBLIC_SERVER_1_URL ||
      process.env.NEXT_PUBLIC_ZORO_URI;
    if (fallback) bases.push(fallback.trim().replace(/\/$/, ""));
  }
  return [...new Set(bases)];
}

async function fetchJsonWithTimeout(url, timeoutMs = ZORO_TIMEOUT, traceId = "na") {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = nowMs();
  const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
  
  try {
    const resp = await fetch(url, { 
      cache: "no-store", 
      signal: controller.signal,
      headers: {
        "User-Agent": userAgent,
        "Accept": "application/json",
        "X-Requested-With": "XMLHttpRequest"
      }
    });
    
    const elapsed = Math.round(nowMs() - startedAt);
    if (!resp.ok) {
      console.error(`[api/anime/episodes][${traceId}] FETCH_ERROR: ${resp.status} ${resp.statusText} | URL: ${url} | Time: ${elapsed}ms`);
      return null;
    }
    
    const data = await resp.json();
    console.log(`[api/anime/episodes][${traceId}] FETCH_SUCCESS: ${resp.status} | URL: ${url} | Time: ${elapsed}ms`);
    return data;
  } catch (error) {
    const elapsed = Math.round(nowMs() - startedAt);
    const isTimeout = error.name === 'AbortError';
    console.error(`[api/anime/episodes][${traceId}] FETCH_FATAL: ${isTimeout ? 'TIMEOUT' : error.message} | URL: ${url} | Time: ${elapsed}ms`);
    return null;
  } finally {
    clearTimeout(tid);
  }
}

function normalizeForScore(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function scoreTitle(query, candidate) {
  const q = normalizeForScore(query);
  const c = normalizeForScore(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1000;
  if (c.startsWith(q) || q.startsWith(c)) return 800;
  if (c.includes(q) || q.includes(c)) {
    const ratio = Math.min(q.length, c.length) / Math.max(q.length, c.length);
    return 500 + Math.round(ratio * 250);
  }
  const qWords = new Set(q.split(" ").filter((w) => w.length > 2));
  const cWords = c.split(" ").filter((w) => w.length > 2);
  if (!qWords.size || !cWords.length) return 0;
  const overlap = cWords.filter((w) => qWords.has(w)).length;
  const overlapRatio = overlap / Math.max(qWords.size, cWords.length);
  if (overlapRatio >= 0.5) return 200 + Math.round(overlapRatio * 250);
  return 0;
}

async function searchZoroSlugOnBase(baseUrl, titles, anilistId) {
  const uniqueTitles = [...new Set((titles || []).map(normalizeTitleText).filter(Boolean))];
  if (!uniqueTitles.length) return null;

  const lookups = uniqueTitles.map(async (title) => {
    const url = `${baseUrl}/api/v2/hianime/search?q=${encodeURIComponent(title)}&page=1`;
    const json = await fetchJsonWithTimeout(url, ZORO_SEARCH_TIMEOUT);
    const list =
      json?.data?.animes ||
      json?.data?.mostPopularAnimes ||
      json?.data?.results ||
      [];
    if (!Array.isArray(list) || !list.length) {
      throw new Error("no results");
    }

    let best = null;
    let bestScore = 0;

    for (const item of list) {
      const nameScore = scoreTitle(title, item?.name || "");
      const jnameScore = scoreTitle(title, item?.jname || "");
      let score = Math.max(nameScore, jnameScore);
      const candAnilist =
        item?.anilistId ||
        item?.anilist_id ||
        item?.aniListId ||
        item?.anilist ||
        null;
      if (candAnilist && Number(candAnilist) === Number(anilistId)) {
        score += 500;
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best && bestScore >= 250 && best?.id) {
      return best.id;
    }

    throw new Error("no slug");
  });

  try {
    return await Promise.any(lookups);
  } catch {
    return null;
  }
}

async function fetchZoroEpisodes(anilistId, animeTitle, titleVariants = [], traceId = "na") {
  const bases = getZoroBases();
  if (!bases.length) return [];

  const titles = [...new Set([animeTitle, ...titleVariants].map(normalizeTitleText).filter(Boolean))]
    .slice(0, MAX_ZORO_SEARCH_TITLES);
  const lookups = bases.map(async (base) => {
    const slug = await searchZoroSlugOnBase(base, titles, anilistId);
    if (!slug) throw new Error("no slug");
    const episodesUrl = `${base}/api/v2/hianime/anime/${slug}/episodes`;
    const json = await fetchJsonWithTimeout(episodesUrl, ZORO_EPISODES_TIMEOUT);
    const episodes = json?.data?.episodes;
    if (!Array.isArray(episodes) || !episodes.length) {
      throw new Error("no episodes");
    }
    return episodes;
  });

  try {
    const episodes = await Promise.any(lookups);
    console.log(`[api/anime/episodes][${traceId}] ZORO_SUCCESS: Found ${episodes.length} episodes`);
    return episodes.map((ep) => ({
      number: ep.number,
      id: ep.episodeId,
      title: ep.title,
      isFiller: ep.isFiller,
    }));
  } catch (error) {
    console.error(`[api/anime/episodes][${traceId}] ZORO_FATAL: All providers failed or no slug found. Error: ${error.message}`);
    return [];
  }
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const rawAnilistId = searchParams.get("anilistId") || searchParams.get("anilist_id");
  let anilistId = rawAnilistId;
  let animeTitle = searchParams.get("animeTitle") || searchParams.get("title") || searchParams.get("name");
  const extraTitles = searchParams.getAll("titles[]");
  let malId = searchParams.get("malId") || searchParams.get("idMal") || searchParams.get("mal_id");
  const requestedEpisodeNumber = parsePositiveInt(
    searchParams.get("ep") ||
      searchParams.get("episode") ||
      searchParams.get("episodeNumber"),
  );

  // Handle Aniflix ID (a{aid})
  const isAniflixInternal = anilistId && anilistId.startsWith('a') && !isNaN(anilistId.slice(1));
  let internalAniflixData = null;
  let effectiveAnilistId = anilistId;
  let effectiveMalId = malId;

  if (isAniflixInternal) {
    const { getAniflixDataById } = await import("@/utils/aniflixFetcher");
    const aid = parseInt(anilistId.slice(1), 10);
    internalAniflixData = await getAniflixDataById(aid);
    if (internalAniflixData) {
      if (!animeTitle) animeTitle = internalAniflixData.name;
      if (!effectiveMalId && internalAniflixData.mal_id) effectiveMalId = internalAniflixData.mal_id;
      
      // Resolve real AniList ID if the one in Aniflix is just internal
      if (internalAniflixData.anilist_id && !String(internalAniflixData.anilist_id).startsWith('a')) {
        effectiveAnilistId = String(internalAniflixData.anilist_id);
      } else if (effectiveMalId) {
        const { resolveAnilistIdFromMalId } = await import("@/lib/anilistResolver");
        const resolvedId = await resolveAnilistIdFromMalId(effectiveMalId);
        if (resolvedId) effectiveAnilistId = resolvedId;
      }
    }
  }

  const traceId = createTraceId(anilistId, animeTitle);

  if (!anilistId || !animeTitle) {
    logRouteEvent(traceId, "warn", "missing required params", {
      anilistId,
      animeTitle,
      extraTitles: extraTitles.length,
    });
    return NextResponse.json(
      { error: "Missing anilistId or animeTitle", traceId },
      { status: 400 },
    );
  }

  logRouteEvent(traceId, "log", "start", {
    anilistId,
    effectiveAnilistId,
    animeTitle,
    extraTitles: extraTitles.length,
    malId,
    requestedEpisodeNumber,
  });

  try {
    const graphifyIdentity = await withTiming("Graphify identity", () =>
      resolveGraphifyIdentity(effectiveAnilistId, traceId),
    );
    if (!effectiveMalId && graphifyIdentity?.malId) {
      effectiveMalId = graphifyIdentity.malId;
    }
    if (!malId && effectiveMalId) {
      malId = effectiveMalId;
    }

    const cacheKey = `anime:bundle:v28:${effectiveAnilistId || anilistId}:${effectiveMalId || "nomal"}:ep:${requestedEpisodeNumber || "all"}`;
    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          logRouteEvent(traceId, "log", "cache hit", {
            cacheKey,
            bytes: typeof cached === "string" ? cached.length : null,
          });
          return NextResponse.json(JSON.parse(cached), {
            status: 200,
            headers: {
              "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
              "X-Debug-Request-Id": traceId,
            },
          });
        }
      } catch (error) {
        logRouteEvent(traceId, "warn", "cache read failed", {
          cacheKey,
          error: serializeError(error),
        });
      }
    }

    logRouteEvent(traceId, "log", "cache miss", {
      cacheKey,
    });

    const toggles = getServerToggles();
    // (Previously disabled external providers here for Aniflix IDs, now removed to allow Eng/Jap content)

    const titleVariants = buildTitleVariants([
      animeTitle,
      ...extraTitles,
      ...(graphifyIdentity?.titles || []),
    ]);

    const globalDeadline = Date.now() + MAX_FETCH_TIME_MS;
    
    const anizipPromise = fetchAniZipEpisodes(effectiveAnilistId, traceId);

    const aniflixEpisodesByServer = {
      Filemoon: [],
      RpmShare: [],
      Cloudio: [],
    };

    const aniflixMatchPromise = withTiming("Aniflix match", async () => {
      if (Date.now() > globalDeadline) return null;
      if (isAniflixInternal && internalAniflixData) return internalAniflixData;
      const matchById = await findAniflixMatchByAnilistId(effectiveAnilistId);
      if (matchById) return matchById;
      if (titleVariants.length > 0 && Date.now() < globalDeadline) {
        return findAniflixMatchByTitles(titleVariants);
      }
      return null;
    });

    const aniflixEpisodesPromise = aniflixMatchPromise.then(async (aniflixMatch) => {
      if (!aniflixMatch || Date.now() >= globalDeadline) return;

      const igrisFolder = resolveAniflixFolder(aniflixMatch, "Filemoon");
      const tuskFolder = resolveAniflixFolder(aniflixMatch, "RpmShare");
      const tankFolder = resolveAniflixFolder(aniflixMatch, "Cloudio");

      const serverPromises = [];
      const remainingTime = globalDeadline - Date.now();
      const fetchTimeout = Math.min(remainingTime - 500, 1800); // Aggressive timeout
      
      if (toggles.igris && igrisFolder?.cid && remainingTime > 1200) {
        serverPromises.push(
          withTiming("Aniflix Filemoon episodes", () => 
            Promise.race([
              fetchAniflixEpisodes(igrisFolder.cname, igrisFolder.cid),
              new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), fetchTimeout))
            ]).catch(() => []).then((eps) => {
              aniflixEpisodesByServer.Filemoon = eps || [];
            }),
          ),
        );
      }
      if (toggles.tusk && tuskFolder?.cid && remainingTime > 1200) {
        serverPromises.push(
          withTiming("Aniflix RpmShare episodes", () => 
            Promise.race([
              fetchAniflixEpisodes(tuskFolder.cname, tuskFolder.cid),
              new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), fetchTimeout))
            ]).catch(() => []).then((eps) => {
              aniflixEpisodesByServer.RpmShare = eps || [];
            }),
          ),
        );
      }
      if (toggles.tank && tankFolder?.cid && remainingTime > 1200) {
        serverPromises.push(
          withTiming("Aniflix Cloudio episodes", () => 
            Promise.race([
              fetchAniflixEpisodes(tankFolder.cname, tankFolder.cid),
              new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), fetchTimeout))
            ]).catch(() => []).then((eps) => {
              aniflixEpisodesByServer.Cloudio = eps || [];
            }),
          ),
        );
      }

      if (serverPromises.length) {
        await Promise.allSettled(serverPromises);
      }
    });

    const isDevelopment = process.env.NODE_ENV === 'development';

        },
      )
      : Promise.resolve(null);

    const desidubPromise = trueMalTitlePromise.then(async (trueMalTitle) => {
      const desidubTitles = [...titleVariants];
      if (trueMalTitle && !desidubTitles.includes(trueMalTitle)) {
        desidubTitles.unshift(trueMalTitle);
      }
      
      if (Date.now() > globalDeadline) return null;
      return fetchDesiDubAnime({
        titles: desidubTitles,
        malId: finalMalId,
        anilistId: effectiveAnilistId,
      });
    });

    const jikanPromise = finalMalId 
      ? withTiming("Jikan Filler Data", () => fetchAllJikanEpisodes(finalMalId))
      : Promise.resolve(new Map());

    const miruroPromise = withTiming(
      "Miruro episode list",
      () => effectiveAnilistId ? fetchMiruroEpisodes(effectiveAnilistId).then(data => flattenMiruroEpisodes(data)).catch((err) => {
        console.error("[Miruro Route Error]", err);
        return [];
      }) : Promise.resolve([])
    );

    const providerResults = await Promise.allSettled([
      aniflixMatchPromise,

      zoroPromise,

      desidubPromise,
      aniflixEpisodesPromise,
      trueMalTitlePromise,
      jikanPromise,
      miruroPromise,
    ]);

    const aniflixMatch = providerResults[0].status === 'fulfilled' ? providerResults[0].value : null;
        const zoroEpisodes = providerResults[2].status === 'fulfilled' ? providerResults[2].value : [];
        const desidubResult = providerResults[4].status === 'fulfilled' ? providerResults[4].value : null;
    const trueMalTitle = providerResults[6].status === 'fulfilled' ? providerResults[6].value : null;
    const jikanData = providerResults[7].status === 'fulfilled' ? providerResults[7].value : new Map();
    const miruroEpisodes = providerResults[8] && providerResults[8].status === 'fulfilled' ? providerResults[8].value : [];

    if (providerResults.some(r => r.status === 'rejected')) {
      providerResults.forEach((r, i) => {
        if (r.status === 'rejected') {
          console.error(`[api/anime/episodes][${traceId}] PROVIDER_REJECTED index=${i} reason=${r.reason?.message || r.reason}`);
        }
      });
    }

    logRouteEvent(traceId, "log", "provider summary", {
      anizipEpisodes: anizipData?.episodes ? Object.keys(anizipData.episodes).length : 0,
      aniflixMatch: Boolean(aniflixMatch),
            zoroEpisodes: zoroEpisodes?.length || 0,
            desidubEpisodes: desidubResult?.episodes?.length || 0,
      miruroEpisodes: miruroEpisodes?.length || 0,
    });

          logRouteEvent(traceId, "warn", "Bellion info lookup returned no match", {
        titleVariants: titleVariants.slice(0, 4),
      });
    }

    const miruroByNumber = new Map();
    for (const ep of miruroEpisodes) {
      const epNum = Number(ep.number);
      if (!miruroByNumber.has(epNum)) miruroByNumber.set(epNum, []);
      miruroByNumber.get(epNum).push(ep);
    }


    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }

          : null;
