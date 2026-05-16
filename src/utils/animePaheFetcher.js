import {
  fetchPaheReleasePage,
  fetchPaheEpisodeData,
  searchPahe,
  getPaheExternalIds,
} from "@/lib/pahe";
import { AnimeInfoAnilist } from "@/lib/Anilistfunctions";

const ANIMEPAHE_RELEASES_PER_PAGE = 30;
const NON_EPISODIC_FORMATS = new Set(["MOVIE", "SPECIAL", "MUSIC"]);
const animePaheOffsetCache = new Map();
const animePaheMediaHintCache = new Map();
const seasonalAnimeMap = new Map(); // Cache for seasonal structure

/**
 * Known anime that need special seasonal handling in AnimePahe
 * Maps anime to their season structure since AnimePahe stores them continuously
 */
const SEASONAL_ANIME_DATABASE = new Map([
  // Jujutsu Kaisen example
  [9253, { // AniList ID for Jujutsu Kaisen
    malId: 40748,
    seasons: [
      { season: 1, anilistId: 9253, episodes: 24, startEpisode: 1 },
      { season: 2, anilistId: 111350, episodes: 23, startEpisode: 25 },
      { season: 3, anilistId: 177881, episodes: 23, startEpisode: 48 },
    ],
    totalEpisodes: 70,
    isContinuous: true, // Episodes in AnimePahe are continuous (1-70) not per-season
  }],
  // Add more anime as needed
]);

/**
 * Intelligently detects if an anime follows a seasonal structure in AnimePahe
 * Returns season mapping if detected, null otherwise
 */
async function detectSeasonalStructure(anilistId, title, episodeCount) {
  // Check if already in our known database
  if (SEASONAL_ANIME_DATABASE.has(anilistId)) {
    return SEASONAL_ANIME_DATABASE.get(anilistId);
  }

  // Try to fetch AniList relations to detect seasonal pattern
  try {
    const media = await AnimeInfoAnilist(anilistId);
    if (!media) return null;

    const seasonalChain = [];
    const visited = new Set();
    
    // Traverse the anime's relations to find all seasons
    const traverse = async (currentId, direction = "both") => {
      if (visited.has(currentId)) return;
      visited.add(currentId);

      try {
        const data = await AnimeInfoAnilist(currentId);
        if (!data || NON_EPISODIC_FORMATS.has(data.format)) return;

        seasonalChain.push({
          id: currentId,
          title: data.title?.english || data.title?.romaji,
          episodes: data.episodes || 12,
          startDate: data.startDate?.year,
          format: data.format,
        });

        // Find SEQUEL and PREQUEL relations
        const edges = data.relations?.edges || [];
        for (const edge of edges) {
          const relType = edge.relationType?.toUpperCase();
          
          if ((direction === "both" || direction === "next") && relType === "SEQUEL") {
            await traverse(edge.node?.id, "next");
          }
          if ((direction === "both" || direction === "prev") && relType === "PREQUEL") {
            await traverse(edge.node?.id, "prev");
          }
        }
      } catch {
        return;
      }
    };

    await traverse(anilistId);

    // Check if this is a true seasonal chain (consecutive episodes)
    if (seasonalChain.length >= 2) {
      const isTrueSeasonal = seasonalChain.every((s) => 
        s.format && !NON_EPISODIC_FORMATS.has(s.format)
      );

      if (isTrueSeasonal) {
        // Sort by start date
        seasonalChain.sort((a, b) => (a.startDate || 0) - (b.startDate || 0));

        let offset = 0;
        const seasons = seasonalChain.map((s, idx) => {
          const seasonData = {
            season: idx + 1,
            anilistId: s.id,
            episodes: s.episodes,
            startEpisode: offset + 1,
          };
          offset += s.episodes;
          return seasonData;
        });

        const structure = {
          malId: media.idMal,
          seasons,
          totalEpisodes: offset,
          isContinuous: true,
          detected: true,
          fetchedAt: new Date().toISOString(),
        };

        // Cache this for future use
        SEASONAL_ANIME_DATABASE.set(anilistId, structure);
        return structure;
      }
    }
  } catch (err) {
    console.warn(`[SeasonalDetection] Failed for ${anilistId}:`, err.message);
  }

  return null;
}

/**
 * Maps an episode from AnimePahe continuous numbering to seasonal structure
 * Example: JJK episode 25 in AnimePahe → Season 2, Episode 1
 */
function mapEpisodeToSeason(episodeNumber, seasonalStructure) {
  if (!seasonalStructure || !seasonalStructure.seasons) {
    return {
      episodeNumber,
      season: null,
      seasonEpisode: null,
    };
  }

  for (const seasonData of seasonalStructure.seasons) {
    const seasonEnd = seasonData.startEpisode + seasonData.episodes - 1;
    
    if (episodeNumber >= seasonData.startEpisode && episodeNumber <= seasonEnd) {
      const seasonEpisode = episodeNumber - seasonData.startEpisode + 1;
      return {
        episodeNumber,
        season: seasonData.season,
        seasonEpisode,
        anilistId: seasonData.anilistId,
        absoluteNumber: episodeNumber,
      };
    }
  }

  return {
    episodeNumber,
    season: null,
    seasonEpisode: null,
    absoluteNumber: episodeNumber,
  };
}

/**
 * Inverse mapping: converts season + episode to continuous AnimePahe episode number
 * Example: Season 2, Episode 1 of JJK → Episode 25 in AnimePahe
 */
function mapSeasonToEpisode(season, episodeInSeason, seasonalStructure) {
  if (!seasonalStructure || !seasonalStructure.seasons) {
    return episodeInSeason;
  }

  const seasonData = seasonalStructure.seasons.find((s) => s.season === season);
  if (!seasonData) return episodeInSeason;

  return seasonData.startEpisode + episodeInSeason - 1;
}

/**
 * Enhanced episode metadata merger that respects seasonal structure
 */
async function enhanceEpisodeWithSeasonalContext(episode, seasonalStructure) {
  const enhanced = { ...episode };

  if (seasonalStructure) {
    const mapping = mapEpisodeToSeason(episode.number, seasonalStructure);
    
    enhanced.absoluteNumber = mapping.absoluteNumber;
    enhanced.season = mapping.season;
    enhanced.seasonEpisode = mapping.seasonEpisode;
    enhanced.seasonAnilistId = mapping.anilistId;
    
    // Create display title that shows seasonal context
    if (mapping.season && mapping.seasonEpisode) {
      enhanced.displayTitle = `S${mapping.season}E${mapping.seasonEpisode}: ${episode.title || `Episode ${mapping.seasonEpisode}`}`;
    }
  }

  return enhanced;
}

// ==================== ORIGINAL FUNCTIONS (KEPT FOR COMPATIBILITY) ====================

function normalize(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a, b) {
  const left = String(a || "");
  const right = String(b || "");
  const rows = left.length;
  const cols = right.length;
  const dp = Array.from({ length: rows + 1 }, (_, row) => [
    row,
    ...Array(cols).fill(0),
  ]);

  for (let col = 0; col <= cols; col += 1) {
    dp[0][col] = col;
  }

  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= cols; col += 1) {
      dp[row][col] =
        left[row - 1] === right[col - 1]
          ? dp[row - 1][col - 1]
          : 1 +
            Math.min(dp[row - 1][col], dp[row][col - 1], dp[row - 1][col - 1]);
    }
  }

  return dp[rows][cols];
}

function titleScore(query, candidate) {
  const q = normalize(query);
  const c = normalize(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1000;

  if (c.startsWith(q) && Math.abs(c.length - q.length) <= 5) return 850;
  if (q.startsWith(c) && Math.abs(c.length - q.length) <= 5) return 850;

  if (c.includes(q) || q.includes(c)) {
    const ratio = Math.min(q.length, c.length) / Math.max(q.length, c.length);
    return 500 + Math.round(ratio * 300);
  }

  const qWords = new Set(q.split(" ").filter((word) => word.length > 2));
  const cWords = c.split(" ").filter((word) => word.length > 2);
  if (qWords.size > 0) {
    const overlap = cWords.filter((word) => qWords.has(word)).length;
    const overlapRatio = overlap / Math.max(qWords.size, cWords.length);
    if (overlapRatio >= 0.8) {
      return Math.round(200 + overlapRatio * 300);
    }
  }

  if (q.length <= 40 && c.length <= 40) {
    const distance = levenshtein(q, c);
    const similarity = 1 - distance / Math.max(q.length, c.length);
    if (similarity >= 0.85) {
      return Math.round(similarity * 400);
    }
  }

  return 0;
}

function parseEpisodeNumber(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePositiveEpisodeNumber(value) {
  const parsed = parseEpisodeNumber(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeEpisodeNumberList(values = []) {
  const list = Array.isArray(values) ? values : [values];
  const seen = new Set();
  const out = [];

  for (const value of list) {
    const parsed = parsePositiveEpisodeNumber(value);
    if (!parsed || seen.has(parsed)) continue;
    seen.add(parsed);
    out.push(parsed);
  }

  return out.sort((a, b) => a - b);
}

function buildEpisodeNumberRange(count) {
  const total = parsePositiveEpisodeNumber(count);
  if (!total) return [];
  return Array.from({ length: total }, (_, index) => index + 1);
}

function getReleasePageForEpisode(episodeNumber) {
  const target = parsePositiveEpisodeNumber(episodeNumber);
  if (!target) return null;
  return Math.max(1, Math.ceil(target / ANIMEPAHE_RELEASES_PER_PAGE));
}

function getDirectLookupPages(episodeNumber) {
  const page = getReleasePageForEpisode(episodeNumber);
  if (!page) return [];
  return [page, page - 1, page + 1].filter(
    (value, index, arr) => value > 0 && arr.indexOf(value) === index,
  );
}

function findReleaseEpisode(data, episodeNumber) {
  const target = parsePositiveEpisodeNumber(episodeNumber);
  if (!target || !Array.isArray(data?.data)) return null;

  return (
    data.data.find((episode) => {
      const primary = parsePositiveEpisodeNumber(episode?.episode);
      const secondary = parsePositiveEpisodeNumber(episode?.episode2);
      return primary === target || secondary === target;
    }) || null
  );
}

function coerceBooleanFlag(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "y"].includes(normalized)) return true;
    if (["false", "0", "no", "n"].includes(normalized)) return false;
  }
  return null;
}

function extractOrdinalNumber(value) {
  const text = String(value || "");
  if (!text) return null;

  const seasonMatch =
    text.match(/\bseason\s*(\d+)\b/i) ||
    text.match(/\b(\d+)(?:st|nd|rd|th)\s+season\b/i) ||
    text.match(/\bs(?:eason)?\s*(\d+)\b/i);
  if (seasonMatch?.[1]) {
    const parsed = Number.parseInt(seasonMatch[1], 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function collectMediaTitles(media) {
  const titles = new Set();
  const push = (value) => {
    const text = String(value || "").trim();
    if (text) titles.add(text);
  };

  push(media?.title?.romaji);
  push(media?.title?.english);
  push(media?.title?.native);

  for (const synonym of media?.synonyms || []) {
    push(synonym);
  }

  return [...titles];
}

async function getAnimePaheMediaHints(anilistId, titles = []) {
  const numericId = parseEpisodeNumber(anilistId);
  const cacheKey = numericId || `titles:${titles.join("|")}`;
  if (animePaheMediaHintCache.has(cacheKey)) {
    return animePaheMediaHintCache.get(cacheKey) || null;
  }

  let media = null;
  if (numericId) {
    try {
      media = await AnimeInfoAnilist(numericId);
    } catch {
      media = null;
    }
  }

  const candidateTitles = media
    ? collectMediaTitles(media)
    : (titles || []).filter(Boolean);
  const seasonNumber =
    candidateTitles
      .map((title) => extractOrdinalNumber(title))
      .find((value) => Number.isFinite(value) && value > 0) || null;
  const hints = {
    anilistId: parseEpisodeNumber(media?.id) || numericId || null,
    malId: parseEpisodeNumber(media?.idMal),
    season: String(media?.season || "").toLowerCase() || null,
    seasonYear: parseEpisodeNumber(media?.seasonYear),
    format: String(media?.format || "").toUpperCase() || null,
    episodes: parseEpisodeNumber(media?.episodes),
    seasonNumber,
    titles: candidateTitles,
  };

  animePaheMediaHintCache.set(cacheKey, hints);
  return hints;
}

function buildResolvedAnimePaheIds(
  match = null,
  scrapedIds = null,
  mediaHints = null,
  anilistId = null,
) {
  const animePaheId =
    parseEpisodeNumber(scrapedIds?.animepahe_id) ||
    parseEpisodeNumber(match?.animeId) ||
    null;
  const resolvedMalId =
    parseEpisodeNumber(scrapedIds?.mal_id) ||
    parseEpisodeNumber(mediaHints?.malId) ||
    null;
  const resolvedAnilistId =
    parseEpisodeNumber(scrapedIds?.anilist_id) ||
    parseEpisodeNumber(mediaHints?.anilistId) ||
    parseEpisodeNumber(anilistId) ||
    null;
  const resolvedAnnId = parseEpisodeNumber(scrapedIds?.ann_id) || null;
  const resolvedAnimePlanet =
    scrapedIds?.anime_planet || scrapedIds?.anime_planet_id || null;

  return {
    animepahe_id: animePaheId,
    mal_id: resolvedMalId,
    anilist_id: resolvedAnilistId,
    anime_planet_id: resolvedAnimePlanet,
    ann_id: resolvedAnnId,
    anilist:
      scrapedIds?.anilist ||
      (resolvedAnilistId ? String(resolvedAnilistId) : null),
    anime_planet: resolvedAnimePlanet,
    ann: scrapedIds?.ann || (resolvedAnnId ? String(resolvedAnnId) : null),
    kitsu: scrapedIds?.kitsu || null,
    myanimelist:
      scrapedIds?.myanimelist || (resolvedMalId ? String(resolvedMalId) : null),
  };
}

function shouldApplyAnimePaheOffset(
  episodes = [],
  offset = 0,
  mediaHints = null,
) {
  if (!Array.isArray(episodes) || episodes.length === 0 || offset <= 0) {
    return false;
  }

  const firstEpisodeNumber = parseEpisodeNumber(episodes[0]?.number);
  if (!firstEpisodeNumber) {
    return false;
  }

  const expectedEpisodes = parseEpisodeNumber(mediaHints?.episodes);
  const looksSeasonScoped =
    firstEpisodeNumber === 1 &&
    Number.isFinite(expectedEpisodes) &&
    expectedEpisodes > 0 &&
    episodes.length <= expectedEpisodes + 2;

  return !looksSeasonScoped;
}

function scoreAnimePaheCandidate(item, queries, hints = null) {
  const title = item?.title || "";
  let score = Math.max(...queries.map((query) => titleScore(query, title)), 0);

  if (!hints) return score;

  const candidateSeasonNumber = extractOrdinalNumber(title);
  const candidateYear = parseEpisodeNumber(item?.year);
  const candidateEpisodes = parseEpisodeNumber(item?.episodes);
  const candidateSeason = String(item?.season || "").toLowerCase() || null;
  const candidateFormat = String(item?.type || "").toUpperCase() || null;

  if (hints.seasonNumber && candidateSeasonNumber) {
    if (candidateSeasonNumber === hints.seasonNumber) {
      score += 360;
    } else {
      score -= Math.min(
        320,
        Math.abs(candidateSeasonNumber - hints.seasonNumber) * 220,
      );
    }
  }

  if (hints.seasonYear && candidateYear) {
    const diff = Math.abs(candidateYear - hints.seasonYear);
    if (diff === 0) score += 220;
    else if (diff === 1) score += 60;
    else score -= Math.min(220, diff * 60);
  }

  if (hints.season && candidateSeason) {
    score += candidateSeason === hints.season ? 110 : -70;
  }

  if (hints.episodes && candidateEpisodes) {
    const diff = Math.abs(candidateEpisodes - hints.episodes);
    if (diff === 0) score += 90;
    else if (diff <= 2) score += 35;
    else if (diff >= 8) score -= 55;
  }

  if (hints.format && candidateFormat) {
    score += hints.format === candidateFormat ? 35 : -45;
  }

  return score;
}

export function inferAnimePaheIsDub(entry) {
  if (typeof entry?.isDub === "boolean") {
    return entry.isDub;
  }

  const text = [
    entry?.download,
    entry?.quality,
    entry?.file,
    entry?.filename,
    entry?.title,
    entry?.audio,
    entry?.language,
  ]
    .filter(Boolean)
    .join(" ");

  if (!text) return entry?.isDub === true;

  return /eng(?:lish)?[\W_]*dub|dub[\W_]*eng(?:lish)?|(?:^|[\W_])eng(?:lish)?(?:[\W_]|$)/i.test(
    text,
  );
}

function normalizeAnimePahePayload(data) {
  if (!data) return data;

  const sources = Array.isArray(data.sources)
    ? data.sources.map((source) => ({
        ...source,
        isDub: inferAnimePaheIsDub(source),
      }))
    : [];

  const downloads = Array.isArray(data.downloads)
    ? data.downloads.map((download) => ({
        ...download,
        isDub: inferAnimePaheIsDub(download),
      }))
    : [];

  return {
    ...data,
    sources,
    downloads,
  };
}

function countChronologyEpisodes(node) {
  const episodes = parseEpisodeNumber(node?.episodes);
  if (!episodes || episodes <= 0) return 0;

  const format = String(node?.format || "").toUpperCase();
  if (NON_EPISODIC_FORMATS.has(format)) return 0;

  return episodes;
}

async function getAnimePaheSeasonMap(startAnilistId) {
  const numericId = parseEpisodeNumber(startAnilistId);
  if (!numericId) return [];

  const seasons = new Map();
  const queue = [numericId];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (seasons.has(currentId)) continue;

    let media;
    try {
      media = await AnimeInfoAnilist(currentId);
    } catch {
      continue;
    }
    if (!media) continue;

    const format = String(media.format || "").toUpperCase();
    if (!NON_EPISODIC_FORMATS.has(format)) {
      seasons.set(currentId, {
        id: currentId,
        episodes: parseEpisodeNumber(media.episodes) || 0,
        startDate:
          (media.startDate?.year || 9999) * 10000 +
          (media.startDate?.month || 1) * 100 +
          (media.startDate?.day || 1),
      });
    } else {
      seasons.set(currentId, { id: currentId, format: format, skip: true });
    }

    const edges = Array.isArray(media.relations?.edges)
      ? media.relations.edges
      : [];
    for (const edge of edges) {
      const type = String(edge?.relationType || "").toUpperCase();
      if (type === "PREQUEL" || type === "SEQUEL") {
        const relatedId = edge.node?.id;
        if (relatedId && !seasons.has(relatedId)) queue.push(relatedId);
      }
    }
  }

  const sorted = Array.from(seasons.values())
    .filter((s) => !s.skip)
    .sort((a, b) => a.startDate - b.startDate);

  let offset = 0;
  return sorted.map((season) => {
    const current = {
      id: season.id,
      offset: offset,
      episodes: season.episodes,
    };
    offset += season.episodes > 0 ? season.episodes : 12;
    return current;
  });
}

async function getAnimePaheEpisodeOffset(anilistId) {
  const numericId = parseEpisodeNumber(anilistId);
  if (!numericId) return 0;

  if (animePaheOffsetCache.has(numericId)) {
    return animePaheOffsetCache.get(numericId) || 0;
  }

  const seasonMap = await getAnimePaheSeasonMap(numericId);
  const match = seasonMap.find((s) => s.id === numericId);
  const offset = match ? match.offset : 0;

  for (const s of seasonMap) {
    animePaheOffsetCache.set(s.id, s.offset);
  }

  return offset;
}

export async function resolveAnimePaheEpisodeNumber(
  episodeNumber,
  anilistId = null,
  matchTitle = null,
) {
  const requestedEpisode = parseEpisodeNumber(episodeNumber);
  if (!requestedEpisode) return null;

  const hasSeasonInTitle = extractOrdinalNumber(matchTitle) !== null;
  const offset = hasSeasonInTitle
    ? 0
    : await getAnimePaheEpisodeOffset(anilistId);

  return offset > 0 ? requestedEpisode + offset : requestedEpisode;
}

function mapReleaseEpisode(item) {
  if (!item) return null;

  const number = parseEpisodeNumber(
    item.episode ?? item.ep ?? item.number ?? item.episodeNumber,
  );
  if (!number) return null;

  return {
    number,
    title: item.title || item.name || `Episode ${number}`,
    img: item.snapshot || item.thumbnail || item.image || item.poster || null,
    episodeSession: item.session || item.episodeSession || null,
    audio: item.audio || null,
    isFiller: coerceBooleanFlag(item.filler ?? item.isFiller),
  };
}

function createSyntheticReleaseEpisode(episodeNumber) {
  const number = parsePositiveEpisodeNumber(episodeNumber);
  if (!number) return null;

  return {
    number,
    title: `Episode ${number}`,
    img: null,
    episodeSession: null,
    audio: null,
    isFiller: null,
    synthetic: true,
  };
}

async function fetchReleasePage(animeSession, page, options = {}) {
  if (!animeSession) return null;
  const normalizedOptions =
    typeof options === "string" ? { episodeSession: options } : options || {};

  return fetchPaheReleasePage(animeSession, page, normalizedOptions);
}

export async function findAnimePaheMatch(titles, anilistId = null) {
  const queries = (titles || []).filter(Boolean);
  if (!queries.length) return null;
  const mediaHints = await getAnimePaheMediaHints(anilistId, queries);

  const seen = new Map();

  for (const query of queries) {
    const sanitized = String(query)
      .replace(/[^\w\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!sanitized) continue;

    const data = await searchPahe(sanitized);
    if (!data?.data?.length) continue;

    for (const item of data.data) {
      if (!seen.has(item.session)) {
        seen.set(item.session, item);
      }
    }
  }

  if (seen.size === 0) return null;

  let best = null;
  let bestScore = 0;

  for (const item of seen.values()) {
    const score = scoreAnimePaheCandidate(item, queries, mediaHints);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (!best || bestScore < 200) {
    console.warn(
      `[AnimePahe] No confident match found (bestScore=${bestScore}) for: ${queries.join(", ")}`,
    );
    return null;
  }

  return {
    session: best.session,
    title: best.title,
    episodes: best.episodes,
    animeId: best.id,
    anilistId: anilistId ? Number.parseInt(anilistId, 10) || null : null,
  };
}

export async function getAnimePaheEpisodeSession(animeSession, episodeNumber) {
  if (!animeSession) return null;

  const targetEpisode = parsePositiveEpisodeNumber(episodeNumber);
  if (!targetEpisode) return null;

  const tried = new Set();
  const pagesToTry = getDirectLookupPages(targetEpisode);

  const fetchPromises = pagesToTry.map((page) => {
    if (tried.has(page)) return null;
    tried.add(page);
    return fetchReleasePage(animeSession, page, { timeout: 6500 }).catch(() => null);
  });

  for (const promise of fetchPromises) {
    if (!promise) continue;
    const data = await promise;
    const match = findReleaseEpisode(data, targetEpisode);
    if (match) {
      return { episodeSession: match.session };
    }
  }

  return null;
}

export async function getAnimePaheSources(animeSession, episodeSession) {
  if (!animeSession || !episodeSession) return null;

  let data = await fetchPaheEpisodeData(animeSession, episodeSession);
  if (!data) return null;

  data = normalizeAnimePahePayload(data);

  const allSources = Array.isArray(data.sources) ? data.sources : [];
  const dubSources = allSources.filter((source) => source.isDub === true);
  const subSources = allSources.filter((source) => source.isDub !== true);
  const preferred = [...(subSources.length ? subSources : dubSources)].sort(
    (a, b) =>
      (Number.parseInt(b.resolution, 10) || 0) -
      (Number.parseInt(a.resolution, 10) || 0),
  );
  const best = preferred[0] || allSources[0] || null;

  const downloadEntry =
    data.downloads?.find(
      (download) =>
        download.isPlayable !== false &&
        download.download &&
        Number.parseInt(download.resolution, 10) >= 720,
    ) ||
    data.downloads?.find(
      (download) => download.isPlayable !== false && download.download,
    ) ||
    allSources.find((source) => source.isPlayable !== false && source.download);

  if (!best && !downloadEntry) return null;

  const anilistId = data.ids?.anilist_id || data.ids?.anilist || null;
  const bestUrl = best?.streamUrl || best?.url || best?.download || null;
  const downloadUrl =
    downloadEntry?.download || best?.download || bestUrl || null;

  return {
    src: bestUrl,
    embed: best?.embed || null,
    isM3U8: best?.isM3U8 ?? /\.m3u8($|\?)/i.test(String(bestUrl || "")),
    resolution: best?.resolution || "720",
    isDub: best?.isDub === true,
    downloadUrl,
    provider: data.provider || null,
    session: data.session || episodeSession,
    episode: data.episode || null,
    animeTitle: data.anime_title || null,
    allSources,
    downloads: data.downloads || [],
    anilistId: anilistId ? Number.parseInt(anilistId, 10) : null,
    ids: data.ids || null,
  };
}

export async function fetchAnimePaheEpisodeList(animeSession, options = {}) {
  if (!animeSession) return [];

  const includeEpisodeNumbers = normalizeEpisodeNumberList(
    options.includeEpisodeNumbers || options.episodeNumbers || [],
  );
  const targetEpisodeNumbers = normalizeEpisodeNumberList(
    options.targetEpisodes || options.targetEpisodeNumbers || [],
  );
  const expectedEpisodeNumbers = includeEpisodeNumbers.length
    ? includeEpisodeNumbers
    : buildEpisodeNumberRange(options.expectedEpisodes);
  const directLookupNumbers = targetEpisodeNumbers.length
    ? targetEpisodeNumbers
    : expectedEpisodeNumbers;

  const episodesByNumber = new Map();

  const processPageData = (data, allowedNumbers = null) => {
    if (!data) return;
    const list = Array.isArray(data.data) ? data.data : [];
    for (const item of list) {
      const mapped = mapReleaseEpisode(item);
      if (!mapped) continue;
      if (allowedNumbers && !allowedNumbers.has(mapped.number)) continue;
      episodesByNumber.set(mapped.number, mapped);
    }
  };

  if (directLookupNumbers.length > 0) {
    const allowedNumbers =
      expectedEpisodeNumbers.length || targetEpisodeNumbers.length
        ? new Set(
            expectedEpisodeNumbers.length
              ? expectedEpisodeNumbers
              : targetEpisodeNumbers,
          )
        : null;
    const pages = [
      ...new Set(
        directLookupNumbers
          .map((episodeNumber) => getReleasePageForEpisode(episodeNumber))
          .filter(Boolean),
      ),
    ];
    const maxHydratePages = parsePositiveEpisodeNumber(options.maxHydratePages);
    const pagesToFetch = maxHydratePages ? pages.slice(0, maxHydratePages) : pages;

    const pageData = await Promise.all(
      pagesToFetch.map((page) =>
        fetchReleasePage(animeSession, page, { timeout: 6500 }).catch(() => null),
      ),
    );
    for (const data of pageData) {
      processPageData(data, allowedNumbers);
    }

    for (const episodeNumber of expectedEpisodeNumbers) {
      if (!episodesByNumber.has(episodeNumber)) {
        const synthetic = createSyntheticReleaseEpisode(episodeNumber);
        if (synthetic) episodesByNumber.set(episodeNumber, synthetic);
      }
    }

    return [...episodesByNumber.values()].sort((a, b) => a.number - b.number);
  }

  const firstPageData = await fetchReleasePage(animeSession, 1, { timeout: 6500 });
  processPageData(firstPageData);

  const episodes = [...episodesByNumber.values()];
  if (!episodes.length) return [];

  const seen = new Set();
  return episodes
    .filter((episode) => {
      if (!episode?.number || seen.has(episode.number)) return false;
      seen.add(episode.number);
      return true;
    })
    .sort((a, b) => a.number - b.number);
}

/**
 * ENHANCED: Fetch episodes with seasonal structure detection
 * This is the main function that intelligently maps AnimePahe episodes to seasonal structure
 */
export async function fetchAnimePaheEpisodesByTitles(
  titles,
  anilistId = null,
  options = {},
) {
  const match = await findAnimePaheMatch(titles, anilistId);
  if (!match?.session) return null;

  const mediaHints = await getAnimePaheMediaHints(anilistId, titles);
  const scrapedIds = await getPaheExternalIds(match.session).catch(() => null);
  
  // Detect seasonal structure
  let seasonalStructure = null;
  try {
    seasonalStructure = await detectSeasonalStructure(
      anilistId,
      match.title,
      match.episodes,
    );
    if (seasonalStructure) {
      console.log(
        `[AnimePahe] Detected seasonal structure for ${match.title}:`,
        seasonalStructure,
      );
    }
  } catch (err) {
    console.warn(
      `[AnimePahe] Failed to detect seasonal structure:`,
      err.message,
    );
  }

  const ids = buildResolvedAnimePaheIds(
    match,
    scrapedIds,
    mediaHints,
    anilistId,
  );
  const fallbackMalId = parseEpisodeNumber(options?.malId);
  if (!ids.mal_id && fallbackMalId) {
    ids.mal_id = fallbackMalId;
    ids.myanimelist = String(fallbackMalId);
  }

  const hasSeasonInTitle = extractOrdinalNumber(match.title) !== null;
  const offset = hasSeasonInTitle
    ? 0
    : await getAnimePaheEpisodeOffset(anilistId);
  const expectedEpisodeCount =
    parsePositiveEpisodeNumber(options.expectedEpisodes) ||
    parsePositiveEpisodeNumber(match.episodes) ||
    parsePositiveEpisodeNumber(mediaHints?.episodes);
  const requestedIncludeEpisodes = normalizeEpisodeNumberList(
    options.includeEpisodeNumbers || options.episodeNumbers || [],
  );
  const requestedTargetEpisodes = normalizeEpisodeNumberList(
    options.targetEpisodes || options.targetEpisodeNumbers || [],
  );
  const matchEpisodeCount = parsePositiveEpisodeNumber(match.episodes);
  const hintEpisodeCount = parsePositiveEpisodeNumber(mediaHints?.episodes);
  const looksSeasonScoped =
    matchEpisodeCount &&
    hintEpisodeCount &&
    matchEpisodeCount <= hintEpisodeCount + 2;
  const shouldLookupWithOffset =
    offset > 0 && !hasSeasonInTitle && !looksSeasonScoped;
  const toAnimePaheEpisodeNumber = (episodeNumber) =>
    shouldLookupWithOffset ? episodeNumber + offset : episodeNumber;
  const includeEpisodeNumbers = requestedIncludeEpisodes.length
    ? requestedIncludeEpisodes.map(toAnimePaheEpisodeNumber)
    : buildEpisodeNumberRange(expectedEpisodeCount).map(toAnimePaheEpisodeNumber);
  const targetEpisodeNumbers = requestedTargetEpisodes.map(toAnimePaheEpisodeNumber);

  const episodes = await fetchAnimePaheEpisodeList(match.session, {
    expectedEpisodes: expectedEpisodeCount,
    includeEpisodeNumbers,
    targetEpisodes: targetEpisodeNumbers,
    maxHydratePages: parsePositiveEpisodeNumber(options.maxHydratePages),
  });
  if (!episodes.length) return null;

  const sortedEpisodes = [...episodes].sort((a, b) => a.number - b.number);
  const shouldApplyOffset = shouldApplyAnimePaheOffset(
    sortedEpisodes,
    offset,
    mediaHints,
  );
  const offsetEpisodes = shouldApplyOffset
    ? sortedEpisodes.filter((episode) => episode.number > offset)
    : sortedEpisodes;
  const effectiveOffset =
    shouldApplyOffset && offsetEpisodes.length > 0 ? offset : 0;
  const seasonEpisodes =
    offsetEpisodes.length > 0 ? offsetEpisodes : sortedEpisodes;
  const firstSeasonNumber = seasonEpisodes[0]?.number || 1;
  const shouldRenumber =
    seasonEpisodes.length > 0 && (effectiveOffset > 0 || firstSeasonNumber > 1);

  // ENHANCED: Apply seasonal structure mapping
  let normalizedEpisodes;
  if (seasonalStructure && seasonalStructure.isContinuous) {
    console.log(`[AnimePahe] Applying seasonal mapping for ${match.title}`);
    normalizedEpisodes = await Promise.all(
      seasonEpisodes.map(async (episode, index) => {
        const enhanced = await enhanceEpisodeWithSeasonalContext(
          episode,
          seasonalStructure,
        );
        return {
          ...enhanced,
          absoluteNumber: episode.number,
        };
      }),
    );
  } else if (shouldRenumber) {
    normalizedEpisodes = seasonEpisodes.map((episode, index) => ({
      ...episode,
      absoluteNumber: episode.number,
      number: index + 1,
    }));
  } else {
    normalizedEpisodes = seasonEpisodes.map((episode) => ({
      ...episode,
      absoluteNumber: episode.number,
    }));
  }

  return {
    match: {
      ...match,
      ids,
      seasonalStructure, // Include seasonal info in result
    },
    ids,
    seasonalStructure,
    seasonOffset:
      effectiveOffset > 0
        ? effectiveOffset
        : Math.max(firstSeasonNumber - 1, 0),
    episodes: normalizedEpisodes,
  };
}

/**
 * Resolve a specific episode source with seasonal awareness
 */
export async function resolveAnimePaheSource(
  titles,
  episodeNumber,
  anilistId = null,
) {
  const match = await findAnimePaheMatch(titles, anilistId);
  if (!match) return null;

  // Detect seasonal structure
  let seasonalStructure = null;
  try {
    seasonalStructure = await detectSeasonalStructure(
      anilistId,
      match.title,
      match.episodes,
    );
  } catch {
    // Non-critical
  }

  // If seasonal structure exists, convert season/episode to absolute number
  let animePaheEpisodeNumber = episodeNumber;
  if (seasonalStructure && seasonalStructure.isContinuous) {
    animePaheEpisodeNumber = mapSeasonToEpisode(
      episodeNumber.season || 1,
      episodeNumber.episode || episodeNumber,
      seasonalStructure,
    );
  } else {
    animePaheEpisodeNumber = await resolveAnimePaheEpisodeNumber(
      episodeNumber,
      anilistId,
      match.title,
    );
  }

  const episodeResult = await getAnimePaheEpisodeSession(
    match.session,
    animePaheEpisodeNumber,
  );
  if (!episodeResult?.episodeSession) return null;

  const sources = await getAnimePaheSources(
    match.session,
    episodeResult.episodeSession,
  );
  if (!sources) return null;

  return {
    ...sources,
    animeSession: match.session,
    episodeSession: episodeResult.episodeSession,
    animeTitle: match.title,
    seasonalStructure,
  };
}

// Export helper functions for external use
export {
  mapEpisodeToSeason,
  mapSeasonToEpisode,
  detectSeasonalStructure,
  enhanceEpisodeWithSeasonalContext,
  SEASONAL_ANIME_DATABASE,
};