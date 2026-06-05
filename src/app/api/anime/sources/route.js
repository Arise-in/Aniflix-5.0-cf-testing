export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { redis } from "@/lib/rediscache";
import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { buildProtectedMediaUrl } from "@/lib/playbackTokens";
import { collectMiruroPlayableEntries, fetchMiruroSources, getMiruroProviderStreamType } from "@/lib/miruro";

const SOURCE_CACHE_TTL = 60 * 15; // 15 minutes

function createTraceId(anilistId, episode) {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${anilistId || "na"}:${episode || "na"}:${suffix}`;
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

function logSourceRoute(traceId, level, message, details) {
  const logger =
    level === "error"
      ? console.error
      : level === "warn"
        ? console.warn
        : console.log;

  if (details === undefined) {
    logger(`[api/anime/sources][${traceId}] ${message}`);
    return;
  }

  logger(`[api/anime/sources][${traceId}] ${message}`, details);
}

function sortByResolution(items) {
  return [...(items || [])].sort(
    (a, b) => (Number.parseInt(b?.resolution, 10) || 0) - (Number.parseInt(a?.resolution, 10) || 0),
  );
}












async function buildMiruroPayload({ anilistId, episodeId, provider, category }) {
  const data = await fetchMiruroSources({ anilistId, episodeId, provider, category });
  const entries = collectMiruroPlayableEntries(data);
  const bucket = String(category || "sub").toLowerCase().includes("dub") ? "eng" : "jap";
  const sources = { eng: [], jap: [] };
  const downloads = { eng: [], jap: [] };
  const mp4 = { eng: [], jap: [] };

  for (const entry of entries) {
    const playbackMode = entry.playbackMode;
    const rawUrl = entry.url || null;
    const protectedUrl =
      rawUrl && playbackMode !== "embed"
        ? await buildProtectedMediaUrl(
            rawUrl,
            entry.referer || entry.headers?.Referer || entry.headers?.referer || null,
            null,
            { ...(entry.headers || {}), Referer: entry.referer || entry.headers?.Referer || entry.headers?.referer || null }
          )
        : rawUrl;
    const resolvedEmbed = entry.embed || (playbackMode === "embed" ? rawUrl : null);
    const mapped = {
      ...entry,
      provider,
      providerType: getMiruroProviderStreamType(provider),
      playbackMode,
      embed: resolvedEmbed,
      url: protectedUrl,
      streamUrl: protectedUrl,
      mp4: playbackMode === "mp4" ? protectedUrl : null,
      isM3U8: playbackMode === "hls",
      isPlayable: Boolean(resolvedEmbed || protectedUrl),
    };
    sources[bucket].push(mapped);
    if (playbackMode === "mp4") mp4[bucket].push(mapped);
    if (protectedUrl) downloads[bucket].push({ ...mapped, download: protectedUrl, link: protectedUrl });
  }

  // Prioritize direct/HLS streams and reliable embeds
  if (Array.isArray(sources[bucket])) {
    sources[bucket].sort((a, b) => {
      const typeScoreA = a.playbackMode === "hls" || a.playbackMode === "mp4" || a.playbackMode === "direct" ? 100 : 0;
      const typeScoreB = b.playbackMode === "hls" || b.playbackMode === "mp4" || b.playbackMode === "direct" ? 100 : 0;
      if (typeScoreA !== typeScoreB) {
        return typeScoreB - typeScoreA;
      }
      
      const getEmbedDomainScore = (url) => {
        if (!url) return -10;
        const str = String(url).toLowerCase();
        if (str.includes("bysekoze.com")) return 10;
        if (str.includes("mewcdn.online")) return 9;
        if (str.includes("animegg.org")) return 8;
        if (str.includes("ok.ru")) return -1;
        if (str.includes("kwik")) return -2;
        return 0;
      };
      
      const domainScoreA = getEmbedDomainScore(a.embed || a.url);
      const domainScoreB = getEmbedDomainScore(b.embed || b.url);
      return domainScoreB - domainScoreA;
    });
  }

  return {
    available: sources.eng.length + sources.jap.length > 0,
    provider,
    providerType: getMiruroProviderStreamType(provider),
    category,
    episodeId,
    sourceTypes: [...new Set(entries.map((entry) => entry.playbackMode).filter(Boolean))],
    raw: data,
    sources,
    downloads,
    mp4,
  };
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const anilistId = searchParams.get("anilistId") || searchParams.get("anilist_id");
  const episode = Number.parseInt(searchParams.get("episode") || searchParams.get("ep"), 10);
  const requestedProvider = searchParams.get("provider");
  const miruroProvider = searchParams.get("miruroProvider") || searchParams.get("miruro_provider");
  const miruroEpisodeId = searchParams.get("miruroEpisodeId") || searchParams.get("episodeId");
  const miruroCategory = searchParams.get("category") || "sub";

  const traceId = createTraceId(anilistId, Number.isFinite(episode) ? episode : "na");

  logSourceRoute(traceId, "log", "start", {
    anilistId,
    episode: Number.isFinite(episode) ? episode : null,
    rawLinkCount: rawLinks.length,
  });

  try {
    if (requestedProvider === "miruro" || miruroProvider) {
      const provider = miruroProvider || searchParams.get("providerKey");
      if (!provider || !miruroEpisodeId || !anilistId) {
        return NextResponse.json(
          { error: "Missing Miruro provider, episodeId, or anilistId", traceId },
          { status: 400, headers: { "X-Debug-Request-Id": traceId } },
        );
      }

      try {
        const payload = await buildMiruroPayload({
          anilistId,
          episodeId: miruroEpisodeId,
          provider,
          category: miruroCategory,
        });

        // Filter out dummy providers (dune, hop)
        const DUMMY_PROVIDERS = ['dune', 'hop'];
        const filterEntries = (obj) => {
          const result = {};
          for (const lang of Object.keys(obj)) {
            result[lang] = (obj[lang] || []).filter((e) => !DUMMY_PROVIDERS.includes(e.provider));
          }
          return result;
        };
        payload.sources = filterEntries(payload.sources);
        payload.downloads = filterEntries(payload.downloads);
        payload.mp4 = filterEntries(payload.mp4);

        return NextResponse.json(payload, {
          status: 200,
          headers: {
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
            "X-Debug-Request-Id": traceId,
          },
        });
      } catch (err) {
        logSourceRoute(traceId, "warn", "Miruro sources query failed, returning unavailable payload", {
          error: serializeError(err),
        });
        return NextResponse.json({
          available: false,
          error: err.message || String(err),
          provider,
          category: miruroCategory,
          episodeId: miruroEpisodeId,
          sources: { eng: [], jap: [] },
          downloads: { eng: [], jap: [] },
          mp4: { eng: [], jap: [] },
        }, {
          status: 200,
          headers: {
            "X-Debug-Request-Id": traceId,
          }
        });
      }
    }

    const unwrappedLinks = await Promise.all(
      []
    );
    logSourceRoute(traceId, "log", "beru diagnostics", {
      stage: "pahetk-unwrapped",
      serverAlias: "Beru",


    });
    const parsedLinks = unwrappedLinks

      .filter(Boolean);

    logSourceRoute(traceId, "log", "parsed links", {
      parsedLinkCount: parsedLinks.length,
      cacheable: parsedLinks.length > 0,
    });

    if (parsedLinks.length === 0) {
      return NextResponse.json(
        { error: "No valid links provided" },
        { status: 400, headers: { "X-Debug-Request-Id": traceId } }
      );
    }

    const cacheSuffix =
      parsedLinks
        .map((item) => item.episodeSession || item.episodeNumber)
        .filter(Boolean)
        .join(",") || "nolink";
    const cacheKey = `anime:sources:v12:${anilistId || "na"}:${Number.isFinite(episode) ? episode : "na"}:${cacheSuffix}`;

    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          logSourceRoute(traceId, "log", "cache hit", {
            cacheKey,
            bytes: typeof cached === "string" ? cached.length : null,
          });
          return NextResponse.json(JSON.parse(cached), {
            status: 200,
            headers: {
              "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
              "X-Debug-Request-Id": traceId,
            },
          });
        }
      } catch (error) {
        logSourceRoute(traceId, "warn", "cache read failed", {
          cacheKey,
          error: serializeError(error),
        });
      }
    }

    return NextResponse.json(null, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
        "X-Debug-Request-Id": traceId,
      },
    });
  } catch (error) {
    logSourceRoute(traceId, "error", "unhandled failure", {
      anilistId,
      episode: Number.isFinite(episode) ? episode : null,
      error: serializeError(error),
    });
    return NextResponse.json(
      { error: "Failed to build anime sources", traceId },
      {
        status: 500,
        headers: {
          "X-Debug-Request-Id": traceId,
        },
      },
    );
  }
}
