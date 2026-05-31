export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { redis } from "@/lib/rediscache";
import { fetchPaheEpisodeDataByLink, parsePaheEpisodeLink } from "@/lib/pahe";
import { inferAnimePaheIsDub } from "@/utils/animePaheFetcher";
import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { protectAnimePahePayload } from "@/lib/protectedPlayback";
import { unwrapProtectedAnimePaheLink } from "@/lib/playbackTokens";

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

function isDirectAnimePaheMediaUrl(value) {
  const text = String(value || "");
  if (!text) return false;
  if (/pahe\.win/i.test(text)) return false;
  if (/https?:\/\/kwik\.[^/]+\/[ef]\//i.test(text)) return false;
  return /\.m3u8($|\?)/i.test(text) || /\.mp4($|\?)/i.test(text) || /\/mp4\//i.test(text) || /owocdn\.top/i.test(text);
}

function dedupeAnimePaheEntries(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    const key = [
      entry?.isDub === true ? "dub" : "sub",
      entry?.resolution || "",
      entry?.fanSub || "",
      entry?.embed || "",
      entry?.download || "",
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mapSourceEntry(source) {
  const playableUrl = source?.streamUrl || source?.url || source?.download || null;
  if (!source?.embed && !playableUrl) return null;
  const isDub = typeof source?.isDub === "boolean" ? source.isDub : inferAnimePaheIsDub(source);
  const isPlayable = isDirectAnimePaheMediaUrl(playableUrl);
  return {
    embed: source.embed || null,
    url: isPlayable ? playableUrl : null,
    streamUrl: isPlayable ? playableUrl : null,
    isPlayable,
    isM3U8: isPlayable && (source.isM3U8 ?? /\.m3u8($|\?)/i.test(String(playableUrl || ""))),
    resolution: source.resolution || null,
    isDub,
    language: isDub ? "eng" : "jap",
    fanSub: source.fanSub || null,
    download: source.download || playableUrl || null,
    mp4: isPlayable ? (source.mp4 || source.download || playableUrl || null) : null,
  };
}

function resolveAnimePaheFileName(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.searchParams.get("file") || url.pathname.split("/").filter(Boolean).pop() || null;
  } catch {
    return null;
  }
}

function mapDownloadEntry(download) {
  const link = download?.streamUrl || download?.url || download?.mp4 || download?.download || download?.link || null;
  if (!link && !download?.pahe) return null;
  const isDub = typeof download?.isDub === "boolean" ? download.isDub : inferAnimePaheIsDub(download);
  const isPlayable = isDirectAnimePaheMediaUrl(link);

  return {
    name: resolveAnimePaheFileName(link || download?.pahe || null),
    quality: download?.quality || null,
    resolution: download?.resolution || null,
    filesize: download?.filesize || null,
    isDub,
    language: isDub ? "eng" : "jap",
    fanSub: download?.fansub || download?.fanSub || null,
    pahe: download?.pahe || null,
    download: link,
    mp4: isPlayable ? (download?.mp4 || link) : null,
    streamUrl: isPlayable ? (download?.streamUrl || download?.url || download?.mp4 || link) : null,
    isM3U8: isPlayable && (download?.isM3U8 ?? /\.m3u8($|\?)/i.test(String(link || ""))),
    isPlayable,
    link,
  };
}

function buildAnimePahePayload(link, data) {
  const sources = dedupeAnimePaheEntries(
    sortByResolution(
      (data?.sources || [])
        .map(mapSourceEntry)
        .filter(Boolean),
    ),
  );
  const downloads = dedupeAnimePaheEntries(
    sortByResolution(
      (data?.downloads || [])
        .map(mapDownloadEntry)
        .filter(Boolean),
    ),
  );
  const grouped = {
    eng: sources.filter((entry) => entry.isDub === true),
    jap: sources.filter((entry) => entry.isDub !== true),
  };
  const groupedDownloads = {
    eng: downloads.filter((entry) => entry.isDub === true),
    jap: downloads.filter((entry) => entry.isDub !== true),
  };
  const groupedMp4 = {
    eng: groupedDownloads.eng
      .filter((entry) => entry.isPlayable && entry.mp4)
      .map((entry) => ({
        resolution: entry.resolution || null,
        isDub: true,
        language: "eng",
        fanSub: entry.fanSub || null,
        mp4: entry.mp4,
        isPlayable: true,
      })),
    jap: groupedDownloads.jap
      .filter((entry) => entry.isPlayable && entry.mp4)
      .map((entry) => ({
        resolution: entry.resolution || null,
        isDub: false,
        language: "jap",
        fanSub: entry.fanSub || null,
        mp4: entry.mp4,
        isPlayable: true,
      })),
  };

  return {
    available: sources.length > 0 || downloads.length > 0,
    link: link || null,
    animeTitle: data?.anime_title || null,
    episode: data?.episode || null,
    ids: data?.ids || null,
    sources: grouped,
    downloads: groupedDownloads,
    mp4: groupedMp4,
  };
}

async function fetchAnimePaheEpisodePayload(link) {
  if (!link) return null;
  return fetchPaheEpisodeDataByLink(link);
}

function parseAnimePaheLink(link) {
  return parsePaheEpisodeLink(link);
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const anilistId = searchParams.get("anilistId") || searchParams.get("anilist_id");
  const episode = Number.parseInt(searchParams.get("episode") || searchParams.get("ep"), 10);
  const rawLinks = [
    searchParams.get("animepaheLink"),
    searchParams.get("link"),
    ...searchParams.getAll("animepaheLink[]"),
    ...searchParams.getAll("link[]"),
  ].filter(Boolean);
  const traceId = createTraceId(anilistId, Number.isFinite(episode) ? episode : "na");

  logSourceRoute(traceId, "log", "start", {
    anilistId,
    episode: Number.isFinite(episode) ? episode : null,
    rawLinkCount: rawLinks.length,
  });

  try {
    const unwrappedLinks = await Promise.all(
      [...new Set(rawLinks)].map((link) => unwrapProtectedAnimePaheLink(link)),
    );
    logSourceRoute(traceId, "log", "beru diagnostics", {
      stage: "pahetk-unwrapped",
      serverAlias: "Beru",
      provider: "animepahe",
      decodedPayload: unwrappedLinks.map((link) => parseAnimePaheLink(link)).filter(Boolean),
    });
    const parsedLinks = unwrappedLinks
      .map(parseAnimePaheLink)
      .filter(Boolean);

    logSourceRoute(traceId, "log", "parsed links", {
      parsedLinkCount: parsedLinks.length,
      cacheable: parsedLinks.length > 0,
    });

    if (parsedLinks.length === 0) {
      logSourceRoute(traceId, "warn", "missing animepahe link", {
        rawLinks,
      });
      return NextResponse.json(
        { error: "Missing animepaheLink", traceId },
        { status: 400, headers: { "X-Debug-Request-Id": traceId } },
      );
    }

    const cacheSuffix =
      parsedLinks
        .map((item) => item.episodeSession || item.episodeNumber)
        .filter(Boolean)
        .join(",") || "nolink";
    const cacheKey = `anime:sources:v10:${anilistId || "na"}:${Number.isFinite(episode) ? episode : "na"}:${cacheSuffix}`;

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

    let payload = {
      available: false,
      link: parsedLinks[0]?.link || rawLinks[0] || null,
      sources: {
        eng: [],
        jap: [],
      },
      downloads: {
        eng: [],
        jap: [],
      },
    };

    for (const item of parsedLinks) {
      try {
        logSourceRoute(traceId, "log", "fetching episode payload", {
          episodeSession: item.episodeSession || null,
          episodeNumber: item.episodeNumber || null,
          link: item.link || null,
        });
        const data = await fetchAnimePaheEpisodePayload(item.link);
        if (!data?.sources?.length && !data?.downloads?.length) {
          logSourceRoute(traceId, "warn", "episode payload empty", {
            episodeSession: item.episodeSession || null,
          });
          continue;
        }
        payload = buildAnimePahePayload(item.link, data);
        if (payload.available) break;
      } catch (error) {
        logSourceRoute(traceId, "error", "episode payload fetch failed", {
          episodeSession: item.episodeSession || null,
          link: item.link || null,
          error: serializeError(error),
        });
      }
    }

    const protectedPayload = await protectAnimePahePayload(payload);

    try {
      if (redis) {
        await redis.set(cacheKey, JSON.stringify(protectedPayload), "EX", SOURCE_CACHE_TTL);
      }
    } catch (error) {
      logSourceRoute(traceId, "warn", "cache write failed", {
        cacheKey,
        error: serializeError(error),
      });
    }

    logSourceRoute(traceId, "log", "complete", {
      stage: "player-source-built",
      serverAlias: "Beru",
      provider: "animepahe",
      mediaUrl:
        protectedPayload?.sources?.jap?.find((source) => source?.streamUrl)?.streamUrl ||
        protectedPayload?.sources?.eng?.find((source) => source?.streamUrl)?.streamUrl ||
        protectedPayload?.downloads?.jap?.find((download) => download?.streamUrl)?.streamUrl ||
        protectedPayload?.downloads?.eng?.find((download) => download?.streamUrl)?.streamUrl ||
        null,
      playerSource: "BeruPlayer",
      available: protectedPayload?.available === true,
      sourceCount:
        (protectedPayload?.sources?.eng?.length || 0) +
        (protectedPayload?.sources?.jap?.length || 0),
      downloadCount:
        (protectedPayload?.downloads?.eng?.length || 0) +
        (protectedPayload?.downloads?.jap?.length || 0),
    });

    return NextResponse.json(protectedPayload, {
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
