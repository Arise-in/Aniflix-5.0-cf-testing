import { redis } from '@/lib/rediscache';
import { getRandomServer } from '@/utils/serverConfig';
import { GetRecentEpisodeExtrasByIdsAnilist } from '@/lib/Anilistfunctions';
import { findAniflixMatchByName } from '@/utils/aniflixFetcher';

function normalizeEpisodeNumber(item) {
  const raw = item?.currentEpisode || item?.episodes?.sub || item?.episodes?.dub || 0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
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
  const json = await fetchJsonWithTimeout(url, { next: { revalidate: 60 * 60 * 12 } }, 7000);
  const anilistId = Number(json?.data?.anime?.info?.anilistId) || null;

  if (anilistId && redis) {
    try {
      await redis.set(cacheKey, String(anilistId), 'EX', 60 * 60 * 24 * 7);
    } catch {}
  }

  return anilistId;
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
  const json = await fetchJsonWithTimeout(url, { next: { revalidate: 60 * 60 * 24 } }, 7000);
  const episodes = json?.episodes ? Object.values(json.episodes) : [];

  if (redis && episodes.length > 0) {
    try {
      await redis.set(cacheKey, JSON.stringify(episodes), 'EX', 60 * 60 * 24);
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
    if (img && !index.has(num)) {
      index.set(num, img);
    }
  }

  return index;
}

function getYoutubeThumbnailFromTrailer(trailer) {
  const id = trailer?.site?.toLowerCase() === 'youtube' ? trailer?.id : null;
  if (!id) return null;
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export async function enrichRecentEpisodes(
  recentEpisodes = [],
  { maxResolve = 24, maxExtras = 24, maxAnizip = 24 } = {}
) {
  if (!Array.isArray(recentEpisodes) || recentEpisodes.length === 0) return [];

  const candidates = recentEpisodes.slice(0, Math.max(1, maxResolve));
  const idBySlug = new Map();

  await Promise.all(
    candidates.map(async (episode) => {
      if (!episode?.id) return;
      const existing = Number(episode?.anilistId) || null;
      if (existing) {
        idBySlug.set(episode.id, existing);
        return;
      }
      const resolved = await resolveAnilistIdBySlug(episode.id);
      if (resolved) idBySlug.set(episode.id, resolved);
    })
  );

  const allAnilistIds = [
    ...new Set(
      recentEpisodes
        .map((episode) => Number(episode?.anilistId) || idBySlug.get(episode?.id) || null)
        .filter(Boolean)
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
      })
    );

    const hindiMatchesMap = new Map();
    await Promise.all(
      recentEpisodes.map(async (episode) => {
        const anilistId = Number(episode?.anilistId) || idBySlug.get(episode?.id) || null;
        const extra = anilistId ? extrasMap.get(anilistId) || episode?.anilistExtra || null : episode?.anilistExtra || null;
        
        const titles = [
          episode?.title?.english,
          episode?.title?.romaji,
          episode?.name,
          extra?.title?.english,
          extra?.title?.romaji,
          extra?.title?.native
        ].filter(Boolean);

        for (const t of titles) {
          const match = await findAniflixMatchByName(t);
          if (match) {
            hindiMatchesMap.set(episode.id, true);
            break;
          }
        }
      })
    );

    return recentEpisodes.map((episode) => {
      const anilistId = Number(episode?.anilistId) || idBySlug.get(episode?.id) || null;
      const extra = anilistId ? extrasMap.get(anilistId) || episode?.anilistExtra || null : episode?.anilistExtra || null;
      const trailer = episode?.trailer || extra?.trailer || null;
      const epNumber = normalizeEpisodeNumber(episode);
      const isHindi = hindiMatchesMap.has(episode.id);

      let anizipEpisodeImage = episode?.anizipEpisodeImage || null;
      if (!anizipEpisodeImage && anilistId && epNumber && anizipIndexMap.has(anilistId)) {
        anizipEpisodeImage = anizipIndexMap.get(anilistId)?.get(epNumber) || null;
      }

      return {
        ...episode,
        anilistId,
        anilistExtra: extra || null,
        characterAvatar: episode?.characterAvatar || extra?.characters?.nodes?.[0]?.image?.large || null,
        trailer,
        trailerThumbnail: episode?.trailerThumbnail || getYoutubeThumbnailFromTrailer(trailer),
        anizipEpisodeImage,
        coverImageColor: episode?.coverImageColor || extra?.coverImage?.color || null,
        title: episode?.title || extra?.title || { romaji: episode?.name || '', english: episode?.name || '' },
        isHindi,
      };
    });

}
