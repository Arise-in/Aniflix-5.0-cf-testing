export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchMiruroEpisodes, flattenMiruroEpisodes } from "@/lib/miruro";
import { getMiruroServerAlias } from "@/lib/serverAliases";
import { redis } from "@/lib/rediscache";
import {
  findAniflixMatchByAnilistId,
  findAniflixMatchByTitles,
} from "@/utils/aniflixFetcher";
import { fetchAniflixEpisodes } from "@/utils/aniflixEpisodeFetcher";
import {
  DESIDUB_SERVER_NAMES,
  fetchDesiDubAnime,
  fetchDesiDubServers,
  fetchMALTitle,
  getDesiDubEpisodeByNumber,
  malToDesidubSlug,
} from "@/utils/desidubProvider";
import { fetchTMDBMetadataForRange } from "@/utils/tmdbFallback";
import { AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { normalizeServerName } from "@/utils/watchUrl";
import { isDefaultImage } from "@/utils/EpisodeFunctions";
import { fetchAllJikanEpisodes } from "@/utils/jikanFallback";
import {
  blockedInspectionResponse,
  isAuthorizedRequest,
} from "@/lib/apiSecurity";
import { protectAniflixEmbedUrl } from "@/lib/protectedPlayback";
import { buildProtectedMediaUrl } from "@/lib/playbackTokens";

const CACHE_TTL = 60 * 30; // 30 minutes
const ANIZIP_TTL = 60 * 60 * 24; // 24h
const ANIZIP_CACHE_TTL = 60 * 60 * 6; // 6 hours for anizip data
const MAX_FETCH_TIME_MS = 8000; // Reduced from 9000 (leaving 2s buffer for response)
const DEFAULT_EPISODE_THUMBNAIL = "/default-banner.svg";
const ANIFLIX_FETCH_TIMEOUT = 2000;
const MIRURO_FETCH_TIMEOUT = 4500; // Add timeout for Aniflix fetches

const SERVER_CANONICAL = {
  igris: "Filemoon",
  tusk: "RpmShare",
  tank: "Cloudio",
  zoro: "Zoro",
  zoro: "Zoro",
};

const SERVER_ALIASES = {
  Filemoon: process.env.NEXT_PUBLIC_SERVER_1_NAME || "Igris",
  RpmShare: process.env.NEXT_PUBLIC_SERVER_2_NAME || "Tusk",
  Cloudio: "Tank",
  Vmoly: "Vmoly",
  Mirror: "Mirror",

  Kamish: "Kamish",
  Jima: "Jima",
};

function nowMs() {
  return typeof performance !== "undefined" &&
    typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function createTraceId(anilistId, animeTitle) {
  const titleSlug =
    normalizeTitleText(animeTitle)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 18) || "untitled";

  let suffix;
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    suffix = crypto.randomUUID().slice(0, 8);
  } else if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const array = new Uint8Array(4);
    crypto.getRandomValues(array);
    suffix = Array.from(array, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  } else {
    suffix = Date.now().toString(36).slice(-8);
  }
  return `${anilistId || "na"}:${titleSlug}:${suffix}`;
}

function serializeError(error) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack
        ? error.stack.split("\n").slice(0, 4).join("\n")
        : null,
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
    const message =
      error instanceof Error ? error.message : String(error || "unknown error");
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
      tmdbThumb:
        media?.coverImage?.extraLarge || media?.coverImage?.large || null,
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
    tank: envBool(process.env.SERVER_TANK_ENABLED, true),
    bellion: true,
    zoro: envBool(process.env.SERVER_ZORO_ENABLED, false),
    anikoto: envBool(process.env.SERVER_ANIKOTO_ENABLED, true),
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
  const rating =
    typeof ep.rating === "number" ? ep.rating : Number.parseFloat(ep.rating);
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
  const userAgent =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

  try {
    const resp = await fetch(url, {
      next: { revalidate: ANIZIP_TTL },
      headers: { "User-Agent": userAgent },
    });
    const elapsed = Math.round(nowMs() - startedAt);

    if (!resp.ok) {
      console.error(
        `[api/anime/episodes][${traceId}] ANIZIP_ERROR: ${resp.status} | URL: ${url} | Time: ${elapsed}ms`,
      );
      return null;
    }

    const json = await resp.json();
    console.log(
      `[api/anime/episodes][${traceId}] ANIZIP_SUCCESS: ${resp.status} | Time: ${elapsed}ms`,
    );
    return json || null;
  } catch (error) {
    console.error(
      `[api/anime/episodes][${traceId}] ANIZIP_FATAL: ${error.message} | Time: ${Math.round(nowMs() - startedAt)}ms`,
    );
    return null;
  }
}

function mapServerEntry(name, link, m3u8, extra = null) {
  const resolvedName = name;

  return {
    server_name: resolvedName,
    server_alias:
      SERVER_ALIASES[resolvedName] || SERVER_ALIASES[name] || resolvedName,
    link,
    m3u8: Boolean(m3u8),
    ...(extra && typeof extra === "object" ? extra : {}),
  };
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function countAvailableServers(servers) {
  const names = new Set();
  for (const list of Object.values(servers || {})) {
    for (const entry of list || []) {
      const canonical = normalizeServerName(
        entry?.server_name || entry?.server_alias || entry?.name,
      );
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

function collectEpisodeNumbers(arr, getter) {
  const set = new Set();
  for (const item of arr || []) {
    const value = getter(item);
    const num = Number.parseInt(value, 10);
    if (Number.isFinite(num) && num > 0) set.add(num);
  }
  return set;
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const rawAnilistId =
    searchParams.get("anilistId") || searchParams.get("anilist_id");
  let anilistId = rawAnilistId;
  let animeTitle =
    searchParams.get("animeTitle") ||
    searchParams.get("title") ||
    searchParams.get("name");
  const extraTitles = searchParams.getAll("titles[]");
  let malId =
    searchParams.get("malId") ||
    searchParams.get("idMal") ||
    searchParams.get("mal_id");
  const requestedEpisodeNumber = parsePositiveInt(
    searchParams.get("ep") ||
      searchParams.get("episode") ||
      searchParams.get("episodeNumber"),
  );

  // Handle Aniflix ID (a{aid})
  const isAniflixInternal =
    anilistId && anilistId.startsWith("a") && !isNaN(anilistId.slice(1));
  let internalAniflixData = null;
  let effectiveAnilistId = anilistId;
  let effectiveMalId = malId;

  if (isAniflixInternal) {
    const { getAniflixDataById } = await import("@/utils/aniflixFetcher");
    const aid = parseInt(anilistId.slice(1), 10);
    internalAniflixData = await getAniflixDataById(aid);
    if (internalAniflixData) {
      if (!animeTitle) animeTitle = internalAniflixData.name;
      if (!effectiveMalId && internalAniflixData.mal_id)
        effectiveMalId = internalAniflixData.mal_id;

      // Resolve real AniList ID if the one in Aniflix is just internal
      if (
        internalAniflixData.anilist_id &&
        !String(internalAniflixData.anilist_id).startsWith("a")
      ) {
        effectiveAnilistId = String(internalAniflixData.anilist_id);
      } else if (effectiveMalId) {
        const { resolveAnilistIdFromMalId } =
          await import("@/lib/anilistResolver");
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

    const cacheKey = `anime:bundle:v29:${effectiveAnilistId || anilistId}:${effectiveMalId || "nomal"}:ep:${requestedEpisodeNumber || "all"}`;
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
              "Cache-Control":
                "public, s-maxage=600, stale-while-revalidate=1800",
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

    const aniflixEpisodesPromise = aniflixMatchPromise.then(
      async (aniflixMatch) => {
        if (!aniflixMatch || Date.now() >= globalDeadline) return;

        const igrisFolder = resolveAniflixFolder(aniflixMatch, "Filemoon");
        const tankFolder = resolveAniflixFolder(aniflixMatch, "Cloudio");

        const serverPromises = [];
        const remainingTime = globalDeadline - Date.now();
        const fetchTimeout = Math.min(remainingTime - 500, 1800); // Aggressive timeout

        if (toggles.igris && igrisFolder?.cid && remainingTime > 1200) {
          serverPromises.push(
            withTiming("Aniflix Filemoon episodes", () =>
              Promise.race([
                fetchAniflixEpisodes(igrisFolder.cname, igrisFolder.cid),
                new Promise((_, reject) =>
                  setTimeout(() => reject(new Error("timeout")), fetchTimeout),
                ),
              ])
                .catch(() => [])
                .then((eps) => {
                  aniflixEpisodesByServer.Filemoon = eps || [];
                }),
            ),
          );
        }
        if (toggles.tank && tankFolder?.cid && remainingTime > 1200) {
          serverPromises.push(
            withTiming("Aniflix Cloudio episodes", () =>
              Promise.race([
                fetchAniflixEpisodes(tankFolder.cname, tankFolder.cid),
                new Promise((_, reject) =>
                  setTimeout(() => reject(new Error("timeout")), fetchTimeout),
                ),
              ])
                .catch(() => [])
                .then((eps) => {
                  aniflixEpisodesByServer.Cloudio = eps || [];
                }),
            ),
          );
        }

        if (serverPromises.length) {
          await Promise.allSettled(serverPromises);
        }
      },
    );

    const anizipData = await anizipPromise;
    const finalMalId =
      parsePositiveInt(anizipData?.mappings?.mal_id) ||
      parsePositiveInt(effectiveMalId) ||
      graphifyIdentity?.malId ||
      null;
    if (finalMalId) effectiveMalId = finalMalId;
    const trueMalTitlePromise = finalMalId
      ? fetchMALTitle(finalMalId)
      : Promise.resolve(null);
    const malTitle = anizipData?.titles?.en || anizipData?.titles?.rj || null;

    if (malTitle && !titleVariants.includes(malTitle)) {
      titleVariants.unshift(malTitle);
    }

    const anizipEpisodeNumbers = [
      ...collectEpisodeNumbers(
        anizipData?.episodes ? Object.values(anizipData.episodes) : [],
        (e) => e?.number || e?.episode || e?.ep,
      ),
    ].sort((a, b) => a - b);

    const beruPromise = Promise.resolve(null);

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

    const miruroPromise = withTiming("Miruro episode list", () =>
      effectiveAnilistId
        ? fetchMiruroEpisodes(effectiveAnilistId)
            .then((data) => flattenMiruroEpisodes(data))
            .catch((err) => {
              console.error("[Miruro Route Error]", err);
              return [];
            })
        : Promise.resolve([]),
    );

    const providerResults = await Promise.allSettled([
      aniflixMatchPromise,
      beruPromise,
      desidubPromise,
      aniflixEpisodesPromise,
      trueMalTitlePromise,
      jikanPromise,
      miruroPromise,
    ]);

    const aniflixMatch =
      providerResults[0].status === "fulfilled"
        ? providerResults[0].value
        : null;
    const beruResult =
      providerResults[1].status === "fulfilled"
        ? providerResults[1].value
        : null;
    const desidubResult =
      providerResults[2].status === "fulfilled"
        ? providerResults[2].value
        : null;
    const trueMalTitle =
      providerResults[4].status === "fulfilled"
        ? providerResults[4].value
        : null;
    const jikanData =
      providerResults[5].status === "fulfilled"
        ? providerResults[5].value
        : new Map();
    const miruroEpisodes =
      providerResults[6] && providerResults[6].status === "fulfilled"
        ? providerResults[6].value
        : [];

    if (providerResults.some((r) => r.status === "rejected")) {
      providerResults.forEach((r, i) => {
        if (r.status === "rejected") {
          console.error(
            `[api/anime/episodes][${traceId}] PROVIDER_REJECTED index=${i} reason=${r.reason?.message || r.reason}`,
          );
        }
      });
    }

    logRouteEvent(traceId, "log", "provider summary", {
      anizipEpisodes: anizipData?.episodes
        ? Object.keys(anizipData.episodes).length
        : 0,
      aniflixMatch: Boolean(aniflixMatch),
      beruEpisodes: beruResult?.episodes?.length || 0,
      desidubEpisodes: desidubResult?.episodes?.length || 0,
      miruroEpisodes: miruroEpisodes?.length || 0,
    });

    const miruroByNumber = new Map();
    for (const ep of miruroEpisodes) {
      const epNum = Number(ep.number);
      if (!miruroByNumber.has(epNum)) miruroByNumber.set(epNum, []);
      miruroByNumber.get(epNum).push(ep);
    }

    const anizipEpisodes = anizipData?.episodes
      ? Object.values(anizipData.episodes)
      : [];
    const numbers = new Set();
    collectEpisodeNumbers(
      anizipEpisodes,
      (e) => e?.number || e?.episode || e?.ep,
    ).forEach((n) => numbers.add(n));
    collectEpisodeNumbers(
      desidubResult?.episodes || [],
      (e) => e?.episodeNumber,
    ).forEach((n) => numbers.add(n));
    collectEpisodeNumbers(miruroEpisodes, (e) => e?.number).forEach((n) =>
      numbers.add(n),
    );
    if (numbers.size === 0) {
      for (const eps of Object.values(aniflixEpisodesByServer)) {
        collectEpisodeNumbers(eps, (e) => e?.episodeNumber).forEach((n) =>
          numbers.add(n),
        );
      }
    }

    if (requestedEpisodeNumber) {
      numbers.add(requestedEpisodeNumber);
    }

    const episodeNumbers = [...numbers].sort((a, b) => a - b);

    const anizipByNumber = new Map();
    for (const ep of anizipEpisodes || []) {
      const num = Number.parseInt(ep?.number || ep?.episode, 10);
      if (!Number.isFinite(num)) continue;
      anizipByNumber.set(num, ep);
    }

    let tmdbMeta = {};
    let metaSource = "anizip";
    if (!anizipEpisodes || anizipEpisodes.length === 0) {
      // Only fetch TMDB if AniZip has no data
      if (Date.now() < globalDeadline - 1500 && requestedEpisodeNumber) {
        metaSource = "tmdb";
        tmdbMeta = await withTiming("TMDB metadata fallback", () =>
          fetchTMDBMetadataForRange(animeTitle, [requestedEpisodeNumber], {
            episodes: [requestedEpisodeNumber],
          }),
        );
      }
    } else {
      // Only fetch missing thumbnails for requested episode
      if (requestedEpisodeNumber && Date.now() < globalDeadline - 1000) {
        const ani = anizipByNumber.get(requestedEpisodeNumber);
        const aniMeta = getAniZipMeta(ani);
        const aniThumb = nullableString(aniMeta?.thumbnail);

        const thumbCandidate = aniThumb;

        if (!thumbCandidate || isDefaultImage(thumbCandidate)) {
          tmdbMeta = await withTiming("TMDB targeted thumbnail fallback", () =>
            fetchTMDBMetadataForRange(animeTitle, [requestedEpisodeNumber], {
              episodes: [requestedEpisodeNumber],
            }),
          );
        }
      }
    }

    const episodes = await Promise.all(
      episodeNumbers.map(async (num) => {
        try {
          const ani = anizipByNumber.get(num);
          const meta = ani ? getAniZipMeta(ani) : null;
          const tmdb = tmdbMeta?.[String(num)] || null;

          const epTitle = meta?.ep_title || tmdb?.title || `Episode ${num}`;

          const anizipThumb = nullableString(meta?.thumbnail);
          const graphifyTmdbThumb = nullableString(tmdb?.thumbnail);

          const thumbnail_miruro =
            miruroByNumber.get(num)?.find((e) => e.thumbnail)?.thumbnail || "";
          const thumbnail_anizip = anizipThumb || "";
          const thumbnail_tvdb =
            anizipThumb && String(anizipThumb).includes("thetvdb.com")
              ? anizipThumb
              : "";
          const thumbnail_default = DEFAULT_EPISODE_THUMBNAIL;

          const synopsis =
            meta?.synopsis ||
            tmdb?.synopsis ||
            miruroByNumber.get(num)?.find((e) => e.synopsis)?.synopsis ||
            "";

          const ratingVal =
            meta?.rating ||
            (typeof tmdb?.rating === "number"
              ? tmdb.rating
              : Number.parseFloat(tmdb?.rating)) ||
            miruroByNumber.get(num)?.find((e) => e.rating)?.rating ||
            0;
          const rating = Number.isFinite(ratingVal) ? ratingVal : 0;

          const jikanEp = jikanData.get(num);
          const isFiller = jikanEp?.filler ?? meta?.is_filler ?? false;
          const airedAt =
            meta?.aired_at || tmdb?.airDate || tmdb?.aired_at || null;

          const servers = { hindi: [], eng: [], jap: [] };
          const rawHindiDownloads = [];

          const absoluteBeruNum = null;

          const findAniflixEpisode = (entries = []) => {
            const targets = [
              ani?.episodeNumber,
              absoluteBeruNum,
              ani?.absoluteEpisodeNumber,
              num,
            ]
              .map((value) => Number.parseInt(value, 10))
              .filter(
                (value, index, arr) =>
                  Number.isFinite(value) &&
                  value > 0 &&
                  arr.indexOf(value) === index,
              );

            for (const target of targets) {
              const match = entries.find(
                (entry) => Number.parseInt(entry?.episodeNumber, 10) === target,
              );
              if (match) return match;
            }

            return null;
          };

          if (toggles.igris) {
            const ep = findAniflixEpisode(aniflixEpisodesByServer.Filemoon);
            if (ep?.embedUrl) {
              servers.hindi.push(
                mapServerEntry("Filemoon", ep.embedUrl, true, {
                  stream_provider: "igris",
                  is_embed: true,
                  file_code: ep.file_code || null,
                  raw_link: ep.embedUrl || null,
                  prefetch_api: `/api/igris/prefetch?url=${encodeURIComponent(ep.embedUrl)}`,
                }),
              );
              rawHindiDownloads.push({ embedUrl: ep.embedUrl });
            }
          }
          if (toggles.tank) {
            const ep = findAniflixEpisode(aniflixEpisodesByServer.Cloudio);
            if (ep?.embedUrl) {
              servers.hindi.push(
                mapServerEntry("Cloudio", ep.embedUrl, true, {
                  file_code: ep.file_code || null,
                  raw_link: ep.embedUrl || null,
                }),
              );
              rawHindiDownloads.push({ embedUrl: ep.embedUrl });
            }
          }

          // Add miruro servers
          const miruroEntries = miruroByNumber.get(num) || [];
          for (const miruroEntry of miruroEntries) {
            const category = String(
              miruroEntry.category || "sub",
            ).toLowerCase();
            const bucket = category.includes("dub") ? "eng" : "jap";
            const providerKey = String(miruroEntry.provider || "").trim();
            if (!providerKey || !miruroEntry.episodeId) continue;

            const sourceApi = `/api/anime/sources?provider=miruro&miruroProvider=${encodeURIComponent(providerKey)}&miruroEpisodeId=${encodeURIComponent(miruroEntry.episodeId)}&category=${encodeURIComponent(category)}&anilistId=${encodeURIComponent(effectiveAnilistId)}`;
            servers[bucket].push({
              server_name: getMiruroServerAlias(providerKey),
              server_alias: getMiruroServerAlias(providerKey),
              link: null,
              m3u8: false,
              stream_provider: "miruro",
              lazy: true,
              did: miruroEntry.episodeId,
              is_embed: miruroEntry.playbackMode === "embed",
              raw_link: sourceApi,
            });
          }

          const desidubEpisode = getDesiDubEpisodeByNumber(desidubResult, num);

          if (desidubEpisode?.did) {
            let actualServers = null;
            try {
              actualServers = await fetchDesiDubServers(desidubEpisode.did);
            } catch (err) {
              console.error(
                `[Episodes-API] Error fetching actual servers for ${desidubEpisode.did}:`,
                err,
              );
            }

            if (Array.isArray(actualServers) && actualServers.length > 0) {
              actualServers.forEach((srv) => {
                const name = srv.name;
                const apiLink = `/api/desidub/source?did=${encodeURIComponent(desidubEpisode.did)}&server=${encodeURIComponent(name)}`;
                servers.hindi.push(
                  mapServerEntry(name, null, false, {
                    stream_provider: "desidub",
                    lazy: true,
                    did: desidubEpisode.did,
                    desidub_server_index: srv.index,
                    raw_link: apiLink,
                  }),
                );
              });
            } else {
              DESIDUB_SERVER_NAMES.forEach((name, index) => {
                const apiLink = `/api/desidub/source?did=${encodeURIComponent(desidubEpisode.did)}&server=${encodeURIComponent(name)}`;
                servers.hindi.push(
                  mapServerEntry(name, null, false, {
                    stream_provider: "desidub",
                    lazy: true,
                    did: desidubEpisode.did,
                    desidub_server_index: index,
                    raw_link: apiLink,
                  }),
                );
              });
            }
          }

          // No Zoro or Bellion mapping needed

          const availableCount = countAvailableServers(servers);
          const available_in_hindi_servers = servers.hindi
            ? servers.hindi.length
            : 0;
          const available_in_eng_servers =
            (servers.eng ? servers.eng.length : 0) +
            (servers.jap ? servers.jap.length : 0);

          return {
            ep_no: num,
            ep_title: epTitle,
            is_filler: Boolean(isFiller),
            aired_at: airedAt || "",
            synopsis: synopsis || "",
            rating: Number.isFinite(rating) ? rating : 0,
            thumbnail_miruro,
            thumbnail_anizip,
            thumbnail_tvdb,
            thumbnail_default,
            available_in_servers: availableCount,
            available_in_hindi_servers,
            available_in_eng_servers,
            servers,
            desidub: desidubEpisode
              ? {
                  did: desidubEpisode.did,
                  url: desidubEpisode.url || null,
                  provider: "DesiDub",
                }
              : null,
            skip_lookup: finalMalId
              ? {
                  url: `https://api.aniskip.com/v2/skip-times/${finalMalId}/${num}?types=op&types=ed&episodeLength=0`,
                }
              : null,
          };
        } catch (error) {
          logRouteEvent(traceId, "error", "episode build failed", {
            episodeNumber: num,
            error: serializeError(error),
          });
          return null;
        }
      }),
    );

    const normalizedEpisodes = episodes.filter(Boolean);
    if (normalizedEpisodes.length !== episodes.length) {
      logRouteEvent(traceId, "warn", "episode build returned gaps", {
        expected: episodes.length,
        actual: normalizedEpisodes.length,
      });
    }

    // Prioritize canonical MAL titles for slug generation to ensure DesiDub compatibility
    const titleCandidates = [
      trueMalTitle,
      desidubResult?.title,
      anizipData?.titles?.rj,
      anizipData?.titles?.en,
      animeTitle,
    ].filter(Boolean);

    const bestTitle =
      trueMalTitle ||
      desidubResult?.title ||
      anizipData?.titles?.rj ||
      anizipData?.titles?.en ||
      animeTitle;

    const responsePayload = {
      anime: {
        anilist_id: Number.isFinite(Number(anilistId))
          ? Number(anilistId)
          : anilistId,
        mal_id:
          effectiveMalId !== null && effectiveMalId !== undefined
            ? Number.isFinite(Number(effectiveMalId))
              ? Number(effectiveMalId)
              : effectiveMalId
            : null,
        anime_name: animeTitle,
        malslug: malToDesidubSlug(bestTitle),
        episode_count: normalizedEpisodes.length,
        episodes: normalizedEpisodes,
      },
    };

    logRouteEvent(traceId, "log", "final slug resolution", {
      malslug: responsePayload.anime.malslug,
      bestTitle,
      candidates: titleCandidates.length,
    });

    try {
      if (redis) {
        await redis.set(
          cacheKey,
          JSON.stringify(responsePayload),
          "EX",
          CACHE_TTL,
        );
      }
    } catch (error) {
      logRouteEvent(traceId, "warn", "cache write failed", {
        cacheKey,
        error: serializeError(error),
      });
    }

    logRouteEvent(traceId, "log", "complete", {
      episodeCount: responsePayload.anime.episode_count,
    });

    return NextResponse.json(responsePayload, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
        "X-Debug-Request-Id": traceId,
      },
    });
  } catch (error) {
    logRouteEvent(traceId, "error", "unhandled failure", {
      anilistId,
      animeTitle,
      extraTitles: extraTitles.length,
      error: serializeError(error),
    });
    return NextResponse.json(
      { error: "Failed to build episode bundle", traceId },
      {
        status: 500,
        headers: {
          "X-Debug-Request-Id": traceId,
        },
      },
    );
  }
}
