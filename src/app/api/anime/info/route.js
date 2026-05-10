import { NextResponse } from "next/server";

import { AdvancedSearch, AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent } from "@/lib/contentFilter";
import { redis } from "@/lib/rediscache";
import { resolveAnilistIdFromSlug } from "@/lib/anilistResolver";

export const runtime = "edge";

const INFO_RETRY_DELAYS_MS = [0, 180, 420];
const SHORT_CACHE_TTL = 60 * 60 * 2;
const LONG_CACHE_TTL = 60 * 60 * 24 * 45;

const JIKAN_TIMEOUT_MS = 6500;
const JIKAN_MAX_ATTEMPTS = 3;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUsableImageUrl(url) {
  if (!url) return false;
  const str = String(url);
  if (!/^https?:\/\//i.test(str)) return false;
  if (str.includes('kitsu-production-media')) return false;
  return true;
}

async function fetchJsonWithTimeoutRetry(url, { timeoutMs, attempts } = {}) {
  const maxAttempts = Math.max(1, Number(attempts) || 1);
  const timeout = Math.max(500, Number(timeoutMs) || 5000);
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        next: { revalidate: 60 * 60 * 6 },
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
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
      await wait(250 * attempt);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError || new Error('Failed to fetch');
}

function extractMalImages(jikanPayload) {
  const images = jikanPayload?.data?.images || null;
  const candidates = [
    images?.webp?.large_image_url,
    images?.webp?.image_url,
    images?.jpg?.large_image_url,
    images?.jpg?.image_url,
  ].filter(Boolean);
  return {
    cover: candidates.find(isUsableImageUrl) || null,
  };
}

function extractMalTrailer(jikanPayload) {
  const youtubeId = jikanPayload?.data?.trailer?.youtube_id || null;
  if (!youtubeId || !/^[a-zA-Z0-9_-]{6,}$/.test(String(youtubeId))) return null;
  return {
    id: String(youtubeId),
    site: 'YOUTUBE',
    thumbnail: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
  };
}

function mergeMalIntoAnilist(anilist, jikanPayload) {
  if (!anilist || typeof anilist !== 'object' || !jikanPayload?.data) return anilist;
  const next = { ...anilist };
  const malData = jikanPayload.data;

  const anilistCover = next?.coverImage?.extraLarge || next?.coverImage?.large || null;
  const malImages = extractMalImages(jikanPayload);

  if (malImages.cover && (!isUsableImageUrl(anilistCover) || !anilistCover)) {
    next.coverImage = {
      ...(next.coverImage || {}),
      extraLarge: malImages.cover,
      large: malImages.cover,
    };
  }

  if (!isUsableImageUrl(next?.bannerImage) && malImages.cover) {
    next.bannerImage = malImages.cover;
  }

  if (!next?.description && malData?.synopsis) {
    next.description = malData.synopsis;
  }

  if ((!Array.isArray(next?.genres) || next.genres.length === 0) && Array.isArray(malData?.genres)) {
    next.genres = malData.genres.map((g) => g?.name).filter(Boolean);
  }

  if ((!next?.studios?.nodes || next.studios.nodes.length === 0) && Array.isArray(malData?.studios)) {
    next.studios = { nodes: malData.studios.map((s) => ({ name: s?.name })).filter((s) => s?.name) };
  }

  if (!next?.trailer) {
    const trailer = extractMalTrailer(jikanPayload);
    if (trailer) next.trailer = trailer;
  }

  if (!next?.episodes && Number(malData?.episodes) > 0) {
    next.episodes = Number(malData.episodes);
  }

  if (!next?.averageScore && Number(malData?.score) > 0) {
    next.averageScore = Math.round(Number(malData.score) * 10);
  }

  if (!next?.popularity && Number(malData?.popularity) > 0) {
    next.popularity = Number(malData.popularity);
  }

  return next;
}

async function resolveAnilistIdFromTitle(title) {
  if (!title) return null;
  try {
    const res = await AdvancedSearch(title);
    return res?.media?.[0]?.id ? String(res.media[0].id) : null;
  } catch {
    return null;
  }
}

async function resolveInfoId(rawId) {
  if (!rawId) return null;
  if (!Number.isNaN(Number(rawId))) return String(rawId);

  const resolvedFromSlug = await resolveAnilistIdFromSlug(rawId);
  if (resolvedFromSlug) return String(resolvedFromSlug);

  return resolveAnilistIdFromTitle(String(rawId).replace(/[-_]+/g, " "));
}

async function readCachedInfo(cacheKey, hideAdultContent) {
  if (!redis) return null;

  try {
    const cached = await redis.get(cacheKey);
    if (!cached) return null;

    const parsed = typeof cached === "string" ? JSON.parse(cached) : cached;
    if (!parsed || (hideAdultContent && isAdultContent(parsed))) {
      await redis.del(cacheKey).catch(() => {});
      return null;
    }

    return parsed;
  } catch {
    await redis.del(cacheKey).catch(() => {});
    return null;
  }
}

async function fetchInfo(finalId, hideAdultContent) {
  const cacheKey = `info:${finalId}`;
  const cached = await readCachedInfo(cacheKey, hideAdultContent);
  if (cached) return cached;

  let data = null;
  for (const delayMs of INFO_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await wait(delayMs);
    }

    try {
      data = await AnimeInfoAnilist(finalId);
    } catch {
      data = null;
    }

    if (data) break;
  }

  if (!data || (hideAdultContent && isAdultContent(data))) {
    return null;
  }

  if (data?.idMal) {
    try {
      const jikanPayload = await fetchJsonWithTimeoutRetry(
        `https://api.jikan.moe/v4/anime/${Number(data.idMal)}/full`,
        { timeoutMs: JIKAN_TIMEOUT_MS, attempts: JIKAN_MAX_ATTEMPTS },
      );
      data = mergeMalIntoAnilist(data, jikanPayload);
    } catch (error) {
      console.warn('[anime info] MAL enrich failed:', error);
    }
  }

  if (redis) {
    const cacheTime = data?.nextAiringEpisode?.episode ? SHORT_CACHE_TTL : LONG_CACHE_TTL;
    await redis.set(cacheKey, JSON.stringify(data), "EX", cacheTime).catch(() => {});
  }

  return data;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawId = String(searchParams.get("id") || "").trim();

  if (!rawId) {
    return NextResponse.json(
      { ok: false, error: "Missing anime id" },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
        },
      },
    );
  }

  const hideAdultContent = request.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
  const resolvedId = await resolveInfoId(rawId);

  if (!resolvedId) {
    return NextResponse.json(
      { ok: false, data: null },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
        },
      },
    );
  }

  const data = await fetchInfo(resolvedId, hideAdultContent);
  if (!data) {
    return NextResponse.json(
      { ok: false, data: null, resolvedId },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
        },
      },
    );
  }

  return NextResponse.json(
    { ok: true, data, resolvedId },
    {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=7200",
      },
    },
  );
}
