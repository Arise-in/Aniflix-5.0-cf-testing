"use client";

import { cacheAnimeInfo } from "@/lib/cacheManager";

const STORAGE_PREFIX = "anime-route-preview:v1:";
const PREVIEW_TTL_MS = 30 * 60 * 1000;
const memoryCache = new Map();

function normalizeText(value) {
  if (!value && value !== 0) return "";
  return String(value).trim();
}

function normalizeList(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (!value) return [];
  return String(value)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function resolvePreviewId(anime, explicitId = null) {
  if (explicitId !== null && explicitId !== undefined && explicitId !== "") {
    return String(explicitId);
  }

  if (!anime || typeof anime !== "object") return null;
  if (anime.id !== null && anime.id !== undefined && anime.id !== "") return String(anime.id);
  if (anime.anilistId !== null && anime.anilistId !== undefined && anime.anilistId !== "") {
    return String(anime.anilistId);
  }
  if (anime.anilist_id !== null && anime.anilist_id !== undefined && anime.anilist_id !== "") {
    return String(anime.anilist_id);
  }
  if (anime.aid !== null && anime.aid !== undefined && anime.aid !== "") return `a${anime.aid}`;
  return null;
}

function isUsableImageUrl(url) {
  if (!url) return false;
  const str = String(url);
  if (!/^https?:\/\//i.test(str)) return false;
  if (str.includes('kitsu-production-media')) return false;
  return true;
}

function pickFirstUsableImage(...candidates) {
  for (const entry of candidates) {
    if (!entry) continue;
    if (isUsableImageUrl(entry)) return entry;
  }
  return candidates.find(Boolean) || null;
}

function toCoverImage(anime) {
  const cover = anime?.coverImage;
  if (typeof cover === "string") {
    return {
      extraLarge: cover,
      large: cover,
      medium: cover,
      color: anime?.color || null,
    };
  }

  const poster = pickFirstUsableImage(anime?.poster, anime?.image, anime?.bannerImage, anime?.banner);
  return {
    extraLarge: pickFirstUsableImage(cover?.extraLarge, cover?.large, cover?.medium, poster),
    large: pickFirstUsableImage(cover?.large, cover?.extraLarge, cover?.medium, poster),
    medium: pickFirstUsableImage(cover?.medium, cover?.large, cover?.extraLarge, poster),
    color: cover?.color || anime?.color || null,
  };
}

function toTitleObject(anime) {
  if (anime?.title && typeof anime.title === "object") {
    return {
      english: normalizeText(
        anime.title.english ||
          anime.title.userPreferred ||
          anime.title.romaji ||
          anime.title.native,
      ),
      romaji: normalizeText(
        anime.title.romaji ||
          anime.title.english ||
          anime.title.userPreferred ||
          anime.title.native,
      ),
      native: normalizeText(
        anime.title.native ||
          anime.title.romaji ||
          anime.title.english,
      ),
      userPreferred: normalizeText(
        anime.title.userPreferred ||
          anime.title.english ||
          anime.title.romaji,
      ),
    };
  }

  const fallbackTitle = normalizeText(anime?.name || anime?.title || anime?.jname || "Untitled");
  return {
    english: fallbackTitle,
    romaji: fallbackTitle,
    native: normalizeText(anime?.jname || ""),
    userPreferred: fallbackTitle,
  };
}

function toStudios(anime) {
  const studioNodes = anime?.studios?.nodes;
  if (Array.isArray(studioNodes) && studioNodes.length > 0) {
    return { nodes: studioNodes.filter(Boolean) };
  }

  const studioName = normalizeText(anime?.studio);
  return {
    nodes: studioName ? [{ name: studioName }] : [],
  };
}

function buildPreviewRecord(anime, explicitId = null) {
  const id = resolvePreviewId(anime, explicitId);
  if (!id || !anime) return null;

  const titles = toTitleObject(anime);
  const coverImage = toCoverImage(anime);
  const bannerImage = pickFirstUsableImage(
    anime?.bannerImage,
    anime?.banner,
    coverImage.extraLarge,
    coverImage.large,
  );

  return {
    id,
    title: titles,
    description: normalizeText(anime?.description || anime?.synopsis || ""),
    coverImage,
    bannerImage,
    genres: normalizeList(anime?.genres || anime?.genre),
    episodes: anime?.episodes ?? anime?.totalEpisodes ?? anime?.total_episodes ?? null,
    status: anime?.status || null,
    type: anime?.type || anime?.format || "ANIME",
    format: anime?.format || anime?.type || "ANIME",
    studios: toStudios(anime),
    trailer: anime?.trailer || null,
    averageScore: anime?.averageScore ?? (anime?.imdb_rating ? Math.round(Number(anime.imdb_rating) * 10) : null),
    source: anime?.source || null,
    season: anime?.season || null,
    seasonYear: anime?.seasonYear ?? anime?.startDate?.year ?? null,
    duration: anime?.duration ?? null,
    popularity: anime?.popularity ?? null,
    countryOfOrigin: anime?.countryOfOrigin || null,
    startDate: anime?.startDate || { year: null, month: null, day: null },
    endDate: anime?.endDate || { year: null, month: null, day: null },
    nextAiringEpisode: anime?.nextAiringEpisode || null,
    airing: anime?.airing || false,
    isAdult: Boolean(anime?.isAdult),
    characters: anime?.characters || { edges: [] },
    relations: anime?.relations || { edges: [] },
    recommendations: anime?.recommendations || { nodes: [] },
    _preview: true,
  };
}

function readStoredRecord(key) {
  const memValue = memoryCache.get(key);
  if (memValue && memValue.expiresAt > Date.now()) {
    return memValue.preview;
  }
  if (memValue) {
    memoryCache.delete(key);
  }

  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.preview || parsed?.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return null;
    }
    memoryCache.set(key, parsed);
    return parsed.preview;
  } catch {
    return null;
  }
}

export function normalizeAnimePreview(anime, explicitId = null) {
  return buildPreviewRecord(anime, explicitId);
}

export function readAnimeRoutePreview(id) {
  const key = resolvePreviewId({ id });
  if (!key) return null;
  return readStoredRecord(key);
}

export function seedAnimeRoutePreview(anime, explicitId = null) {
  const preview = buildPreviewRecord(anime, explicitId);
  if (!preview) return null;

  const record = {
    preview,
    expiresAt: Date.now() + PREVIEW_TTL_MS,
  };

  memoryCache.set(preview.id, record);

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        `${STORAGE_PREFIX}${preview.id}`,
        JSON.stringify(record),
      );
    } catch {
      // Ignore storage failures.
    }
  }

  cacheAnimeInfo(preview.id, preview).catch(() => {});
  return preview;
}
