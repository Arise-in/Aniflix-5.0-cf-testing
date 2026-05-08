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

const MEDIA_INFO_QUERY = `
query ($id: Int) {
  Media(id: $id) {
    id
    idMal
    isAdult
    genres
    title {
      romaji
      english
      userPreferred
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
          .map((media) => sanitizeAnilistMedia(media))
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
      return responseJson({ data: takeUnique(recommendations, 18) }, { status: 200 });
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
              .map((media) => sanitizeAnilistMedia(media))
              .filter(Boolean);
            if (resolvedMedia.length > 0) {
              return responseJson({ data: takeUnique(resolvedMedia, 18) }, { status: 200 });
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
                if (mapped) fallbackMatches.push(mapped);
              }
            }
            if (fallbackMatches.length > 0) {
              return responseJson({ data: takeUnique(fallbackMatches, 18) }, { status: 200 });
            }
          } catch (error) {
            console.warn('[recommendations] Aniflix MAL fallback failed:', error);
          }
        }
      } catch (error) {
        console.warn('[recommendations] MAL recommendations failed:', error);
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
          .filter((entry) => String(entry?.id) !== String(id));
        if (media.length > 0) {
          return responseJson({ data: takeUnique(media, 18) }, { status: 200 });
        }
      }
    } catch (error) {
      console.warn('[recommendations] genre fallback failed:', error);
    }

    try {
      const aniflixData = await getAniflixData();
      const mapped = (aniflixData || [])
        .map((item) => mapAniflixEntryToAniListMedia(item, { includeRawAniflixData: false }))
        .filter(Boolean)
        .filter((entry) => String(entry?.id) !== String(id));
      if (mapped.length > 0) {
        return responseJson({ data: takeUnique(mapped, 18) }, { status: 200 });
      }
    } catch (error) {
      console.warn('[recommendations] final Aniflix fallback failed:', error);
    }

    return responseJson({ data: [] }, { status: 200 });
  } catch (error) {
    console.error('Error fetching recommendations:', error);
    return responseJson({ error: 'Failed to fetch recommendations', data: [] }, { status: 500 });
  }
}
