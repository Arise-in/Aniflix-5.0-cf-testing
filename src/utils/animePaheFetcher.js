import {
  fetchPaheReleasePage,
  fetchPaheEpisodeData,
  searchPahe,
} from "@/lib/pahe";
import { AnimeInfoAnilist } from "@/lib/Anilistfunctions";

const MAX_ANIMEPAHE_PAGES = Number.parseInt(process.env.ANIMEPAHE_MAX_PAGES || "30", 10);
const NON_EPISODIC_FORMATS = new Set(["MOVIE", "SPECIAL", "MUSIC"]);
const animePaheOffsetCache = new Map();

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
  const dp = Array.from({ length: rows + 1 }, (_, row) => [row, ...Array(cols).fill(0)]);

  for (let col = 0; col <= cols; col += 1) {
    dp[0][col] = col;
  }

  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= cols; col += 1) {
      dp[row][col] =
        left[row - 1] === right[col - 1]
          ? dp[row - 1][col - 1]
          : 1 + Math.min(dp[row - 1][col], dp[row][col - 1], dp[row - 1][col - 1]);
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

  return /eng(?:lish)?[\W_]*dub|dub[\W_]*eng(?:lish)?|(?:^|[\W_])eng(?:lish)?(?:[\W_]|$)/i.test(text);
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

async function getAnimePaheEpisodeOffset(anilistId, visited = new Set()) {
  const numericId = parseEpisodeNumber(anilistId);
  if (!numericId || visited.has(numericId)) return 0;

  if (animePaheOffsetCache.has(numericId)) {
    return animePaheOffsetCache.get(numericId) || 0;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(numericId);

  let media = null;
  try {
    media = await AnimeInfoAnilist(numericId);
  } catch {
    media = null;
  }

  const edges = Array.isArray(media?.relations?.edges) ? media.relations.edges : [];
  let bestOffset = 0;

  for (const edge of edges) {
    if (String(edge?.relationType || "").toUpperCase() !== "PREQUEL") continue;
    const node = edge?.node;
    if (!node) continue;

    const branchOffset =
      countChronologyEpisodes(node) +
      (node?.id ? await getAnimePaheEpisodeOffset(node.id, nextVisited) : 0);

    if (branchOffset > bestOffset) {
      bestOffset = branchOffset;
    }
  }

  animePaheOffsetCache.set(numericId, bestOffset);
  return bestOffset;
}

export async function resolveAnimePaheEpisodeNumber(episodeNumber, anilistId = null) {
  const requestedEpisode = parseEpisodeNumber(episodeNumber);
  if (!requestedEpisode) return null;

  const offset = await getAnimePaheEpisodeOffset(anilistId);
  return offset > 0 ? requestedEpisode + offset : requestedEpisode;
}

function mapReleaseEpisode(item) {
  if (!item) return null;

  const number = parseEpisodeNumber(item.episode ?? item.ep ?? item.number ?? item.episodeNumber);
  if (!number) return null;

  return {
    number,
    title: item.title || item.name || `Episode ${number}`,
    img: item.snapshot || item.thumbnail || item.image || item.poster || null,
    episodeSession: item.session || item.episodeSession || null,
    audio: item.audio || null,
  };
}

async function fetchReleasePage(animeSession, page, episodeSession = null) {
  if (!animeSession) return null;
  return fetchPaheReleasePage(animeSession, page, { episodeSession });
}

export async function findAnimePaheMatch(titles, anilistId = null) {
  const queries = (titles || []).filter(Boolean);
  if (!queries.length) return null;

  const seen = new Map();

  for (const query of queries) {
    const sanitized = String(query).replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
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
    const score = Math.max(...queries.map((title) => titleScore(title, item.title)));
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (!best || bestScore < 200) {
    console.warn(`[AnimePahe] No confident match found (bestScore=${bestScore}) for: ${queries.join(", ")}`);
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

  const targetEpisode = parseEpisodeNumber(episodeNumber);
  if (!targetEpisode) return null;

  const episodesPerPage = 30;
  const likelyPage = Math.max(1, Math.ceil(targetEpisode / episodesPerPage));
  const pagesToTry = likelyPage === 1 ? [1] : [likelyPage, 1];
  const tried = new Set();

  for (const page of pagesToTry) {
    if (tried.has(page)) continue;
    tried.add(page);

    const data = await fetchReleasePage(animeSession, page);
    if (!data?.data?.length) continue;

    const match = data.data.find(
      (episode) => episode.episode === targetEpisode || Number.parseInt(episode.episode, 10) === targetEpisode,
    );
    if (match) {
      return { episodeSession: match.session };
    }
  }

  let page = 1;
  while (page <= MAX_ANIMEPAHE_PAGES) {
    if (tried.has(page)) {
      page += 1;
      continue;
    }
    tried.add(page);

    const data = await fetchReleasePage(animeSession, page);
    if (!data?.data?.length) break;

    const match = data.data.find(
      (episode) => episode.episode === targetEpisode || Number.parseInt(episode.episode, 10) === targetEpisode,
    );
    if (match) {
      return { episodeSession: match.session };
    }

    const lastPage = parseEpisodeNumber(data?.paginationInfo?.lastPage) || 1;
    if (page >= lastPage) break;
    page += 1;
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
    (a, b) => (Number.parseInt(b.resolution, 10) || 0) - (Number.parseInt(a.resolution, 10) || 0),
  );
  const best = preferred[0] || allSources[0] || null;

  const downloadEntry =
    data.downloads?.find((download) => download.download && Number.parseInt(download.resolution, 10) >= 720) ||
    data.downloads?.find((download) => download.download) ||
    allSources.find((source) => source.download);

  if (!best && !downloadEntry) return null;

  const anilistId = data.ids?.anilist_id || data.ids?.anilist || null;

  return {
    src: best?.url || null,
    embed: best?.embed || null,
    isM3U8: best?.isM3U8 ?? Boolean(best?.url),
    resolution: best?.resolution || "720",
    isDub: best?.isDub === true,
    downloadUrl: downloadEntry?.download || best?.download || null,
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

export async function fetchAnimePaheEpisodeList(animeSession) {
  if (!animeSession) return [];

  const episodes = [];
  let page = 1;
  let lastPage = 1;

  while (page <= lastPage && page <= MAX_ANIMEPAHE_PAGES) {
    const data = await fetchReleasePage(animeSession, page);
    if (!data) break;

    const list = Array.isArray(data.data) ? data.data : [];
    if (!list.length) break;

    for (const item of list) {
      const mapped = mapReleaseEpisode(item);
      if (mapped) episodes.push(mapped);
    }

    const detectedLast = parseEpisodeNumber(data?.paginationInfo?.lastPage) || null;
    if (detectedLast) {
      lastPage = detectedLast;
    }

    page += 1;
  }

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

export async function fetchAnimePaheEpisodesByTitles(titles, anilistId = null) {
  const match = await findAnimePaheMatch(titles, anilistId);
  if (!match?.session) return null;

  const episodes = await fetchAnimePaheEpisodeList(match.session);
  if (!episodes.length) return null;

  const offset = await getAnimePaheEpisodeOffset(anilistId);
  const normalizedEpisodes =
    offset > 0
      ? episodes.map((episode) => {
          const relativeNumber = episode.number - offset;
          return {
            ...episode,
            absoluteNumber: episode.number,
            number: relativeNumber > 0 ? relativeNumber : episode.number,
          };
        })
      : episodes;

  return { match, episodes: normalizedEpisodes };
}

export async function resolveAnimePaheSource(titles, episodeNumber, anilistId = null) {
  const match = await findAnimePaheMatch(titles, anilistId);
  if (!match) return null;

  const animePaheEpisodeNumber = await resolveAnimePaheEpisodeNumber(episodeNumber, anilistId);
  const episodeResult = await getAnimePaheEpisodeSession(match.session, animePaheEpisodeNumber);
  if (!episodeResult?.episodeSession) return null;

  const sources = await getAnimePaheSources(match.session, episodeResult.episodeSession);
  if (!sources) return null;

  return {
    ...sources,
    animeSession: match.session,
    episodeSession: episodeResult.episodeSession,
    animeTitle: match.title,
  };
}
