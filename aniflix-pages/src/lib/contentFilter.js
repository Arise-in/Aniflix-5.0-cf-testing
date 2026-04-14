export const HIDE_ADULT_CONTENT_COOKIE = "aniflix_hide_adult";

const ADULT_GENRES = new Set(["hentai", "ecchi", "erotica"]);
const ADULT_TAG_HINTS = [
  "nudity",
  "sexual",
  "sex",
  "hentai",
  "erotica",
  "explicit",
  "fetish",
  "bondage",
  "incest",
  "mature",
];
const ADULT_RATING_HINTS = [/^rx/i, /\br\+\b/i, /18\+/i, /\badult\b/i, /\bnudity\b/i, /\bsexual\b/i, /\bhentai\b/i];

export function parseBooleanFlag(value, fallback = false) {
  if (typeof value === "boolean") return value;
  if (value === undefined || value === null || value === "") return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

export function syncHideAdultContentCookie(enabled) {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${HIDE_ADULT_CONTENT_COOKIE}=${enabled ? "1" : "0"}; path=/; max-age=${maxAge}; samesite=lax`;
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function flattenTextList(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => flattenTextList(entry));
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  if (typeof value === "object") {
    if (value?.tag?.name) return [String(value.tag.name)];
    if (value?.name) return [String(value.name)];
    if (value?.genre) return [String(value.genre)];
  }
  return [];
}

function getPrimaryContentSubject(item) {
  if (!item || typeof item !== "object") return item;
  return item.media || item.mediaRecommendation || item.node || item;
}

function collectCandidateTexts(item) {
  const subject = getPrimaryContentSubject(item);
  const genres = [
    ...flattenTextList(subject?.genres),
    ...flattenTextList(subject?.genre),
    ...flattenTextList(subject?._aniflixData?.genre),
  ].map(normalizeText);

  const tags = [
    ...flattenTextList(subject?.tags),
    ...flattenTextList(subject?._aniflixData?.tags),
  ].map(normalizeText);

  const ratings = [
    subject?.pg_rating,
    subject?.rating,
    subject?.ageRating,
    subject?.age_rating,
    subject?._aniflixData?.pg_rating,
  ]
    .filter(Boolean)
    .map((value) => String(value).trim());

  return { subject, genres, tags, ratings };
}

export function isAdultContent(item) {
  if (!item) return false;
  const { subject, genres, tags, ratings } = collectCandidateTexts(item);

  if (subject?.isAdult === true || subject?._aniflixData?.isAdult === true) {
    return true;
  }

  if (genres.some((genre) => ADULT_GENRES.has(genre))) {
    return true;
  }

  if (tags.some((tag) => ADULT_TAG_HINTS.some((hint) => tag.includes(hint)))) {
    return true;
  }

  if (ratings.some((rating) => ADULT_RATING_HINTS.some((pattern) => pattern.test(rating)))) {
    return true;
  }

  return false;
}

export function filterContentList(items, hideAdultContent = false) {
  if (!Array.isArray(items)) return [];
  if (!hideAdultContent) return items;
  return items.filter((item) => !isAdultContent(item));
}

export function sanitizeAnilistMedia(media, hideAdultContent = false) {
  if (!media) return media;
  if (hideAdultContent && isAdultContent(media)) return null;
  if (!hideAdultContent) return media;

  const next = { ...media };

  if (media?.recommendations?.nodes) {
    next.recommendations = {
      ...media.recommendations,
      nodes: filterContentList(media.recommendations.nodes, true),
    };
  }

  if (media?.relations?.edges) {
    next.relations = {
      ...media.relations,
      edges: filterContentList(media.relations.edges, true),
    };
  }

  return next;
}

export function filterObjectCollections(payload, hideAdultContent = false, keys = []) {
  if (!payload || typeof payload !== "object" || !hideAdultContent) return payload;
  const next = { ...payload };
  for (const key of keys) {
    if (Array.isArray(next[key])) {
      next[key] = filterContentList(next[key], true);
    }
  }
  return next;
}
