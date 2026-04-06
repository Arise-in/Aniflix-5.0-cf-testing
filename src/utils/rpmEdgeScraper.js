import "server-only";

const RPM_API_TIMEOUT_MS = 12000;
const RPM_DEFAULT_VIEWER_HOST = "localhost:3000";
const RPM_AES_KEY = "kiemtienmua911ca";
const RPM_AES_IV = "1234567890oiuytr";
const RPM_CACHE_TTL_MS = 5 * 60 * 1000;
const RPM_DEFAULT_ORIGINS = [
  process.env.ANIFLIX_RPMSHARE_PLAYER_ORIGIN,
  process.env.ANIFLIX_RPMSHARE_API_ORIGIN,
  process.env.ANIFLIX_RPMSHARE_EURL,
  "https://aniflix.rpmvip.com",
  "https://aniflix.rpmvip.com",
];
const RPM_DEBUG_ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.ANIFLIX_DEBUG_RPMSHARE === "1";
const RPM_VERBOSE_DEBUG = process.env.ANIFLIX_DEBUG_RPMSHARE_VERBOSE === "1";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cachedRpmKeyPromise = null;
const rpmResultCache = new Map();
const rpmInflightRequests = new Map();

function logRpmDebug(label, value) {
  if (!RPM_DEBUG_ENABLED) return;

  if (value === undefined) {
    console.log(`[RPM Edge] ${label}`);
    return;
  }

  if (typeof value === "string") {
    console.log(`[RPM Edge] ${label}: ${value}`);
    return;
  }

  try {
    console.log(`[RPM Edge] ${label}: ${JSON.stringify(value, null, 2)}`);
  } catch {
    console.log(`[RPM Edge] ${label}:`, value);
  }
}

function summarizeRpmResponse(endpoint, payload) {
  if (!payload || typeof payload !== "object") return payload;

  if (endpoint === "info") {
    return {
      title: payload.title || null,
      allowDownload: payload.allowDownload === true,
      allowExternal: payload.allowExternal === true,
      superPlayer: payload.superPlayer === true,
      playerId: payload.playerId || payload.player?.id || null,
      poster: payload.poster || null,
      keys: Object.keys(payload),
    };
  }

  if (endpoint === "video") {
    return {
      title: payload.title || null,
      source: payload.source || null,
      thumbnail: payload.thumbnail || null,
      poster: payload.poster || null,
      subtitleLanguages: Object.keys(payload.subtitle || {}),
      playerId: payload.player?.id || null,
      allowDownload: payload.player?.allowDownload === true,
      cfDomain: payload.metric?.cfDomain || null,
      keys: Object.keys(payload),
    };
  }

  if (endpoint === "download") {
    return {
      keys: Object.keys(payload),
      download: extractDownloadUrl(payload),
    };
  }

  return payload;
}

function stripWrappingQuotes(value) {
  return String(value || "").trim().replace(/^['"]+|['"]+$/g, "");
}

function toAbsoluteOrigin(value) {
  const normalized = stripWrappingQuotes(value);
  if (!normalized) return null;

  try {
    const url = /^https?:\/\//i.test(normalized)
      ? new URL(normalized)
      : new URL(`https://${normalized}`);
    return url.origin;
  } catch {
    return null;
  }
}

function toAbsoluteUrl(origin, value) {
  const rawValue = stripWrappingQuotes(value);
  if (!rawValue) return null;

  try {
    return new URL(rawValue, origin).href;
  } catch {
    return null;
  }
}

function normalizeLanguageLabel(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return "Unknown";

  const labels = {
    ar: "Arabic",
    de: "German",
    en: "English",
    es: "Spanish",
    fr: "French",
    hi: "Hindi",
    it: "Italian",
    ja: "Japanese",
    jp: "Japanese",
    pt: "Portuguese",
    ru: "Russian",
  };

  return labels[normalized] || normalized.toUpperCase();
}

function hexToBytes(value) {
  const normalized = String(value || "").trim();
  if (!normalized || normalized.length % 2 !== 0 || /[^a-f0-9]/i.test(normalized)) {
    return null;
  }

  const bytes = new Uint8Array(normalized.length / 2);
  for (let index = 0; index < normalized.length; index += 2) {
    bytes[index / 2] = Number.parseInt(normalized.slice(index, index + 2), 16);
  }

  return bytes;
}

async function getRpmCryptoKey() {
  if (!cachedRpmKeyPromise) {
    cachedRpmKeyPromise = crypto.subtle.importKey(
      "raw",
      encoder.encode(RPM_AES_KEY),
      { name: "AES-CBC" },
      false,
      ["decrypt"],
    );
  }

  return cachedRpmKeyPromise;
}

async function decryptRpmPayload(payload) {
  const bytes = hexToBytes(payload);
  if (!bytes) {
    return JSON.parse(payload);
  }

  const key = await getRpmCryptoKey();
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-CBC", iv: encoder.encode(RPM_AES_IV) },
    key,
    bytes,
  );

  return JSON.parse(decoder.decode(plainBuffer));
}

async function fetchRpmJson(origin, endpoint, searchParams = {}) {
  const url = new URL(`/api/v1/${endpoint}`, origin);

  Object.entries(searchParams || {}).forEach(([key, value]) => {
    if (value === null || value === undefined || value === "") return;
    url.searchParams.set(key, String(value));
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RPM_API_TIMEOUT_MS);

  try {
    logRpmDebug(`GET ${endpoint}`, url.toString());

    const response = await fetch(url.toString(), {
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: "text/plain,application/json;q=0.9,*/*;q=0.8",
      },
    });

    const payload = await response.text();
    if (!response.ok) {
      logRpmDebug(`${endpoint} failed`, {
        status: response.status,
        statusText: response.statusText,
        body: payload,
      });
      throw new Error(`${endpoint} request failed (${response.status})`);
    }

    const parsed = await decryptRpmPayload(payload);
    logRpmDebug(
      `${endpoint} response`,
      RPM_VERBOSE_DEBUG ? parsed : summarizeRpmResponse(endpoint, parsed),
    );
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

function buildCandidateOrigins(embedUrl = null) {
  const seen = new Set();
  const origins = [];

  const pushOrigin = (value) => {
    const origin = toAbsoluteOrigin(value);
    if (!origin) return;
    if (seen.has(origin)) return;
    seen.add(origin);
    origins.push(origin);
  };

  pushOrigin(embedUrl);
  RPM_DEFAULT_ORIGINS.forEach(pushOrigin);

  return origins;
}

function extractRpmCode(value) {
  const rawValue = stripWrappingQuotes(value);
  if (!rawValue) return null;

  try {
    const url = /^https?:\/\//i.test(rawValue)
      ? new URL(rawValue)
      : new URL(`https://placeholder.invalid/${rawValue.replace(/^\/+/, "")}`);

    if (url.hash) {
      const hashCode = url.hash.replace(/^#/, "").trim();
      if (hashCode) return hashCode;
    }

    const pathnameParts = url.pathname.split("/").filter(Boolean);
    const lastPart = pathnameParts[pathnameParts.length - 1];
    if (lastPart && lastPart !== "e") return lastPart;
  } catch {
    // Fall back to raw parsing.
  }

  const hashIndex = rawValue.lastIndexOf("#");
  if (hashIndex >= 0) {
    const hashValue = rawValue.slice(hashIndex + 1).trim();
    if (hashValue) return hashValue;
  }

  const slashValue = rawValue.split("/").filter(Boolean).pop();
  return slashValue ? slashValue.split("?")[0] : null;
}

function stripTrackFragment(value) {
  const rawValue = String(value || "").trim();
  if (!rawValue) return { url: null, language: null };

  const [pathPart, fragmentPart] = rawValue.split("#");
  return {
    url: pathPart || null,
    language: fragmentPart || null,
  };
}

function parseAttributeList(line) {
  const attributes = {};
  const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gi;
  let match = pattern.exec(line);

  while (match) {
    attributes[match[1].toUpperCase()] = match[2].replace(/^"|"$/g, "");
    match = pattern.exec(line);
  }

  return attributes;
}

async function parseMasterPlaylistVariants(masterPlaylist) {
  if (!masterPlaylist) return { qualities: [], audioTracks: [] };

  try {
    const response = await fetch(masterPlaylist, {
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    if (!response.ok) return { qualities: [], audioTracks: [] };

    const text = await response.text();
    const lines = text.split(/\r?\n/);
    const qualities = [];
    const audioTracks = [];
    let pendingStreamAttributes = null;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed.startsWith("#EXT-X-MEDIA:")) {
        const attrs = parseAttributeList(trimmed.slice("#EXT-X-MEDIA:".length));
        if (String(attrs.TYPE || "").toUpperCase() === "AUDIO" && attrs.URI) {
          audioTracks.push({
            language: String(attrs.LANGUAGE || attrs.NAME || "").toLowerCase() || null,
            name: attrs.NAME || normalizeLanguageLabel(attrs.LANGUAGE),
            default: String(attrs.DEFAULT || "").toUpperCase() === "YES",
            url: toAbsoluteUrl(masterPlaylist, attrs.URI),
          });
        }
        continue;
      }

      if (trimmed.startsWith("#EXT-X-STREAM-INF:")) {
        pendingStreamAttributes = parseAttributeList(trimmed.slice("#EXT-X-STREAM-INF:".length));
        continue;
      }

      if (pendingStreamAttributes && !trimmed.startsWith("#")) {
        const resolutionValue = pendingStreamAttributes.RESOLUTION
          ? pendingStreamAttributes.RESOLUTION.split("x").pop()
          : null;

        qualities.push({
          resolution: resolutionValue,
          bandwidth: Number(pendingStreamAttributes.BANDWIDTH) || null,
          framerate: Number(pendingStreamAttributes["FRAME-RATE"]) || null,
          codecs: pendingStreamAttributes.CODECS || null,
          url: toAbsoluteUrl(masterPlaylist, trimmed),
        });
        pendingStreamAttributes = null;
      }
    }

    return { qualities, audioTracks };
  } catch {
    return { qualities: [], audioTracks: [] };
  }
}

function extractDownloadUrl(payload, seen = new Set()) {
  if (!payload) return null;

  if (typeof payload === "string") {
    return /^https?:\/\//i.test(payload) ? payload : null;
  }

  if (Array.isArray(payload)) {
    for (const entry of payload) {
      const found = extractDownloadUrl(entry, seen);
      if (found) return found;
    }
    return null;
  }

  if (typeof payload !== "object") return null;
  if (seen.has(payload)) return null;
  seen.add(payload);

  for (const key of ["download", "url", "file", "link", "src", "direct"]) {
    const candidate = extractDownloadUrl(payload[key], seen);
    if (candidate) return candidate;
  }

  for (const value of Object.values(payload)) {
    const candidate = extractDownloadUrl(value, seen);
    if (candidate) return candidate;
  }

  return null;
}

export async function scrapeRpmVideo(input, options = {}) {
  const code = extractRpmCode(input);
  if (!code) return null;

  const viewerHost = stripWrappingQuotes(options.viewerHost) || RPM_DEFAULT_VIEWER_HOST;
  const width = Number.parseInt(options.width, 10) || 1920;
  const height = Number.parseInt(options.height, 10) || 1080;
  const origins = buildCandidateOrigins(options.embedUrl || input);
  const cacheKey = `${code}|${viewerHost}|${width}x${height}`;
  const cached = rpmResultCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < RPM_CACHE_TTL_MS) {
    logRpmDebug("cache hit", {
      cacheKey,
      code,
      origin: cached.data?.origin || null,
      masterPlaylist: cached.data?.masterPlaylist || null,
    });
    return cached.data;
  }

  const pending = rpmInflightRequests.get(cacheKey);
  if (pending) {
    logRpmDebug("awaiting in-flight scrape", {
      cacheKey,
      code,
    });
    return pending;
  }

  const requestPromise = (async () => {
  logRpmDebug("Starting scrape", {
    input,
    code,
    viewerHost,
    width,
    height,
    origins,
  });

    let activeOrigin = null;
    let info = null;
    let video = null;

    for (const origin of origins) {
      try {
        logRpmDebug("Trying origin", origin);
        const [nextInfo, nextVideo] = await Promise.all([
          fetchRpmJson(origin, "info", { id: code }),
          fetchRpmJson(origin, "video", { id: code, w: width, h: height, r: viewerHost }),
        ]);

        if (!nextVideo?.source) {
          logRpmDebug("Origin returned no playable source", {
            origin,
            code,
          });
          continue;
        }

        activeOrigin = origin;
        info = nextInfo;
        video = nextVideo;
        logRpmDebug("Using origin", origin);
        break;
      } catch (error) {
        logRpmDebug("Origin failed", {
          origin,
          code,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
    }

    if (!activeOrigin || !video?.source) {
      logRpmDebug("No playable RPM source found", { input, code, origins });
      return null;
    }

    const poster = toAbsoluteUrl(activeOrigin, video.poster || info?.poster || null);
    const thumbnailVtt = toAbsoluteUrl(activeOrigin, video.thumbnail || null);
    const subtitles = Object.entries(video.subtitle || {}).map(([languageKey, rawValue]) => {
      const parsed = stripTrackFragment(rawValue);
      const normalizedLanguage = parsed.language || languageKey || "";
      return {
        language: normalizedLanguage.toLowerCase() || null,
        label: normalizeLanguageLabel(normalizedLanguage || languageKey),
        default: String(normalizedLanguage || languageKey).toLowerCase() === "en",
        url: toAbsoluteUrl(activeOrigin, parsed.url),
      };
    }).filter((track) => track.url);

    const { qualities, audioTracks } = await parseMasterPlaylistVariants(video.source);

    let downloadUrl = null;
    const allowDownload = video?.player?.allowDownload === true || info?.allowDownload === true;
    if (allowDownload) {
      try {
        const downloadPayload = await fetchRpmJson(activeOrigin, "download", { id: code });
        downloadUrl = extractDownloadUrl(downloadPayload);
        logRpmDebug("download resolved", {
          code,
          origin: activeOrigin,
          download: downloadUrl,
        });
      } catch {
        downloadUrl = null;
      }
    }

    const result = {
      code,
      origin: activeOrigin,
      title: video.title || info?.title || null,
      poster,
      masterPlaylist: video.source,
      qualities: qualities.filter((entry) => entry.url),
      audioTracks: audioTracks.filter((entry) => entry.url),
      subtitles,
      thumbnail: thumbnailVtt,
      spritesheet: thumbnailVtt
        ? {
            vtt: thumbnailVtt,
            image: thumbnailVtt.replace(/\.vtt($|\?)/i, ".jpg$1"),
          }
        : null,
      download: downloadUrl,
      allowDownload,
      info,
      video,
    };

    rpmResultCache.set(cacheKey, {
      ts: Date.now(),
      data: result,
    });

    logRpmDebug("Resolved stream payload", {
      code,
      origin: activeOrigin,
      masterPlaylist: result.masterPlaylist,
      poster: result.poster,
      thumbnail: result.thumbnail,
      subtitleLanguages: result.subtitles.map((entry) => entry.language || entry.label),
      audioTrackLanguages: result.audioTracks.map((entry) => entry.language || entry.name),
      qualityLabels: result.qualities.map((entry) => entry.resolution || "auto"),
      download: result.download,
    });

    return result;
  })().finally(() => {
    rpmInflightRequests.delete(cacheKey);
  });

  rpmInflightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

export { extractRpmCode };
