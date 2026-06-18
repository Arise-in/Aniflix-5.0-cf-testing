const DESIDUB_API_BASE =
  (process.env.DESIDUB_API_BASE || process.env.NEXT_PUBLIC_DESIDUB_API_BASE || "https://desidub-api.pages.dev/api")
    .replace(/\/+$/, "");

const DESIDUB_CACHE_TTL_MS = 30 * 60 * 1000;
const DESIDUB_SERVER_CACHE_TTL_MS = 10 * 60 * 1000;

const animeCache = new Map();
const serverCache = new Map();
const slugCache = new Map();

const MATCH_THRESHOLD = 0.82;

/**
 * Normalizes a title for comparison purposes.
 */
export function normalizeCanonicalTitle(title) {
  if (!title) return "";
  return String(title)
    .toLowerCase()
    // Remove punctuation and symbols
    .replace(/[^\w\s]/g, " ")
    // Normalize season names: "Season 4" -> "4th season"
    .replace(/\bseason\s*(\d+)\b/g, (match, num) => {
      const n = parseInt(num, 10);
      let suffix = "th";
      if (n === 1) suffix = "st";
      else if (n === 2) suffix = "nd";
      else if (n === 3) suffix = "rd";
      return `${n}${suffix} season`;
    })
    // Remove duplicate spaces
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Calculates Dice's Coefficient similarity between two strings.
 */
function getSimilarity(s1, s2) {
  const n1 = normalizeCanonicalTitle(s1);
  const n2 = normalizeCanonicalTitle(s2);
  
  if (n1 === n2) return 1.0;
  if (n1.length < 2 || n2.length < 2) return 0.0;

  const bigrams1 = new Set();
  for (let i = 0; i < n1.length - 1; i++) {
    bigrams1.add(n1.substring(i, i + 2));
  }

  const bigrams2 = new Set();
  for (let i = 0; i < n2.length - 1; i++) {
    bigrams2.add(n2.substring(i, i + 2));
  }

  let intersection = 0;
  for (const bigram of bigrams2) {
    if (bigrams1.has(bigram)) intersection++;
  }

  return (2 * intersection) / (bigrams1.size + bigrams2.size);
}

export const DESIDUB_SERVER_NAMES = ["Vmoly", "Mirror", "Kamish", "Jima"];

export function malToDesidubSlug(input) {
  const key = String(input || "");
  if (slugCache.has(key)) return slugCache.get(key);

  const slug = key
    .trim()
    // Specific normalization for Re:Zero to match DesiDub requirements
    .replace(/\bRe:Zero\b/gi, "rezero")
    .replace(/\bRe\s+Zero\b/gi, "rezero")
    .replace(/[_]+/g, " ")
    .replace(/[-]+/g, " ")
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/\bCour\s*(\d+)\b/gi, "Part $1")
    // Remove problematic punctuation but keep spaces for now
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    // Handle season naming: "Season 4" -> "4th season"
    .replace(/\bseason\s*(\d+)\b/g, (match, num) => {
      const n = parseInt(num, 10);
      let suffix = "th";
      if (n === 1) suffix = "st";
      else if (n === 2) suffix = "nd";
      else if (n === 3) suffix = "rd";
      return `${n}${suffix} season`;
    })
    // Ensure we don't have double suffixes if the input already had them
    .replace(/\b(\d+)(st|nd|rd|th)\s+th\s+season\b/g, "$1$2 season")
    .replace(/\s+/g, "-");

  slugCache.set(key, slug);
  return slug;
}

function cacheGet(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > entry.ttl) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(cache, key, value, ttl) {
  cache.set(key, { value, ttl, ts: Date.now() });
  return value;
}

async function fetchJson(path, timeoutMs = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${DESIDUB_API_BASE}${path}`, {
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Aniflix/1.0",
      },
    });
    if (!response.ok) return null;
    return response.json();
  } catch (error) {
    console.warn("[DesiDub] request failed:", path, error?.message || error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMALTitle(malId) {
  if (!malId) return null;
  const url = `https://api.jikan.moe/v4/anime/${malId}`;
  try {
    const resp = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Aniflix/1.0",
      },
      next: { revalidate: 86400 }
    });
    if (!resp.ok) return null;
    const { data } = await resp.json();
    if (!data) return null;
    return data.title || data.title_japanese || data.title_english || (data.titles?.find(t => t.type === 'Default')?.title) || null;
  } catch (err) {
    return null;
  }
}

function normalizeEpisode(entry, index) {
  const episodeNumber = Number.parseInt(entry?.episode || entry?.number || entry?.ep || index + 1, 10);
  if (!Number.isFinite(episodeNumber) || episodeNumber <= 0) return null;

  const id = String(entry?.id || "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  const did = id || String(entry?.url || "").split("/watch/").pop()?.replace(/\/+$/, "") || null;
  if (!did) return null;

  return {
    id: did,
    did,
    episodeNumber,
    title: entry?.title || `Episode ${episodeNumber}`,
    url: entry?.url || null,
    isHindi: true,
    provider: "DesiDub",
  };
}

function normalizeAnimePayload(payload, source) {
  if (!payload || !Array.isArray(payload.episodes)) return null;

  const episodes = payload.episodes
    .map((ep, idx) => normalizeEpisode(ep, idx))
    .filter(Boolean)
    .sort((left, right) => left.episodeNumber - right.episodeNumber);

  if (!episodes.length) return null;

  return {
    provider: "DesiDub",
    source,
    id: payload.id || null,
    title: payload.title || payload.anime || null,
    totalEpisodes: Number.parseInt(payload.totalEpisodes, 10) || episodes.length,
    episodes,
    isHindi: true,
    _desidubData: true,
    poster: payload.poster || payload.cover || payload.image || payload.img || payload.poster_path || payload.coverImage || payload.thumbnail || null,
    banner: payload.banner || payload.backdrop || payload.banner_image || payload.backdrop_path || payload.bannerImage || payload.cover_photo || null,
    synopsis: payload.synopsis || payload.description || payload.overview || payload.summary || payload.plot || null,
    genres: Array.isArray(payload.genres) ? payload.genres : (Array.isArray(payload.genre) ? payload.genre : []),
  };
}

export async function fetchDesiDubAnime({ titles = [], malId = null, anilistId = null } = {}) {
  const orderedTitles = [...new Set((titles || []).map((title) => String(title || "").trim()).filter(Boolean))];
  const normalizedMalId = Number.parseInt(malId, 10);
  const normalizedAnilistId = Number.parseInt(anilistId, 10);
  
  const cacheKey = JSON.stringify({ 
    titles: orderedTitles, 
    malId: Number.isFinite(normalizedMalId) ? normalizedMalId : null,
    anilistId: Number.isFinite(normalizedAnilistId) ? normalizedAnilistId : null
  });
  
  const cached = cacheGet(animeCache, cacheKey);
  if (cached !== null) return cached;

  const validateResult = (normalized, requestedTitles, isIdMatch = false) => {
    if (!normalized || !normalized.title) return null;
    
    let bestSimilarity = 0;
    let bestMatchedTitle = "";

    for (const reqTitle of requestedTitles) {
      const sim = getSimilarity(reqTitle, normalized.title);
      if (sim > bestSimilarity) {
        bestSimilarity = sim;
        bestMatchedTitle = reqTitle;
      }
    }

    const threshold = isIdMatch ? 0.45 : MATCH_THRESHOLD;
    const accepted = bestSimilarity >= threshold;

    console.log("[DesiDub Debug]", {
      requestedTitles: requestedTitles.slice(0, 3),
      candidateTitle: normalized.title,
      similarity: bestSimilarity.toFixed(4),
      bestMatchedTitle,
      accepted,
      source: normalized.source?.type || "unknown",
      isIdMatch
    });

    return accepted ? normalized : null;
  };

  // 1. Try AniList ID
  if (Number.isFinite(normalizedAnilistId) && normalizedAnilistId > 0) {
    const payload = await fetchJson(`/anilist/info/${normalizedAnilistId}`) || await fetchJson(`/aniflix/anilist/${normalizedAnilistId}/all`);
    const normalized = normalizeAnimePayload(payload, { type: "anilistId", anilistId: normalizedAnilistId });
    // Even for ID matches, we should validate title to be safe from API-side mapping errors (using a relaxed threshold of 0.45)
    const validated = validateResult(normalized, orderedTitles, true);
    if (validated) return cacheSet(animeCache, cacheKey, validated, DESIDUB_CACHE_TTL_MS);
  }

  // 2. Try MAL ID
  if (Number.isFinite(normalizedMalId) && normalizedMalId > 0) {
    const payload = await fetchJson(`/aniflix/mal/${normalizedMalId}/all`) || await fetchJson(`/mal/info/${normalizedMalId}`);
    const normalized = normalizeAnimePayload(payload, { type: "malId", malId: normalizedMalId });
    // Use relaxed title similarity check for MAL ID match
    const validated = validateResult(normalized, orderedTitles, true);
    if (validated) return cacheSet(animeCache, cacheKey, validated, DESIDUB_CACHE_TTL_MS);
  }

  // 3. Try Titles (Slug search)
  for (const title of orderedTitles) {
    const slug = malToDesidubSlug(title);
    if (!slug) continue;
    
    // Search using slug
    const payload = await fetchJson(`/aniflix/mal/name/${encodeURIComponent(slug)}/all`) || await fetchJson(`/info/${encodeURIComponent(slug)}`);
    const normalized = normalizeAnimePayload(payload, { type: "name", title, slug });
    
    const validated = validateResult(normalized, orderedTitles);
    if (validated) return cacheSet(animeCache, cacheKey, validated, DESIDUB_CACHE_TTL_MS);
  }

  return cacheSet(animeCache, cacheKey, null, DESIDUB_CACHE_TTL_MS);
}

function extractUrlFromEmbed(input) {
  if (!input) return null;
  const text = String(input).trim();
  if (!text.includes("<iframe") && !text.includes("<IFRAME")) return text;
  // Match both single and double quotes for src attribute
  const match = text.match(/src=['"]([^'"]+)['"]/i);
  return match ? match[1] : text;
}

function normalizeServerUrl(url, serverName) {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (String(serverName || "").toLowerCase() === "vmoly" && parsed.hostname === "vidmoly.to") {
      parsed.hostname = "vidmoly.biz";
      return parsed.toString();
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

export async function fetchDesiDubServers(did) {
  const normalizedDid = String(did || "").trim().replace(/^\/+|\/+$/g, "");
  if (!normalizedDid) return null;
  const cacheKey = `servers:${normalizedDid}`;
  const cached = cacheGet(serverCache, cacheKey);
  if (cached !== null) return cached;

  // Try the aniflix scrap endpoint confirmed by the user
  const payload = await fetchJson(`/aniflix/scrap/${encodeURIComponent(normalizedDid)}`, 9000);
  const servers = Array.isArray(payload?.data?.servers) ? payload.data.servers : (Array.isArray(payload?.sources) ? payload.sources : []);
  
  const normalized = servers
    .map((srv, index) => {
      let rawName = srv?.name || srv?.quality || DESIDUB_SERVER_NAMES[index] || `DesiDub ${index + 1}`;
      const lower = String(rawName).trim().toLowerCase();
      if (lower.includes("cloud") || lower.includes("no ads") || lower.includes("no adds")) {
        return null;
      }
      if (lower === "vidmoly" || lower === "vmoly") {
        rawName = "Vmoly";
      }
      return {
        index,
        server: srv?.server || index + 1,
        name: rawName,
        url: normalizeServerUrl(extractUrlFromEmbed(srv?.url || null), rawName),
        isM3U8: srv?.isM3U8 || false,
      };
    })
    .filter(Boolean)
    .filter((server) => server.url);

  // Sort Vmoly to the first position if it exists in the list
  const sorted = [...normalized].sort((a, b) => {
    if (a.name === "Vmoly" && b.name !== "Vmoly") return -1;
    if (b.name === "Vmoly" && a.name !== "Vmoly") return 1;
    return 0;
  });

  const finalServers = sorted.map((srv, idx) => ({
    ...srv,
    index: idx,
  }));

  return cacheSet(serverCache, cacheKey, finalServers, DESIDUB_SERVER_CACHE_TTL_MS);
}

export function getDesiDubEpisodeByNumber(desidubAnime, episodeNumber) {
  const target = Number.parseInt(episodeNumber, 10);
  if (!Number.isFinite(target)) return null;
  return (desidubAnime?.episodes || []).find((episode) => Number.parseInt(episode.episodeNumber, 10) === target) || null;
}
