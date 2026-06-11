const ANIKAI_CANONICAL_NAME = "Anikai";


const ANIKAI_SERVER_SLUGS = new Set([
  "zoro",
  "hianime",
  "anikai",
  "animekai",
  "aniflixkai",
  "bellion",
  "anikoto",
]);

const SERVER_SLUG_TO_NAME = {
  // Hindi provider aliases (preferred in URLs)
  igris: "Filemoon",
  tank: "Cloudio",
  "dd-1": "DesiDub 1",
  "dd-2": "DesiDub 2",
  "dd-3": "DesiDub 3",
  "dd-4": "DesiDub 4",
  "desidub-1": "DesiDub 1",
  "desidub-2": "DesiDub 2",
  "desidub-3": "DesiDub 3",
  "desidub-4": "DesiDub 4",
  vmoly: "Vmoly",
  vidmoly: "Vmoly",
  greed: "Vmoly",
  mirror: "Mirror",
  desidub: "Vmoly",

  kamish: "Kamish",
  jima: "Jima",

  // Backward compatibility: provider-name slugs
  filemoon: "Filemoon",
  cloudio: "Cloudio",

  // English provider aliases
  zoro: ANIKAI_CANONICAL_NAME,
  hianime: ANIKAI_CANONICAL_NAME,
  anikai: ANIKAI_CANONICAL_NAME,
  animekai: ANIKAI_CANONICAL_NAME,
  aniflixkai: ANIKAI_CANONICAL_NAME,
  bellion: ANIKAI_CANONICAL_NAME,

  // Miruro provider mappings
  zenith: "Zenith",
  ally: "Zenith",
  titan: "Titan",
  bonk: "Titan",
  phantom: "Phantom",
  bee: "Phantom",
  eclipse: "Eclipse",
  kiwi: "Eclipse",
  hop: "Hop",
  dune: "Dune",
  moo: "Moo",
  nexus: "Nexus",
  bun: "Nexus",
  vortex: "Vortex",
  nun: "Vortex",
  nova: "Nova",
  twin: "Nova",
};

const SERVER_NAME_TO_ALIAS_SEGMENT = {
  filemoon: "igris",
  igris: "igris",
  cloudio: "tank",
  tank: "tank",
  "desidub-1": "dd-1",
  "desidub-2": "dd-2",
  "desidub-3": "dd-3",
  "desidub-4": "dd-4",
  "dd-1": "dd-1",
  "dd-2": "dd-2",
  "dd-3": "dd-3",
  "dd-4": "dd-4",
  vmoly: "greed",
  vidmoly: "greed",
  greed: "greed",
  mirror: "mirror",
  desidub: "greed",

  kamish: "kamish",
  jima: "jima",
  zoro: "bellion",
  hianime: "bellion",
  anikai: "bellion",
  animekai: "bellion",
  aniflixkai: "bellion",
  bellion: "bellion",

  // Miruro aliases mapping
  zenith: "zenith",
  ally: "zenith",
  titan: "titan",
  bonk: "titan",
  phantom: "phantom",
  bee: "phantom",
  eclipse: "eclipse",
  kiwi: "eclipse",
  hop: "hop",
  dune: "dune",
  moo: "moo",
  nexus: "nexus",
  bun: "nexus",
  vortex: "vortex",
  nun: "vortex",
  nova: "nova",
  twin: "nova",
};

const WATCH_TYPE_ALIASES = {
  hindi: "hindi",
  hin: "hindi",
  hi: "hindi",
  dub: "dub",
  english: "dub",
  eng: "dub",
  sub: "sub",
  jap: "sub",
  japanese: "sub",
  jp: "sub",
  jpn: "sub",
};

const DEFAULT_SERVER_SEGMENT_BY_TYPE = {
  hindi: "igris",
  dub: "titan",
  sub: "titan",
};

function firstValue(value) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function decodeSegment(value) {
  if (value === null || value === undefined) return null;
  const input = String(value);
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

function toSlug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getQueryParam(searchParams, key) {
  if (!searchParams) return null;
  if (typeof searchParams.get === "function") {
    return firstValue(searchParams.get(key));
  }
  return firstValue(searchParams[key]);
}

function isLanguageToken(token) {
  if (!token) return false;
  return Boolean(WATCH_TYPE_ALIASES[toSlug(token)]);
}

function isEpisodeNumberLike(value) {
  if (!value) return false;
  const text = String(value).trim();
  return /^\d+$/.test(text) && Number(text) > 0;
}

function isKnownServerSegment(value) {
  const slug = toSlug(value);
  if (!slug) return false;
  return (
    Object.prototype.hasOwnProperty.call(SERVER_SLUG_TO_NAME, slug) ||
    Object.prototype.hasOwnProperty.call(SERVER_NAME_TO_ALIAS_SEGMENT, slug)
  );
}

function hasEntries(value) {
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

export function isAnikaiServerName(server) {
  const slug = toSlug(server);
  if (!slug) return false;
  return ANIKAI_SERVER_SLUGS.has(slug);
}

export function isAniflixOnlyAnimeId(animeId) {
  const text = String(animeId || "").trim();
  return /^a\d+$/i.test(text);
}

export function resolvePreferredWatchType({
  hasHindi = false,
  hasEnglish = false,
  hasJapanese = false,
  fallback = "sub",
} = {}) {
  if (hasHindi) return "hindi";
  if (hasEnglish) return "dub";
  if (hasJapanese) return "sub";
  return normalizeWatchType(fallback);
}

export function resolveEpisodeWatchType(episode, fallback = "sub") {
  return resolvePreferredWatchType({
    hasHindi: hasEntries(episode?.servers?.hindi) || Boolean(episode?.isHindi) || Boolean(episode?.hasHindi),
    hasEnglish: hasEntries(episode?.servers?.eng) || hasEntries(episode?.episodes?.dub) || Boolean(episode?.hasEnglish),
    hasJapanese: hasEntries(episode?.servers?.jap) || hasEntries(episode?.episodes?.sub) || Boolean(episode?.hasJapanese),
    fallback,
  });
}

export function normalizeWatchType(value, fallback = "sub") {
  const normalized = WATCH_TYPE_ALIASES[toSlug(value)];
  if (normalized) return normalized;
  return WATCH_TYPE_ALIASES[toSlug(fallback)] || "sub";
}

export function watchTypeToSegment(type) {
  const normalized = normalizeWatchType(type);
  if (normalized === "hindi") return "hindi";
  if (normalized === "dub") return "eng";
  return "jap";
}

export function normalizeServerName(server) {
  if (!server) return null;
  const slug = toSlug(server);
  if (!slug) return null;
  return SERVER_SLUG_TO_NAME[slug] || String(server);
}

export function serverNameToSegment(server) {
  if (!server) return null;
  const slug = toSlug(server);
  if (!slug) return null;
  // Always emit short alias segments for known servers.
  if (SERVER_NAME_TO_ALIAS_SEGMENT[slug]) return SERVER_NAME_TO_ALIAS_SEGMENT[slug];

  // If this slug resolves to a canonical name, emit canonical alias when possible.
  const canonicalName = SERVER_SLUG_TO_NAME[slug];
  if (canonicalName) {
    const canonicalSlug = toSlug(canonicalName);
    if (SERVER_NAME_TO_ALIAS_SEGMENT[canonicalSlug]) {
      return SERVER_NAME_TO_ALIAS_SEGMENT[canonicalSlug];
    }
  }

  return slug;
}

const HINDI_SERVER_SEGMENTS = new Set(["igris", "tank", "dd-1", "dd-2", "dd-3", "dd-4", "vmoly", "greed", "mirror", "kamish", "jima"]);

export function isHindiServerName(server) {
  return HINDI_SERVER_SEGMENTS.has(serverNameToSegment(server));
}

export function isIgrisServerName(server) {
  return serverNameToSegment(server) === "igris";
}

function getHindiServerSegment(server) {
  const segment = serverNameToSegment(server);
  return HINDI_SERVER_SEGMENTS.has(segment) ? segment : null;
}

export function buildWatchUrl({
  animeId,
  episodeNumber,
  type = null,
  server = null,
  episode = null,
}) {
  if (animeId === null || animeId === undefined) return "/anime/watch";
  if (episodeNumber === null || episodeNumber === undefined || episodeNumber === "") {
    return `/anime/watch/${encodeURIComponent(String(animeId))}`;
  }

  const normalizedEpisode = isEpisodeNumberLike(episodeNumber)
    ? String(episodeNumber).trim()
    : "1";

  const normalizedType = normalizeWatchType(
    type ?? (isAniflixOnlyAnimeId(animeId) ? "hindi" : "sub"),
  );

  let resolvedServer = server;
  if (episode?.servers) {
    let list = [];
    if (normalizedType === "hindi") {
      list = episode.servers.hindi || [];
    } else if (normalizedType === "dub") {
      list = episode.servers.eng || [];
    } else {
      list = episode.servers.jap || [];
    }

    const isServerAvailable = (srvName) => {
      if (!srvName) return false;
      const targetSeg = serverNameToSegment(srvName);
      return list.some((s) => {
        const name = s.server_name || s.server_alias || s.name || "";
        return serverNameToSegment(name) === targetSeg;
      });
    };

    if (!resolvedServer || resolvedServer.toLowerCase() === "desidub" || !isServerAvailable(resolvedServer)) {
      const sortedList = [...list].sort((a, b) => {
        const rA = typeof a.rank === "number" ? a.rank : 99;
        const rB = typeof b.rank === "number" ? b.rank : 99;
        return rA - rB;
      });
      const topSrv = sortedList.find((s) => s.server_name || s.server_alias || s.name);
      if (topSrv) {
        resolvedServer = topSrv.server_alias || topSrv.server_name || topSrv.name;
      }
    }
  }

  const langSegment = watchTypeToSegment(normalizedType);
  const serverSegment = normalizedType === "hindi"
    ? getHindiServerSegment(resolvedServer) || DEFAULT_SERVER_SEGMENT_BY_TYPE.hindi
    : resolvedServer
      ? serverNameToSegment(resolvedServer)
      : DEFAULT_SERVER_SEGMENT_BY_TYPE[normalizedType] || DEFAULT_SERVER_SEGMENT_BY_TYPE.sub;
  const parts = [
    "/anime/watch",
    encodeURIComponent(String(animeId)),
    encodeURIComponent(normalizedEpisode),
    langSegment,
    encodeURIComponent(serverSegment || DEFAULT_SERVER_SEGMENT_BY_TYPE.sub),
  ];

  return parts.join("/");
}

export function parseWatchRoute({ watchSegments = [], searchParams = null } = {}) {
  const segments = (Array.isArray(watchSegments) ? watchSegments : [])
    .map((segment) => decodeSegment(segment))
    .filter((segment) => segment !== null && segment !== "");

  const queryId = decodeSegment(getQueryParam(searchParams, "id"));
  const queryEp = decodeSegment(getQueryParam(searchParams, "ep"));
  const queryType = decodeSegment(getQueryParam(searchParams, "type"));
  const queryHost = decodeSegment(getQueryParam(searchParams, "host"));
  const queryServer = decodeSegment(getQueryParam(searchParams, "server"));
  const queryEpisodeId = decodeSegment(getQueryParam(searchParams, "epid"));



  let animeId = segments[0] || queryId || null;
  let episodeNumber = null;
  let rawType = null;
  let routeTarget = null;
  let format = "legacy";

  if (segments.length >= 4) {
    // /anime/watch/:animeId/:epNum/:lang/:target
    episodeNumber = segments[1];
    rawType = segments[2];
    routeTarget = segments[3];
    format = "compact-v2";
  } else if (segments.length === 3) {
    if (isLanguageToken(segments[1])) {
      // Optional compatibility: /anime/watch/:animeId/:lang/:target
      rawType = segments[1];
      routeTarget = segments[2];
      episodeNumber = isEpisodeNumberLike(routeTarget) ? routeTarget : queryEp;
      format = "compact-v1";
    } else {
      // /anime/watch/:animeId/:epNum/:lang
      episodeNumber = segments[1];
      rawType = segments[2];
      format = "compact-v2";
    }
  } else if (segments.length >= 2) {
    // /anime/watch/:animeId/:epNum
    episodeNumber = segments[1];
    format = "legacy";
  }

  if (!episodeNumber) episodeNumber = queryEp || null;

  const type = normalizeWatchType(rawType || queryType || "sub");
  let provider = normalizeServerName(queryServer || queryHost);
  let episodeId = queryEpisodeId || null;

  if (routeTarget) {
    const routeTargetIsServer = isKnownServerSegment(routeTarget);
    const resolvedRouteTarget = routeTargetIsServer ? normalizeServerName(routeTarget) : null;
    if (type === "hindi") {
      const resolvedProvider = resolvedRouteTarget || provider;
      // If Hindi is requested but the target is an English server, do not force
      // Filemoon. Leave it unset so the player can honor current availability.
      if (resolvedProvider === ANIKAI_CANONICAL_NAME) {
        provider =
          provider &&
          provider !== ANIKAI_CANONICAL_NAME
            ? provider
            : null;
        episodeId = null;
      } else if (resolvedRouteTarget) {
        provider = resolvedProvider;
        episodeId = null;
      } else {
        episodeId = episodeId || routeTarget;
      }
    } else if (resolvedRouteTarget) {
      provider = resolvedRouteTarget;
      episodeId = null;
    } else if (!episodeId) {
      episodeId = routeTarget;
    }
  }

  return {
    animeId,
    episodeNumber,
    type,
    provider,
    episodeId,
    target: routeTarget,
    format,
    isInstant: false,
  };
}

function decodeBase64(value) {
  try {
    const normalized = String(value || "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const padding =
      normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
    const base64 = `${normalized}${padding}`;
    if (typeof Buffer !== "undefined") {
      return Buffer.from(base64, "base64").toString("utf8");
    }
    return atob(base64);
  } catch {
    return "";
  }
}

export function isDirectPlayableUrl(url) {
  let v = String(url || "");
  if (!v) return false;

  if (/\/api\/hlsproxy\b/i.test(v)) {
    try {
      const urlObj = new URL(v, typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");
      const token = urlObj.searchParams.get("token");
      if (token) {
        const [encodedBody] = token.split(".");
        if (encodedBody) {
          const decodedStr = decodeBase64(encodedBody);
          if (decodedStr) {
            const parsed = JSON.parse(decodedStr);
            const targetUrl = parsed?.payload?.url;
            if (targetUrl) {
              v = String(targetUrl);
            }
          }
        }
      }
    } catch {
      // Fall through to basic checks if decoding fails
    }
  }

  if (/pahe\.win/i.test(v)) return false;
  if (/https?:\/\/kwik\.[^/]+\/[ef]\//i.test(v)) return false;
  return (
    /\.m3u8($|\?)/i.test(v) ||
    /\.mp4($|\?)/i.test(v) ||
    /\/mp4\//i.test(v) ||
    /owocdn\.top/i.test(v) ||
    /\/api\/player\/frame\b/i.test(v)
  );
}
