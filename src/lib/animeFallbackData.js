function humanizeSegment(segment) {
  return segment
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      if (/^[ivxlcdm]+$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function buildAnimeFallbackTitle(rawId, explicitTitle = null) {
  const preferred = String(explicitTitle || "").trim();
  if (preferred) return preferred;

  const normalized = String(rawId || "")
    .replace(/^a(?=\d+$)/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized || /^\d+$/.test(normalized)) {
    return "Anime";
  }

  return humanizeSegment(normalized);
}

export function buildAnimeFallbackData({
  id = null,
  rawId = null,
  title = null,
  description = "",
} = {}) {
  const resolvedTitle = buildAnimeFallbackTitle(rawId, title);
  const stableId = id ?? rawId ?? null;

  return {
    id: stableId,
    title: {
      romaji: resolvedTitle,
      english: resolvedTitle,
      native: "",
    },
    description,
    coverImage: {
      extraLarge: null,
      large: null,
      medium: null,
      color: null,
    },
    bannerImage: null,
    genres: [],
    episodes: null,
    status: null,
    format: "ANIME",
    studios: { nodes: [] },
    trailer: null,
    averageScore: null,
    source: null,
    season: null,
    seasonYear: null,
    duration: null,
    popularity: null,
    countryOfOrigin: null,
    startDate: { year: null, month: null, day: null },
    endDate: { year: null, month: null, day: null },
    nextAiringEpisode: null,
    airing: false,
    characters: { edges: [] },
    relations: { edges: [] },
    recommendations: { nodes: [] },
    _fallback: true,
  };
}
