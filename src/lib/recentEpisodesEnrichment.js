import { redis } from "@/lib/rediscache";
import { isZoroEnabled } from "@/utils/serverConfig";
import { getRandomServer } from "@/utils/serverRuntimeConfig";
import { GetRecentEpisodeExtrasByIdsAnilist } from "@/lib/Anilistfunctions";
import { fetchAnilistJson } from "@/lib/anilistFetch";
import { getPaheExternalIds } from "@/lib/pahe";

const TITLE_SEARCH_QUERY = `
query ($search: String) {
  Page(page: 1, perPage: 1) {
    media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
      id
      title {
        romaji
        english
        userPreferred
      }
    }
  }
}
`;

const ONE_DAY = 60 * 60 * 24;
const NON_EPISODIC_FORMATS = new Set(["MOVIE", "SPECIAL", "MUSIC"]);

function normalizeEpisodeNumber(item) {
  const raw =
    item?.currentEpisode || item?.episodes?.sub || item?.episodes?.dub || 0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function normalizeTitleForLookup(value) {
  if (!value) return "";
  let text = String(value).toLowerCase();
  text = text.replace(/\[[^\]]*]/g, " ").replace(/\([^\)]*\)/g, " ");
  text = text.replace(/\b(\d+)(st|nd|rd|th)\s+season\b/g, " ");
  text = text.replace(/\bseason\s*\d+\b/g, " ");
  text = text.replace(/\bpart\s*\d+\b/g, " ");
  text = text.replace(/\bcour\s*\d+\b/g, " ");
  text = text.replace(/\bfinal\s+season\b/g, " ");
  text = text.replace(/[^\p{L}\p{N}\s]+/gu, " ");
  text = text.replace(/\s{2,}/g, " ").trim();
  return text;
}

function getTitleCandidate(item) {
  if (!item) return null;
  const rawTitle =
    item?.title?.english ||
    item?.title?.romaji ||
    item?.title?.userPreferred ||
    (typeof item?.title === "string" ? item.title : null) ||
    item?.anime_title ||
    item?.animeTitle ||
    item?.name ||
    null;
  return rawTitle ? String(rawTitle).trim() : null;
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAnilistIdBySlug(slug) {
  if (!slug) return null;
  if (!isZoroEnabled()) return null;

  const cacheKey = `recent:slug2aid:${slug}`;

  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      const cachedId = Number(cached);
      if (cachedId > 0) return cachedId;
    }
  } catch {}

  const baseUrl = getRandomServer()?.url;
  if (!baseUrl) return null;

  const url = `${baseUrl}/api/v2/hianime/anime/${slug}`;
  const json = await fetchJsonWithTimeout(
    url,
    { next: { revalidate: 60 * 60 * 12 } },
    7000,
  );
  const anilistId = Number(json?.data?.anime?.info?.anilistId) || null;

  if (anilistId && redis) {
    try {
      await redis.set(cacheKey, String(anilistId), "EX", 60 * 60 * 24 * 7);
    } catch {}
  }

  return anilistId;
}

async function resolveAnilistIdByTitle(title) {
  const raw = title ? String(title).trim() : "";
  const normalized = normalizeTitleForLookup(raw);
  if (!normalized) return null;

  const cacheKey = `recent:title2aid:${normalized}`;
  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      const cachedId = Number(cached);
      if (cachedId > 0) return cachedId;
    }
  } catch {}

  const candidates = [];
  if (raw) candidates.push(raw);
  if (normalized && normalized !== raw.toLowerCase())
    candidates.push(normalized);
  if (raw.includes(":")) {
    const beforeColon = raw.split(":")[0]?.trim();
    if (beforeColon && !candidates.includes(beforeColon))
      candidates.push(beforeColon);
  }
  if (raw.includes(" - ")) {
    const beforeDash = raw.split(" - ")[0]?.trim();
    if (beforeDash && !candidates.includes(beforeDash))
      candidates.push(beforeDash);
  }

  const fetchPromises = candidates.map(async (candidate) => {
    const searchKey =
      normalizeTitleForLookup(candidate) || candidate.toLowerCase();
    try {
      const json = await fetchAnilistJson({
        query: TITLE_SEARCH_QUERY,
        variables: { search: candidate },
        cacheKey: `anilist:search:${searchKey}`,
        ttlSeconds: ONE_DAY,
        revalidateSeconds: ONE_DAY,
      });
      const id = Number(json?.data?.Page?.media?.[0]?.id) || null;
      return id;
    } catch {
      return null;
    }
  });

  for (const promise of fetchPromises) {
    const id = await promise;
    if (id) {
      if (redis) {
        try {
          await redis.set(cacheKey, String(id), "EX", ONE_DAY * 7);
        } catch {}
      }
      return id;
    }
  }

  return null;
}

async function resolveAnilistIdByAnimePaheSession(session) {
  const rawSession = String(session || "").trim();
  if (!rawSession) return null;

  const cacheKey = `recent:pahe-session2aid:${rawSession}`;
  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      const cachedId = Number(cached);
      if (cachedId > 0) return cachedId;
    }
  } catch {}

  try {
    const ids = await getPaheExternalIds(rawSession);
    const anilistId = Number(ids?.anilist_id || ids?.anilist) || null;
    if (anilistId && redis) {
      try {
        await redis.set(cacheKey, String(anilistId), "EX", ONE_DAY * 7);
      } catch {}
    }
    return anilistId;
  } catch {
    return null;
  }
}

async function getAnizipEpisodes(anilistId) {
  if (!anilistId) return [];
  const cacheKey = `anizip:${anilistId}`;

  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    }
  } catch {}

  const url = `https://api.ani.zip/mappings?anilist_id=${anilistId}`;
  const json = await fetchJsonWithTimeout(
    url,
    { next: { revalidate: 60 * 60 * 24 } },
    7000,
  );
  const episodes = json?.episodes ? Object.values(json.episodes) : [];

  if (redis && episodes.length > 0) {
    try {
      await redis.set(cacheKey, JSON.stringify(episodes), "EX", 60 * 60 * 24);
    } catch {}
  }

  return episodes;
}

function buildAnizipImageIndex(episodes = []) {
  const index = new Map();

  for (const ep of episodes) {
    const num = Number(ep?.number ?? ep?.episode);
    if (!Number.isFinite(num) || num <= 0) continue;
    const img = ep?.img || ep?.image || null;
    const title = ep?.title?.en || ep?.title?.ro || ep?.title?.ja || null;
    const runtime = ep?.runtime || null;

    if (!index.has(num)) {
      index.set(num, { img, title, runtime });
    }
  }

  return index;
}

function countChronologyEpisodes(node) {
  const episodes = Number(node?.episodes);
  if (!Number.isFinite(episodes) || episodes <= 0) return 0;

  const format = String(node?.format || "").toUpperCase();
  if (NON_EPISODIC_FORMATS.has(format)) return 0;

  return episodes;
}

function getPrequelOffset(media, visited = new Set()) {
  const mediaId = Number(media?.id);
  if (mediaId && visited.has(mediaId)) return 0;

  const nextVisited = new Set(visited);
  if (mediaId) nextVisited.add(mediaId);

  const edges = Array.isArray(media?.relations?.edges)
    ? media.relations.edges
    : [];
  let bestOffset = 0;

  for (const edge of edges) {
    if (String(edge?.relationType || "").toUpperCase() !== "PREQUEL") continue;

    const node = edge?.node;
    if (!node) continue;

    const branchOffset =
      countChronologyEpisodes(node) + getPrequelOffset(node, nextVisited);
    if (branchOffset > bestOffset) {
      bestOffset = branchOffset;
    }
  }

  return bestOffset;
}

function resolveRecentEpisodeNumber(episode, extra) {
  const absoluteEpisode = normalizeEpisodeNumber(episode);
  if (!absoluteEpisode) {
    return { currentEpisode: null, absoluteEpisode: null, offset: 0 };
  }

  if (episode?.source !== "animepahe") {
    return { currentEpisode: absoluteEpisode, absoluteEpisode, offset: 0 };
  }

  const offset = getPrequelOffset(extra);
  if (offset <= 0 || absoluteEpisode <= offset) {
    return { currentEpisode: absoluteEpisode, absoluteEpisode, offset: 0 };
  }

  const relativeEpisode = absoluteEpisode - offset;
  const totalEpisodes = Number(extra?.episodes);
  if (
    Number.isFinite(totalEpisodes) &&
    totalEpisodes > 0 &&
    relativeEpisode > totalEpisodes + 3
  ) {
    return { currentEpisode: absoluteEpisode, absoluteEpisode, offset: 0 };
  }

  return { currentEpisode: relativeEpisode, absoluteEpisode, offset };
}

function getYoutubeThumbnailFromTrailer(trailer) {
  const id = trailer?.site?.toLowerCase() === "youtube" ? trailer?.id : null;
  if (!id) return null;
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export async function enrichRecentEpisodes(
  recentEpisodes = [],
  { maxResolve = 24, maxExtras = 24, maxAnizip = 24 } = {},
) {
  if (!Array.isArray(recentEpisodes) || recentEpisodes.length === 0) return [];

  const candidates = recentEpisodes.slice(0, Math.max(1, maxResolve));
  const idBySlug = new Map();
  const idByTitle = new Map();
  const idByPaheSession = new Map();

  await Promise.all(
    candidates.map(async (episode) => {
      if (!episode) return;
      const existing = Number(episode?.anilistId) || null;
      const titleCandidate = getTitleCandidate(episode);
      const titleKey = normalizeTitleForLookup(titleCandidate);
      if (!episode?.id && !titleKey) return;

      if (existing) {
        idBySlug.set(episode.id, existing);
        if (titleKey) idByTitle.set(titleKey, existing);
        return;
      }

      let resolved = null;
      const rawSlug = String(episode.id || "");
      const shouldTrySlug = rawSlug && /[a-z]/i.test(rawSlug);
      if (shouldTrySlug) {
        resolved = await resolveAnilistIdBySlug(rawSlug);
      }

      const paheSession = String(episode?.animePaheSession || "").trim();
      if (!resolved && paheSession) {
        if (idByPaheSession.has(paheSession)) {
          resolved = idByPaheSession.get(paheSession);
        } else {
          resolved = await resolveAnilistIdByAnimePaheSession(paheSession);
          if (resolved) {
            idByPaheSession.set(paheSession, resolved);
          }
        }
      }

      if (!resolved && titleCandidate) {
        if (titleKey && idByTitle.has(titleKey)) {
          resolved = idByTitle.get(titleKey);
        } else {
          resolved = await resolveAnilistIdByTitle(titleCandidate);
          if (titleKey && resolved) idByTitle.set(titleKey, resolved);
        }
      }

      if (resolved) {
        if (episode?.id) idBySlug.set(episode.id, resolved);
        if (paheSession) idByPaheSession.set(paheSession, resolved);
        if (titleKey) idByTitle.set(titleKey, resolved);
      }
    }),
  );

  const allAnilistIds = [
    ...new Set(
      recentEpisodes
        .map((episode) => {
          const titleKey = normalizeTitleForLookup(getTitleCandidate(episode));
          return (
            Number(episode?.anilistId) ||
            (episode?.animePaheSession
              ? idByPaheSession.get(String(episode.animePaheSession).trim())
              : null) ||
            idBySlug.get(episode?.id) ||
            (titleKey ? idByTitle.get(titleKey) : null) ||
            null
          );
        })
        .filter(Boolean),
    ),
  ];

  const extrasIds = allAnilistIds.slice(0, Math.max(1, maxExtras));
  const extras = await GetRecentEpisodeExtrasByIdsAnilist(extrasIds);
  const extrasMap = new Map((extras || []).map((entry) => [entry.id, entry]));

  const anizipIds = allAnilistIds.slice(0, Math.max(1, maxAnizip));
  const anizipIndexMap = new Map();

  await Promise.all(
    anizipIds.map(async (anilistId) => {
      const episodes = await getAnizipEpisodes(anilistId);
      if (episodes.length) {
        anizipIndexMap.set(anilistId, buildAnizipImageIndex(episodes));
      }
    }),
  );

  return recentEpisodes.map((episode) => {
    const titleKey = normalizeTitleForLookup(getTitleCandidate(episode));
    const anilistId =
      Number(episode?.anilistId) ||
      (episode?.animePaheSession
        ? idByPaheSession.get(String(episode.animePaheSession).trim())
        : null) ||
      idBySlug.get(episode?.id) ||
      (titleKey ? idByTitle.get(titleKey) : null) ||
      null;
    const extra = anilistId
      ? extrasMap.get(anilistId) || episode?.anilistExtra || null
      : episode?.anilistExtra || null;
    const trailer = episode?.trailer || extra?.trailer || null;
    const { currentEpisode, absoluteEpisode, offset } =
      resolveRecentEpisodeNumber(episode, extra);
    const epNumber = currentEpisode || normalizeEpisodeNumber(episode);

    let anizipEpisodeImage = episode?.anizipEpisodeImage || null;
    let anizipEpisodeTitle = null;
    let anizipEpisodeDuration = null;

    if (anilistId && epNumber && anizipIndexMap.has(anilistId)) {
      const anizipData = anizipIndexMap.get(anilistId)?.get(epNumber) || null;
      if (anizipData) {
        if (!anizipEpisodeImage) anizipEpisodeImage = anizipData.img || null;
        anizipEpisodeTitle = anizipData.title || null;
        anizipEpisodeDuration = anizipData.runtime || null;
      }
    }

    return {
      ...episode,
      anilistId,
      currentEpisode: currentEpisode || episode?.currentEpisode || null,
      episodes: episode?.episodes
        ? {
            ...episode.episodes,
            sub: currentEpisode || episode?.episodes?.sub || 0,
          }
        : episode?.episodes,
      animePaheAbsoluteEpisode:
        episode?.animePaheAbsoluteEpisode ||
        (episode?.source === "animepahe" ? absoluteEpisode : null),
      animePaheEpisodeOffset: episode?.animePaheEpisodeOffset || offset || 0,
      anilistExtra: extra || null,
      characterAvatar:
        episode?.characterAvatar ||
        extra?.characters?.nodes?.[0]?.image?.large ||
        null,
      trailer,
      trailerThumbnail:
        episode?.trailerThumbnail || getYoutubeThumbnailFromTrailer(trailer),
      anizipEpisodeImage,
      anizipEpisodeTitle,
      anizipEpisodeDuration,
      coverImageColor:
        episode?.coverImageColor || extra?.coverImage?.color || null,
      title: episode?.title ||
        extra?.title || {
          romaji: episode?.name || "",
          english: episode?.name || "",
        },
    };
  });
}
