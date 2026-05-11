import { fetchAnilistJson } from "@/lib/anilistFetch";
import { sanitizeAnilistMedia } from "@/lib/contentFilter";
import { getFallbackAnimeInfo, getFallbackSearchPage, mapAniflixEntryToAniListMedia } from "@/lib/anilistFallback";
import { getAniflixData } from "@/utils/aniflixFetcher";

const RECOMMENDATIONS_QUERY = `
query ($id: Int) {
  Media (id: $id) {
    recommendations {
      nodes {
        mediaRecommendation {
          id
          title {
            romaji
            english
            userPreferred
          }
          coverImage {
            extraLarge
            large
          }
          bannerImage
          episodes
          status
          isAdult
          genres
          format
          season
          seasonYear
          nextAiringEpisode {
            airingAt
            timeUntilAiring
            episode
          }
        }
      }
    }
  }
}
`;

const MULTI_ANILIST_QUERY = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 25) {
    media(id_in: $ids, type: ANIME) {
      id
      idMal
      title {
        romaji
        english
        userPreferred
      }
      coverImage {
        extraLarge
        large
      }
      bannerImage
      episodes
      status
      isAdult
      genres
      format
      season
      seasonYear
      averageScore
      popularity
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
    }
  }
}
`;

const SIMILARITY_QUERY = `
query ($genres: [String], $tags: [String], $studioIds: [Int]) {
  Page(page: 1, perPage: 30) {
    media(
      type: ANIME,
      sort: [POPULARITY_DESC, SCORE_DESC],
      genre_in: $genres,
      tag_in: $tags,
      studio_in: $studioIds,
      isAdult: false
    ) {
      id
      idMal
      title {
        romaji
        english
        userPreferred
      }
      coverImage {
        extraLarge
        large
      }
      bannerImage
      episodes
      status
      isAdult
      genres
      format
      season
      seasonYear
      averageScore
      popularity
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
    }
  }
}
`;

const TRENDING_FALLBACK_QUERY = `
query {
  Page(page: 1, perPage: 25) {
    media(type: ANIME, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
      id
      idMal
      title {
        romaji
        english
        userPreferred
      }
      coverImage {
        extraLarge
        large
      }
      bannerImage
      episodes
      status
      isAdult
      genres
      format
      season
      seasonYear
      averageScore
      popularity
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
    }
  }
}
`;

const MEDIA_INFO_QUERY = `
query ($id: Int) {
  Media(id: $id) {
    id
    idMal
    isAdult
    genres
    tags {
      name
      rank
    }
    title {
      romaji
      english
      userPreferred
    }
    studios(isMain: true) {
      nodes {
        id
        name
      }
    }
    relations {
      edges {
        relationType(version: 2)
        node {
          id
          type
        }
      }
    }
  }
}
`;

const MULTI_MAL_QUERY = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 25) {
    media(idMal_in: $ids, type: ANIME) {
      id
      idMal
      title {
        romaji
        english
        userPreferred
      }
      coverImage {
        extraLarge
        large
      }
      bannerImage
      episodes
      status
      isAdult
      genres
      format
      season
      seasonYear
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
    }
  }
}
`;

const ROUTE_TTL_SECONDS = 60 * 60 * 12;
const JIKAN_TIMEOUT_MS = 6500;
const JIKAN_MAX_ATTEMPTS = 3;

function takeUnique(items, limit = 18) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const id = item?.id;
    const key = id === undefined || id === null ? "" : String(id);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

function getMediaTitle(media) {
  return (
    media?.title?.userPreferred ||
    media?.title?.english ||
    media?.title?.romaji ||
    media?.title?.native ||
    ""
  ).trim();
}

function hasRenderableMedia(media) {
  if (!media?.id) return false;
  const title = getMediaTitle(media);
  if (!title) return false;

  const normalizedTitle = title.toLowerCase();
  if (normalizedTitle === "unknown" || normalizedTitle === "untitled") return false;

  return Boolean(media?.coverImage?.extraLarge || media?.coverImage?.large);
}

function sanitizeRecommendation(media) {
  const sanitized = sanitizeAnilistMedia(media);
  return hasRenderableMedia(sanitized) ? sanitized : null;
}

function takeUniqueExclude(items, excludeId, limit = 18) {
  const excluded = excludeId === undefined || excludeId === null ? null : String(excludeId);
  const filtered = (items || []).filter((item) => {
    if (!excluded) return true;
    const key = item?.id === undefined || item?.id === null ? '' : String(item.id);
    return key && key !== excluded;
  });
  return takeUnique(filtered, limit);
}

function pickTopTags(tags = [], limit = 6) {
  if (!Array.isArray(tags)) return [];
  return [...tags]
    .filter((t) => t?.name)
    .sort((a, b) => (Number(b?.rank) || 0) - (Number(a?.rank) || 0))
    .slice(0, limit)
    .map((t) => String(t.name));
}

async function fetchJsonWithTimeoutRetry(url, { timeoutMs, attempts, init } = {}) {
  const maxAttempts = Math.max(1, Number(attempts) || 1);
  const timeout = Math.max(500, Number(timeoutMs) || 5000);
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        ...(init || {}),
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(init?.headers || {}),
        },
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(`[fetch] HTTP ${res.status}${text ? ` - ${text.slice(0, 120)}` : ''}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } catch (error) {
      lastError = error;
      const status = Number(error?.status) || 0;
      const retryable =
        error?.name === 'AbortError' ||
        status === 408 ||
        status === 425 ||
        status === 429 ||
        (status >= 500 && status <= 599);
      if (!retryable || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 250 * attempt));
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError || new Error('Failed to fetch');
}

function responseJson(payload, { status = 200 } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': `public, s-maxage=${ROUTE_TTL_SECONDS}, stale-while-revalidate=${ROUTE_TTL_SECONDS * 7}`,
    },
  });
}

export const runtime = 'edge';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return responseJson({ error: 'Missing anime ID', data: [] }, { status: 400 });
  }

  const numericId = Number.parseInt(id, 10);
  const hasNumericId = Number.isFinite(numericId);

  try {
    let anilistInfo = null;
    let recommendations = [];

    if (hasNumericId) {
      try {
        const payload = await fetchAnilistJson({
          query: RECOMMENDATIONS_QUERY,
          variables: { id: numericId },
          cacheKey: `anilist:recommendations:${id}`,
          ttlSeconds: 60 * 60 * 24,
        });
        const nodes = payload?.data?.Media?.recommendations?.nodes || [];
        recommendations = nodes
          .map((node) => node?.mediaRecommendation)
          .filter(Boolean)
          .map((media) => sanitizeRecommendation(media))
          .filter(Boolean);
      } catch (error) {
        console.warn('[recommendations] AniList recommendations failed:', error);
      }

      try {
        const infoPayload = await fetchAnilistJson({
          query: MEDIA_INFO_QUERY,
          variables: { id: numericId },
          cacheKey: `anilist:recommendations:info:${id}`,
          ttlSeconds: 60 * 60 * 24,
        });
        anilistInfo = infoPayload?.data?.Media || null;
      } catch (error) {
        console.warn('[recommendations] AniList media info failed:', error);
      }
    }

    if (recommendations.length > 0) {
      return responseJson({ data: takeUniqueExclude(recommendations, numericId, 18) }, { status: 200 });
    }

    if (hasNumericId && anilistInfo) {
      try {
        const relationIds = takeUnique(
          (anilistInfo?.relations?.edges || [])
            .map((edge) => edge?.node)
            .filter((node) => node?.type === 'ANIME')
            .map((node) => Number(node?.id) || null)
            .filter(Boolean),
          14,
        );
        if (relationIds.length > 0) {
          const relationPayload = await fetchAnilistJson({
            query: MULTI_ANILIST_QUERY,
            variables: { ids: relationIds },
            cacheKey: `anilist:recommendations:relations:${numericId}`,
            ttlSeconds: 60 * 60 * 24,
          });
          const relationMedia = (relationPayload?.data?.Page?.media || [])
            .map((media) => sanitizeRecommendation(media))
            .filter(Boolean);
          if (relationMedia.length > 0) {
            return responseJson({ data: takeUniqueExclude(relationMedia, numericId, 18) }, { status: 200 });
          }
        }
      } catch (error) {
        console.warn('[recommendations] AniList relation fallback failed:', error);
      }
    }

    const idMal = Number(anilistInfo?.idMal) || null;
    if (idMal) {
      try {
        const malJson = await fetchJsonWithTimeoutRetry(`https://api.jikan.moe/v4/anime/${idMal}/recommendations`, {
          timeoutMs: JIKAN_TIMEOUT_MS,
          attempts: JIKAN_MAX_ATTEMPTS,
          init: { next: { revalidate: ROUTE_TTL_SECONDS } },
        });
        const malIds = takeUnique(
          (malJson?.data || [])
            .map((entry) => Number(entry?.entry?.mal_id) || null)
            .filter(Boolean),
          20,
        );

        if (malIds.length > 0) {
          try {
            const resolved = await fetchAnilistJson({
              query: MULTI_MAL_QUERY,
              variables: { ids: malIds },
              cacheKey: `anilist:recommendations:mal:${idMal}`,
              ttlSeconds: 60 * 60 * 24,
            });
            const resolvedMedia = (resolved?.data?.Page?.media || [])
              .map((media) => sanitizeRecommendation(media))
              .filter(Boolean);
            if (resolvedMedia.length > 0) {
              return responseJson({ data: takeUniqueExclude(resolvedMedia, numericId, 18) }, { status: 200 });
            }
          } catch (error) {
            console.warn('[recommendations] AniList MAL-id resolution failed:', error);
          }

          try {
            const aniflixData = await getAniflixData();
            const fallbackMatches = [];
            const desired = new Set(malIds.map((entry) => String(entry)));
            for (const item of aniflixData || []) {
              if (!item?.mal_id && !item?.myanimelist_id) continue;
              const malKey = String(item?.mal_id || item?.myanimelist_id || '');
              if (desired.has(malKey)) {
                const mapped = mapAniflixEntryToAniListMedia(item, { includeRawAniflixData: false });
                const sanitized = sanitizeRecommendation(mapped);
                if (sanitized) fallbackMatches.push(sanitized);
              }
            }
            if (fallbackMatches.length > 0) {
              return responseJson({ data: takeUniqueExclude(fallbackMatches, numericId, 18) }, { status: 200 });
            }
          } catch (error) {
            console.warn('[recommendations] Aniflix MAL fallback failed:', error);
          }
        }
      } catch (error) {
        console.warn('[recommendations] MAL recommendations failed:', error);
      }
    }

    if (hasNumericId && anilistInfo) {
      try {
        const genres = Array.isArray(anilistInfo?.genres) ? anilistInfo.genres.filter(Boolean) : [];
        const tags = pickTopTags(anilistInfo?.tags, 6);
        const studioIds = Array.isArray(anilistInfo?.studios?.nodes)
          ? anilistInfo.studios.nodes.map((node) => Number(node?.id) || null).filter(Boolean)
          : [];

        const similarity = await fetchAnilistJson({
          query: SIMILARITY_QUERY,
          variables: {
            genres: genres.length > 0 ? genres.slice(0, 3) : null,
            tags: tags.length > 0 ? tags.slice(0, 5) : null,
            studioIds: studioIds.length > 0 ? studioIds.slice(0, 3) : null,
          },
          cacheKey: `anilist:recommendations:similarity:${numericId}`,
          ttlSeconds: 60 * 60 * 24,
        });
        const similarMedia = (similarity?.data?.Page?.media || [])
          .map((media) => sanitizeRecommendation(media))
          .filter(Boolean);
        if (similarMedia.length > 0) {
          return responseJson({ data: takeUniqueExclude(similarMedia, numericId, 18) }, { status: 200 });
        }
      } catch (error) {
        console.warn('[recommendations] AniList similarity fallback failed:', error);
      }
    }

    try {
      const fallbackInfo = hasNumericId
        ? await getFallbackAnimeInfo(String(numericId))
        : await getFallbackAnimeInfo(String(id));
      const genres = Array.isArray(anilistInfo?.genres) && anilistInfo.genres.length > 0
        ? anilistInfo.genres
        : (fallbackInfo?.genres || []);

      if (genres.length > 0) {
        const genrevalue = genres.slice(0, 3).map((genre) => ({ type: 'genres', value: genre }));
        const search = await getFallbackSearchPage({
          searchvalue: '',
          genrevalue,
          perPage: 30,
          currentPage: 1,
          hideAdultContent: false,
        });
        const media = (search?.media || [])
          .filter((entry) => String(entry?.id) !== String(id))
          .map((entry) => sanitizeRecommendation(entry))
          .filter(Boolean);
        if (media.length > 0) {
          return responseJson({ data: takeUniqueExclude(media, id, 18) }, { status: 200 });
        }
      }
    } catch (error) {
      console.warn('[recommendations] genre fallback failed:', error);
    }

    try {
      const fallback = await fetchAnilistJson({
        query: TRENDING_FALLBACK_QUERY,
        variables: {},
        cacheKey: 'anilist:recommendations:trending:fallback',
        ttlSeconds: 60 * 60 * 6,
      });
      const media = (fallback?.data?.Page?.media || [])
        .map((entry) => sanitizeRecommendation(entry))
        .filter(Boolean);
      if (media.length > 0) {
        return responseJson({ data: takeUniqueExclude(media, hasNumericId ? numericId : id, 18) }, { status: 200 });
      }
    } catch (error) {
      console.warn('[recommendations] trending fallback failed:', error);
    }

    return responseJson({ data: [] }, { status: 200 });
  } catch (error) {
    console.error('Error fetching recommendations:', error);
    return responseJson({ error: 'Failed to fetch recommendations', data: [] }, { status: 500 });
  }
}
