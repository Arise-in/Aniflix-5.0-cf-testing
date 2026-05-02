import "server-only";

import { AnimeKai } from "aniflixkai";

const STREAM_CACHE_TTL = 5 * 60 * 1000;
const STREAM_CACHE = new Map();
const ANIMEKAI_DEBUG_ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.ANIFLIX_DEBUG_BELLION === "1";

const kai = new AnimeKai();

function getCached(cache, key, ttlMs) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(cache, key, value) {
  cache.set(key, {
    value,
    ts: Date.now(),
  });
  return value;
}

function printResolvedStreamLogs(type, payload) {
  const results = payload?.results || [];
  if (!results.length) {
    console.log(`[Anikai] ${type} no playable results`);
    return;
  }

  results.forEach((entry, index) => {
    const serverLabel = `${type === "dub" ? "dub" : "sub"}-s${index + 1}`;
    const firstSource = entry?.sources?.[0]?.url || entry?.sources?.[0]?.file || null;
    const subtitleFiles = (entry?.subtitles || entry?.tracks || [])
      .filter((track) => track?.kind !== "thumbnails")
      .map((track) => track?.file || track?.url || track?.src)
      .filter(Boolean);

    console.log(`[Anikai] ${serverLabel} m3u8: ${firstSource || "null"}`);
    console.log(
      `[Anikai] ${serverLabel} subtitles: ${subtitleFiles.length ? subtitleFiles.join(" | ") : "none"}`,
    );
  });
}

function logAnimeKaiDebug(label, value) {
  const labelText = String(label || "").toLowerCase();
  const isFailure =
    labelText.includes("failure") ||
    labelText.includes("error") ||
    labelText.includes("empty") ||
    labelText.includes("nomatch");
  if (!ANIMEKAI_DEBUG_ENABLED && !isFailure) return;

  const logger = labelText.includes("failure") || labelText.includes("error")
    ? console.error
    : labelText.includes("empty") || labelText.includes("nomatch")
      ? console.warn
      : console.log;

  if (value === undefined) {
    logger(`[Bellion] ${label}`);
    return;
  }

  try {
    logger(`[Bellion] ${label}: ${JSON.stringify(value, null, 2)}`);
  } catch {
    logger(`[Bellion] ${label}:`, value);
  }
}

function extractAnimeKaiEpisodeToken(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const tokenMatch = raw.match(/(?:^|[$?&])token=([^$&#]+)/i);
  return tokenMatch?.[1] || raw;
}

function parseResolution(value) {
  const text = String(value || "");
  const match = text.match(/(\d{3,4})/);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function sortSourcesByResolution(sources = []) {
  return [...sources].sort((left, right) => {
    const delta = parseResolution(right?.quality) - parseResolution(left?.quality);
    if (delta !== 0) return delta;
    if (left?.quality === "default") return -1;
    if (right?.quality === "default") return 1;
    return 0;
  });
}

function normalizeAnimeKaiSourceEntry(source) {
  const file = source?.file || source?.url || null;
  if (!file) return null;

  return {
    file,
    url: file,
    quality: source?.quality || source?.label || "default",
    type:
      source?.type ||
      (/\.m3u8($|\?)/i.test(String(file)) ? "hls" : "auto"),
    isM3U8:
      source?.isM3U8 === true ||
      /\.m3u8($|\?)/i.test(String(file)),
  };
}

function normalizeAnimeKaiTrackEntry(track, subtitleType = "soft") {
  const file = track?.file || track?.url || null;
  if (!file) return null;
  const normalizedLabel = String(track?.label || track?.lang || "").trim();
  const languageCode = (() => {
    const fileText = String(file || "");
    const aiMatch = fileText.match(/\/subs\/ai_([a-z]{2,3})(?:[_./-]|$)/i);
    if (aiMatch?.[1]) return aiMatch[1].toLowerCase();
    const directMatch = fileText.match(/\/subs\/([a-z]{2,3})(?:[_./-]|$)/i);
    if (directMatch?.[1]) return directMatch[1].toLowerCase();

    const lower = normalizedLabel.toLowerCase();
    if (lower.includes("english")) return "en";
    if (lower.includes("arabic")) return "ar";
    if (lower.includes("portuguese")) return "pt";
    if (lower.includes("spanish")) return "es";
    return null;
  })();

  return {
    kind: track?.kind === "thumbnails" ? "thumbnails" : "subtitles",
    src: file,
    file,
    url: file,
    lang: normalizedLabel || null,
    label: normalizedLabel || null,
    srcLang: languageCode,
    srclang: languageCode,
    default: Boolean(track?.default),
    type: subtitleType,
  };
}

function normalizeAnimeKaiInfo(info, anilistId = null) {
  if (!info) return null;

  const episodes = (info.episodes || []).map((episode) => {
    const numericEpisode = Number.parseInt(episode?.number, 10);
    const number = Number.isFinite(numericEpisode) ? numericEpisode : episode?.number;
    const token = extractAnimeKaiEpisodeToken(episode?.id || episode?.token);

    return {
      id: episode?.id || `${info.id || info.aniId || "animekai"}$ep=${episode?.number}$token=${token}`,
      number,
      title: episode?.title || `Episode ${episode?.number}`,
      isFiller: episode?.isFiller === true,
      isSubbed: episode?.isSubbed !== false,
      isDubbed: episode?.isDubbed === true,
      url: episode?.url || null,
    };
  });

  const hasDub = episodes.some((episode) => episode.isDubbed === true);
  const hasSub = episodes.some((episode) => episode.isSubbed !== false);
  const resolvedAniListId =
    anilistId != null && anilistId !== ""
      ? String(anilistId)
      : info?.anilistId != null && info?.anilistId !== ""
        ? String(info.anilistId)
        : null;

  return {
    id: info.id || info.aniId || null,
    aniId: info.aniId || info.id || null,
    title: info.title || null,
    japaneseTitle: info.japaneseTitle || null,
    description: info.description || "",
    totalEpisodes: Number(info.totalEpisodes || episodes.length || 0),
    episodes,
    anilistId: resolvedAniListId,
    hasSub,
    hasDub,
    subOrDub: hasSub && hasDub ? "both" : hasDub ? "dub" : "sub",
  };
}

function normalizeProviderInfo(payload, anilistId = null) {
  if (!payload?.info) return null;

  const episodes = (payload.episodes || []).map((episode) => {
    const numericEpisode = Number.parseInt(episode?.number, 10);
    const number = Number.isFinite(numericEpisode) ? numericEpisode : episode?.number;
    const token = extractAnimeKaiEpisodeToken(episode?.token);

    return {
      id: `${payload.mapped_slug || payload.info?.ani_id || "animekai"}$ep=${episode?.number}$token=${token}`,
      number,
      title: episode?.title || `Episode ${episode?.number}`,
      isFiller: false,
      isSubbed: episode?.has_sub !== false,
      isDubbed: episode?.has_dub === true,
      url: null,
    };
  });

  const hasDub = episodes.some((episode) => episode.isDubbed === true);
  const hasSub = episodes.some((episode) => episode.isSubbed !== false);

  return {
    id: payload.mapped_slug || payload.info?.ani_id || null,
    aniId: payload.info?.ani_id || null,
    title: payload.info?.title || payload.matched_title || payload.original_title || null,
    japaneseTitle: payload.info?.japanese_title || null,
    description: payload.info?.description || "",
    totalEpisodes: episodes.length,
    episodes,
    anilistId: anilistId ? String(anilistId) : null,
    hasSub,
    hasDub,
    subOrDub: hasSub && hasDub ? "both" : hasDub ? "dub" : "sub",
  };
}

export async function fetchAnimeKaiServers(episodeIdOrToken) {
  return kai.fetchServers(episodeIdOrToken);
}

export async function resolveAnimeKaiSource(linkId) {
  return kai.resolveSource(linkId);
}

export async function findAnimeKaiInfoByTitles(titles = [], anilistId = null) {
  const titleVariants = [...new Set((titles || []).map((title) => String(title || "").trim()).filter(Boolean))];
  const errors = [];

  if (titleVariants.length) {
    try {
      console.log(`[Bellion] Searching info for titles: ${titleVariants.slice(0, 3).join(", ")}`);
      const info = await kai.findInfoByTitles(titleVariants, anilistId);
      const normalized = normalizeAnimeKaiInfo(info, anilistId);
      if (normalized?.episodes?.length) {
        logAnimeKaiDebug("findAnimeKaiInfoByTitles.selected", {
          strategy: "titles",
          anilistId,
          id: normalized.id || null,
          title: normalized.title || null,
          episodeCount: normalized.episodes.length,
        });
        return normalized;
      }
    } catch (error) {
      errors.push({
        strategy: "titles",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (anilistId) {
    try {
      const payload = await kai.getInfoByProviderId("anilist", String(anilistId));
      const normalized = normalizeProviderInfo(payload, anilistId);
      if (normalized?.episodes?.length) {
        logAnimeKaiDebug("findAnimeKaiInfoByTitles.selected", {
          strategy: "provider",
          anilistId,
          id: normalized.id || null,
          title: normalized.title || null,
          episodeCount: normalized.episodes.length,
        });
        return normalized;
      }
    } catch (error) {
      errors.push({
        strategy: "provider",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  logAnimeKaiDebug("findAnimeKaiInfoByTitles.empty", {
    reason: "all strategies returned no payload",
    anilistId,
    titles: titleVariants.slice(0, 4),
    errors,
  });
  return null;
}

export async function fetchAnimeKaiStreams(episodeId, type = "softsub") {
  const token = extractAnimeKaiEpisodeToken(episodeId);
  const cacheKey = `${token}::${type}`;
  const cached = getCached(STREAM_CACHE, cacheKey, STREAM_CACHE_TTL);
  if (cached) {
    logAnimeKaiDebug("fetchAnimeKaiStreams.cacheHit", {
      episodeId,
      type,
      resultCount: cached?.results?.length || 0,
    });
    printResolvedStreamLogs(type, cached);
    return cached;
  }

  if (!token) {
    return { isDub: type === "dub", results: [] };
  }

  try {
    console.log(`[Bellion] Fetching streams for episodeId: ${episodeId}`);
    const serverInfo = await fetchAnimeKaiServers(token);
    const isDubRequest = type === "dub";
    const targetGroup = isDubRequest
      ? "dub"
      : type === "softsub"
        ? "softsub"
        : "sub";
    const subtitleType = isDubRequest ? "none" : targetGroup === "softsub" ? "soft" : "hard";
    const targetServers = serverInfo?.servers?.[targetGroup] || [];

    const results = [];
    let intro = null;
    let outro = null;

    for (const server of targetServers) {
      const resolved = await resolveAnimeKaiSource(server?.link_id || null);
      if (!resolved?.sources?.length) continue;

      if (!intro && resolved?.skip?.intro) intro = resolved.skip.intro;
      if (!outro && resolved?.skip?.outro) outro = resolved.skip.outro;

      const tracks = (resolved.tracks || [])
        .map((track) => normalizeAnimeKaiTrackEntry(track, subtitleType))
        .filter(Boolean);
      const sourceUrls = sortSourcesByResolution(
        (resolved.sources || [])
          .map(normalizeAnimeKaiSourceEntry)
          .filter(Boolean),
      );

      results.push({
        name: server?.name || `Server ${results.length + 1}`,
        server_id: server?.server_id || null,
        episode_id: server?.episode_id || null,
        link_id: server?.link_id || null,
        iframe: resolved.embed_url || null,
        embed_url: resolved.embed_url || null,
        sources: sourceUrls,
        tracks,
        subtitles: tracks.filter((track) => track?.kind !== "thumbnails"),
        thumbnails: tracks.filter((track) => track?.kind === "thumbnails"),
        download: resolved.download || null,
      });
    }

    const normalized = {
      isDub: isDubRequest,
      results,
      intro,
      outro,
    };

    logAnimeKaiDebug("fetchAnimeKaiStreams.result", {
      episodeId,
      type,
      resultCount: results.length,
      linkIds: results.map((entry) => entry.link_id).filter(Boolean),
    });
    printResolvedStreamLogs(type, normalized);

    return setCached(STREAM_CACHE, cacheKey, normalized);
  } catch (error) {
    logAnimeKaiDebug("fetchAnimeKaiStreams.failure", {
      episodeId,
      type,
      error: error instanceof Error ? error.message : String(error),
    });
    return { isDub: type === "dub", results: [] };
  }
}
