export function normalizeHindiTitle(value) {
  if (!value) return "";
  let text = String(value).toLowerCase();
  text = text.replace(/\[[^\]]*]/g, " ").replace(/\([^\)]*\)/g, " ");
  text = text.replace(/\b(\d+)(st|nd|rd|th)\s+season\b/g, " ");
  text = text.replace(/\bseason\s*\d+\b/g, " ");
  text = text.replace(/\bpart\s*\d+\b/g, " ");
  text = text.replace(/\bcour\s*\d+\b/g, " ");
  text = text.replace(/\bfinal\s+season\b/g, " ");
  text = text.replace(/[^a-z0-9]+/g, " ");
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
  const byNameLower = new Set();
  const byNameNormalized = new Set();

  const addName = (name) => {
    if (!name) return;
    const lower = String(name).toLowerCase().trim();
    if (lower) byNameLower.add(lower);

    const variants = expandHindiTitleVariants(name);
    for (const variant of variants) {
      const normalized = normalizeHindiTitle(variant);
      if (normalized) byNameNormalized.add(normalized);
    }
  };

  const iterable = Array.isArray(aniflixData) ? aniflixData : [];
  for (const item of iterable) {
    if (item?.anilist_id) byId.add(String(item.anilist_id));
    addName(item?.name || item?._nameLower);
    addName(item?.jname || item?._jnameLower);
  }

  return { byId, byNameLower, byNameNormalized };
}

export function lookupHasHindi(lookup, item = {}) {
  if (!lookup) return false;
  if (item?._aniflixOnly || item?._isAniflixOnly || item?._aniflixData || item?.aid) {
    return true;
  }

  const id = extractAnimeCandidateId(item);
  if (id && lookup.byId?.has(id)) {
    return true;
  }

  const titles = extractAnimeCandidateTitles(item);
  for (const title of titles) {
    const lower = String(title).toLowerCase().trim();
    if (lookup.byNameLower?.has(lower)) {
      return true;
    }

    const variants = expandHindiTitleVariants(title);
    for (const variant of variants) {
      const normalized = normalizeHindiTitle(variant);
      if (normalized && lookup.byNameNormalized?.has(normalized)) {
        return true;
      }
    }
  }

  return false;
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
