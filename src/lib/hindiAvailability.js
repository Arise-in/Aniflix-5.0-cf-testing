export function normalizeHindiTitle(value) {
  if (!value) return "";
  let text = String(value).toLowerCase();
  text = text.replace(/&/g, " and ");
  text = text.replace(/\[[^\]]*]/g, " ").replace(/\([^\)]*\)/g, " ");
  text = text.replace(/\b(season|s)\s*[-:]?\s*\d+\b/g, " ");
  text = text.replace(/\b\d+\s*(st|nd|rd|th)?\s+season\b/g, " ");
  text = text.replace(/\b(\d+)(st|nd|rd|th)\s+season\b/g, " ");
  text = text.replace(/\bseason\s*\d+\b/g, " ");
  text = text.replace(/\bs\d+\b/g, " ");
  text = text.replace(/\bpart\s*\d+\b/g, " ");
  text = text.replace(/\bcour\s*\d+\b/g, " ");
  text = text.replace(/\bfinal\s+season\b/g, " ");
  text = text.replace(/\b(tv|ova|ona|movie|special|dub|dubbed|hindi)\b/g, " ");
  text = text.replace(/[^\p{L}\p{N}\s]+/gu, " ");
  text = text.replace(/\s{2,}/g, " ").trim();
  return text;
}

export function expandHindiTitleVariants(value) {
  if (!value) return [];
  const raw = String(value).trim();
  if (!raw) return [];

  const variants = new Set([raw]);
  if (raw.includes(":")) {
    const beforeColon = raw.split(":")[0]?.trim();
    if (beforeColon) variants.add(beforeColon);
  }
  if (raw.includes(" - ")) {
    const beforeDash = raw.split(" - ")[0]?.trim();
    if (beforeDash) variants.add(beforeDash);
  }

  const noPart = raw.replace(/\bpart\s*\d+\b/gi, "").replace(/\s{2,}/g, " ").trim();
  if (noPart && noPart !== raw) variants.add(noPart);

  const noSeason = raw
    .replace(/\b(season|s)\s*[-:]?\s*\d+\b/gi, "")
    .replace(/\b\d+\s*(st|nd|rd|th)?\s+season\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (noSeason && noSeason !== raw) variants.add(noSeason);

  return Array.from(variants);
}

function collectTitles(titleValue, bucket) {
  if (!titleValue) return;

  if (typeof titleValue === "string") {
    bucket.add(titleValue);
    return;
  }

  if (typeof titleValue === "object") {
    [
      titleValue.english,
      titleValue.romaji,
      titleValue.native,
      titleValue.userPreferred,
    ]
      .filter(Boolean)
      .forEach((title) => bucket.add(title));
  }
}

export function extractAnimeCandidateId(item = {}) {
  const value =
    item?.anilistId ??
    item?.anilist_id ??
    item?.mediaId ??
    item?.id ??
    item?.media?.id ??
    item?.mediaRecommendation?.id ??
    item?.node?.id ??
    null;

  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

export function extractAnimeCandidateMalId(item = {}) {
  const value =
    item?.idMal ??
    item?.malId ??
    item?.mal_id ??
    item?.myanimelist_id ??
    item?.media?.idMal ??
    item?.media?.malId ??
    item?.media?.mal_id ??
    item?.mediaRecommendation?.idMal ??
    item?.mediaRecommendation?.malId ??
    item?.mediaRecommendation?.mal_id ??
    item?.node?.idMal ??
    item?.node?.malId ??
    item?.node?.mal_id ??
    null;

  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

export function extractAnimeCandidateTitles(item = {}) {
  const titles = new Set();

  collectTitles(item?.title, titles);
  collectTitles(item?.media?.title, titles);
  collectTitles(item?.mediaRecommendation?.title, titles);
  collectTitles(item?.node?.title, titles);

  [
    item?.name,
    item?.jname,
    item?.media?.name,
    item?.media?.jname,
    item?.mediaRecommendation?.name,
    item?.mediaRecommendation?.jname,
    item?.node?.name,
    item?.node?.jname,
  ]
    .filter(Boolean)
    .forEach((title) => titles.add(title));

  return Array.from(titles);
}

export function buildHindiLookupFromDataset(aniflixData = []) {
  const byId = new Set();
  const byMalId = new Set();
  const byNameLower = new Set();
  const byNameNormalized = new Set();
  const recordsById = new Map();
  const recordsByMalId = new Map();
  const recordsByNameLower = new Map();
  const recordsByNameNormalized = new Map();

  const addName = (name, item) => {
    if (!name) return;
    const lower = String(name).toLowerCase().trim();
    if (lower) {
      byNameLower.add(lower);
      if (item && !recordsByNameLower.has(lower)) recordsByNameLower.set(lower, item);
    }

    const variants = expandHindiTitleVariants(name);
    for (const variant of variants) {
      const normalized = normalizeHindiTitle(variant);
      if (normalized) {
        byNameNormalized.add(normalized);
        if (item && !recordsByNameNormalized.has(normalized)) recordsByNameNormalized.set(normalized, item);
      }
    }
  };

  const iterable = Array.isArray(aniflixData) ? aniflixData : [];
  for (const item of iterable) {
    if (item?.anilist_id) {
      const id = String(item.anilist_id);
      byId.add(id);
      recordsById.set(id, item);
    }
    if (item?.mal_id || item?.myanimelist_id || item?.idMal || item?.malId) {
      const malId = String(item.mal_id || item.myanimelist_id || item.idMal || item.malId);
      byMalId.add(malId);
      recordsByMalId.set(malId, item);
    }
    addName(item?.name || item?._nameLower, item);
    addName(item?.jname || item?._jnameLower, item);
  }

  return {
    byId,
    byMalId,
    byNameLower,
    byNameNormalized,
    recordsById,
    recordsByMalId,
    recordsByNameLower,
    recordsByNameNormalized,
  };
}

export function findHindiMatch(lookup, item = {}) {
  if (!lookup) return null;
  if (item?._aniflixOnly || item?._isAniflixOnly || item?._aniflixData || item?.aid) {
    return item?._aniflixData || item;
  }

  const id = extractAnimeCandidateId(item);
  if (id && lookup.byId?.has(id)) {
    return lookup.recordsById?.get(id) || true;
  }

  const malId = extractAnimeCandidateMalId(item);
  if (malId && lookup.byMalId?.has(malId)) {
    return lookup.recordsByMalId?.get(malId) || true;
  }

  const titles = extractAnimeCandidateTitles(item);
  for (const title of titles) {
    const lower = String(title).toLowerCase().trim();
    if (lookup.byNameLower?.has(lower)) {
      return lookup.recordsByNameLower?.get(lower) || true;
    }

    const variants = expandHindiTitleVariants(title);
    for (const variant of variants) {
      const normalized = normalizeHindiTitle(variant);
      if (normalized && lookup.byNameNormalized?.has(normalized)) {
        return lookup.recordsByNameNormalized?.get(normalized) || true;
      }
    }
  }

  return null;
}

export function lookupHasHindi(lookup, item = {}) {
  return Boolean(findHindiMatch(lookup, item));
}

export function isHindiAvailable(item = {}, lookup) {
  if (!lookup) return Boolean(item?._aniflixOnly || item?._isAniflixOnly || item?._aniflixData || item?.aid);
  return lookupHasHindi(lookup, item);
}

export function buildHindiMap(aniflixData = []) {
  return buildHindiLookupFromDataset(aniflixData);
}

export function getHindiRouteId(lookup, item = {}) {
  const canonicalId = extractAnimeCandidateId(item);
  if (canonicalId && !String(canonicalId).startsWith("a")) return canonicalId;

  const match = findHindiMatch(lookup, item);
  if (match && typeof match === "object" && match.anilist_id) return String(match.anilist_id);
  if (match && typeof match === "object" && match.aid) return `a${match.aid}`;
  return canonicalId;
}

export function getHindiAid(lookup, item = {}) {
  const match = findHindiMatch(lookup, item);
  if (match && typeof match === "object" && match.aid) return match.aid;
  return null;
}

export function buildHindiIdSet(entries = [], lookup, seedIds = []) {
  const result = new Set((seedIds || []).map((value) => String(value)));
  if (!Array.isArray(entries)) return result;

  for (const entry of entries) {
    if (!lookupHasHindi(lookup, entry)) continue;
    const id = extractAnimeCandidateId(entry);
    if (id) result.add(String(id));
  }

  return result;
}
