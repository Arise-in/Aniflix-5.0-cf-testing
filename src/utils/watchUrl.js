const SERVER_SLUG_TO_NAME = {
  // Hindi provider aliases (preferred in URLs)
  igris: "Filemoon",
  tusk: "RpmShare",
  tank: "Cloudio",

  // Backward compatibility: provider-name slugs
  filemoon: "Filemoon",
  rpmshare: "RpmShare",
  cloudio: "Cloudio",

  // English providers / aliases
  zoro: "Zoro",
  belion: "Zoro",
  bellion: "Zoro",
  beru: "AnimePahe",
  animepahe: "AnimePahe",
};

const SERVER_NAME_TO_ALIAS_SEGMENT = {
  filemoon: "igris",
  igris: "igris",
  rpmshare: "tusk",
  tusk: "tusk",
  cloudio: "tank",
  tank: "tank",
  zoro: "belion",
  belion: "belion",
  bellion: "belion",
  animepahe: "beru",
  beru: "beru",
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

export function buildWatchUrl({
  animeId,
  episodeNumber,
  type = "sub",
  server = null,
  episodeId = null,
}) {
  if (animeId === null || animeId === undefined) return "/anime/watch";
  if (episodeNumber === null || episodeNumber === undefined || episodeNumber === "") {
    return `/anime/watch/${encodeURIComponent(String(animeId))}`;
  }

  const normalizedEpisode = isEpisodeNumberLike(episodeNumber)
    ? String(episodeNumber).trim()
    : "1";

  const normalizedType = normalizeWatchType(type);
  const langSegment = watchTypeToSegment(normalizedType);
  const parts = [
    "/anime/watch",
    encodeURIComponent(String(animeId)),
    encodeURIComponent(normalizedEpisode),
    langSegment,
  ];

  if (normalizedType === "hindi" && server) {
    parts.push(encodeURIComponent(serverNameToSegment(server)));
  } else if (episodeId) {
    parts.push(encodeURIComponent(String(episodeId)));
  }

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
    if (type === "hindi") {
      const resolvedProvider = normalizeServerName(routeTarget) || provider;
      // If Hindi is requested but the target is an English server, do not force
      // Filemoon. Leave it unset so the player can honor current availability.
      if (resolvedProvider === "Zoro" || resolvedProvider === "AnimePahe") {
        provider =
          provider && provider !== "Zoro" && provider !== "AnimePahe"
            ? provider
            : null;
      } else {
        provider = resolvedProvider;
      }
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
  };
}
