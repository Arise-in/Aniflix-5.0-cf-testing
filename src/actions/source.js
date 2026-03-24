"use server";

import { isZoroEnabled } from "@/utils/serverConfig";
import { getRandomZoroKey, getZoroKeys, resolveAniflixServerConfig } from "@/utils/serverRuntimeConfig";
import { getAniflixEpisodeEmbed } from "@/utils/aniflixEpisodeFetcher";
import { resolveAnimePaheSource } from "@/utils/animePaheFetcher";
import { buildProtectedFrameUrl, buildProtectedMediaUrl } from "@/lib/playbackTokens";
import { protectAniflixEmbedUrl } from "@/lib/protectedPlayback";

// ---------------------------------------------------------------------------
// Zoro / HiAnime source fetching
// ---------------------------------------------------------------------------

// In-process source cache: key = `${episodeId}:${category}:${quality}`, ttl 5 min
const _sourceCache = new Map();
const SOURCE_CACHE_TTL = 5 * 60 * 1000;

function getCachedSource(episodeId, category, quality, excludeKeys = []) {
  const key = `${episodeId}:${category}:${quality}`;
  const entry = _sourceCache.get(key);
  if (entry && Date.now() - entry.ts < SOURCE_CACHE_TTL) {
    if (excludeKeys?.length && entry.data?._zoroKey && excludeKeys.includes(entry.data._zoroKey)) {
      return null;
    }
    return entry.data;
  }
  return null;
}

function setCachedSource(episodeId, category, quality, data) {
  const key = `${episodeId}:${category}:${quality}`;
  _sourceCache.set(key, { data, ts: Date.now() });
}

/**
 * Fetch sources from ONE specific Zoro API base URL.
 * Timeout reduced to 7 s for snappy fallback.
 */
async function fetchZoroSources(baseUrl, episodeId, category, server) {
  const url = `${baseUrl}/api/v2/hianime/episode/sources?animeEpisodeId=${episodeId}&server=${server}&category=${category}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

  try {
    const resp = await fetch(url, { cache: "no-store", signal: controller.signal });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const json = await resp.json();
    if (!json?.data?.sources?.length) return null;

    const { data } = json;

    if (data.sources?.length) {
      data.sources = await Promise.all(
        data.sources.map(async (source) => ({
          ...source,
          url: source?.url ? await buildProtectedMediaUrl(source.url, null) : source?.url || null,
        })),
      );
    }

    return { data, key: baseUrl };
  } catch (err) {
    clearTimeout(timeoutId);
    return null;
  }
}

/**
 * Race ALL available Zoro keys in parallel for a given quality+category.
 * Returns the first successful result.
 */
async function fetchZoroParallel(episodeId, category, quality, keys) {
  if (!keys.length) return null;

  return new Promise((resolve) => {
    let settled = false;
    let remaining = keys.length;

    for (const key of keys) {
      fetchZoroSources(key, episodeId, category, quality).then((result) => {
        remaining--;
        if (result?.data && !settled) {
          settled = true;
          console.log(`[Zoro] ok key=${key.slice(-20)} cat=${category} q=${quality}`);
          resolve(result);
        } else if (remaining === 0 && !settled) {
          resolve(null);
        }
      });
    }
  });
}

/**
 * Main Zoro source getter.
 * Races all keys in parallel per quality tier; falls back sub→dub automatically.
 */
export async function getZoroSources(
  episodeId,
  category = "sub",
  preferredQuality = "hd-2",
  specificKey = null,
  excludeKeys = [],
) {
  if (!isZoroEnabled()) return null;

  // Cache hit
  const cached = getCachedSource(episodeId, category, preferredQuality, excludeKeys);
  if (cached) {
    console.log(`[Zoro] cache hit ${episodeId} ${category} ${preferredQuality}`);
    return cached;
  }

  const allKeys = getZoroKeys();
  if (!allKeys.length) return null;
  const filteredKeys = excludeKeys?.length
    ? allKeys.filter((key) => !excludeKeys.includes(key))
    : allKeys;
  const keysToUse = filteredKeys.length ? filteredKeys : allKeys;

  const qualityOrder = ["hd-2", "hd-3", "hd-1", "raw"];
  const pIdx = qualityOrder.indexOf(preferredQuality);
  const orderedQualities =
    pIdx > 0
      ? [...qualityOrder.slice(pIdx), ...qualityOrder.slice(0, pIdx)]
      : qualityOrder;

  // If a specific key is pinned, try it first (single key, sequential qualities)
  if (specificKey) {
    for (const quality of orderedQualities) {
      const result = await fetchZoroSources(specificKey, episodeId, category, quality);
      if (result?.data) {
        const payload = { ...result.data, _zoroKey: result.key };
        setCachedSource(episodeId, category, quality, payload);
        return payload;
      }
    }
  }

  // Race all keys in parallel per quality (hd-2 first, then fallbacks)
  for (const quality of orderedQualities) {
    const result = await fetchZoroParallel(episodeId, category, quality, keysToUse);
    if (result?.data) {
      const payload = { ...result.data, _zoroKey: result.key };
      setCachedSource(episodeId, category, quality, payload);
      return payload;
    }
  }

  // Dub fallback → sub
  if (category === "dub") {
    console.log(`[Zoro] Dub exhausted, falling back to sub`);
    for (const quality of orderedQualities) {
      const result = await fetchZoroParallel(episodeId, "sub", quality, keysToUse);
      if (result?.data) {
        const payload = { ...result.data, _zoroKey: result.key };
        setCachedSource(episodeId, "sub", quality, payload);
        return payload;
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Aniflix (Hindi) embed source resolution
// ---------------------------------------------------------------------------

/**
 * Resolve source for a specific Aniflix server.
 * - Cloudio → returns { type: 'cloudio-hls', src, sources, downloadUrl, serverName }
 * - Others  → returns { type: 'aniflix',    embedUrl, serverName }
 *
 * @param {object} aniflixMatch  Parsed Aniflix record
 * @param {number} episodeNumber
 * @param {string} [preferredServer]  'Filemoon' | 'Cloudio' | 'RpmShare'
 */
export async function getAniflixSource(aniflixMatch, episodeNumber, preferredServer = null) {
  if (!aniflixMatch) return null;

  const { cname, cid, servers } = aniflixMatch;
  if (!cname?.length) return null;

  // Priority: Cloudio first, then Filemoon, then RpmShare as fallbacks.
  const PRIORITY_ORDER = ["Cloudio", "Aniflix", "Filemoon", "RpmShare"];

  // Put preferred server first if specified
  let orderedCnames = [...cname];
  if (preferredServer) {
    const isPreferred = (cn) => {
      if (cn.toLowerCase() === preferredServer.toLowerCase()) return true;
      const config = resolveAniflixServerConfig(cn);
      if (config && config.name.toLowerCase() === preferredServer.toLowerCase()) return true;
      return false;
    };
    orderedCnames.sort((a, b) => {
      const aPref = isPreferred(a);
      const bPref = isPreferred(b);
      if (aPref && !bPref) return -1;
      if (!aPref && bPref) return 1;
      return 0;
    });
  } else {
    orderedCnames.sort((a, b) => {
      const ai = PRIORITY_ORDER.findIndex(
        (p) => p.toLowerCase() === a.toLowerCase(),
      );
      const bi = PRIORITY_ORDER.findIndex(
        (p) => p.toLowerCase() === b.toLowerCase(),
      );
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
  }

  for (const cn of orderedCnames) {
    const folderId = servers?.[cn] || cid[cname.indexOf(cn)];
    if (!folderId) continue;

    // Aniflix servers: iframe embed
    try {
      const embedUrl = await getAniflixEpisodeEmbed(cn, folderId, episodeNumber);
      if (embedUrl) {
        const canonicalName = resolveAniflixServerConfig(cn)?.name || cn;
        return {
          type: 'aniflix',
          embedUrl: await protectAniflixEmbedUrl(embedUrl),
          serverName: canonicalName,
        };
      }
    } catch (err) {
      console.error(`[AniflixSource] ${cn} ep${episodeNumber} failed:`, err.message);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// AnimePahe source fetching
// ---------------------------------------------------------------------------

/**
 * Fetch AnimePahe m3u8 source for a given episode.
 * Returns { type: 'animepahe', src, downloadUrl, resolution, serverName } or null.
 */
export async function getAnimePaheSource(titles, episodeNumber) {
  if (!titles?.length) return null;
  try {
    const result = await resolveAnimePaheSource(titles, episodeNumber);
    if (!result?.src) return null;

    // Apply proxy if configured
    const src = await buildProtectedMediaUrl(result.src, result.embed || null);

    return {
      type: 'animepahe',
      src,
      rawSrc: null,
      downloadUrl: result.downloadUrl
        ? await buildProtectedMediaUrl(result.downloadUrl, result.embed || null)
        : null,
      resolution: result.resolution || '720',
      isDub: result.isDub ?? false,
      isM3U8: result.isM3U8 ?? true,
      serverName: 'AnimePahe',
    };
  } catch (e) {
    console.error('[getAnimePaheSource] error:', e.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Global fallback chain (PRD-defined order)
// ---------------------------------------------------------------------------

/**
 * Full source resolution with global fallback chain.
 *
 * Fallback order (per PRD):
 *  1. Filemoon (Hindi/Aniflix)
 *  2. Cloudio  (Hindi/Aniflix)
 *  3. RpmShare (Hindi/Aniflix)
 *  4. Zoro HD-2 (English dub / sub)
 *  5. Zoro HD-3
 *  6. Zoro HD-1
 *  7. Zoro other keys (already handled in getZoroSources)
 *  8. Zoro HD-2 Sub
 *  9. AnimePahe (Beru) — English sub/dub
 *
 * @param {object} params
 * @param {string} params.zoroEpisodeId   Zoro episode ID string
 * @param {object} params.aniflixMatch    Parsed Aniflix record (may be null)
 * @param {number} params.episodeNumber   Numeric episode number
 * @param {string} params.language        'english' | 'hindi' | 'sub'
 * @param {string} params.server          UI server name: 'Zoro' | 'AnimePahe' | 'Filemoon' | 'Cloudio' | 'RpmShare'
 * @param {string} params.quality         Zoro quality hint: 'hd-2' | 'hd-3' | 'hd-1'
 * @param {string[]} [params.titles]      Array of anime titles for AnimePahe matching
 * @param {string[]} [params.excludeZoroKeys]  Zoro API base URLs to skip (rotation/failover)
 *
 * @returns {Promise<{type: 'zoro'|'aniflix'|'animepahe', data: object|{embedUrl: string}|null, serverName: string}|null>}
 */
export async function resolveSource({
  zoroEpisodeId,
  aniflixMatch,
  episodeNumber,
  language = "english",
  server = null,
  quality = "hd-2",
  titles = [],
  excludeZoroKeys = [],
}) {
  const isHindi = language === "hindi";
  const isZoroServer = server === "Zoro" || server === null;
  const isAnimePaheServer = server === "AnimePahe";

  // ── A. AnimePahe (Beru) path ───────────────────────────────────────
  if (isAnimePaheServer) {
    const result = await getAnimePaheSource(titles, episodeNumber);
    if (result) return result;
    // fallthrough to Zoro
  }

  // ── B. Hindi path: user wants Hindi dub (Aniflix servers) ─────────────────
  if (isHindi && !isZoroServer && !isAnimePaheServer) {
    const result = await getAniflixSource(aniflixMatch, episodeNumber, server);
    if (result) {
      return result;
    }

    // Aniflix fallback order: Cloudio → Filemoon → RpmShare
    const fallbackServers = ["Cloudio", "Filemoon", "RpmShare"].filter(
      (s) => s !== server,
    );
    for (const fb of fallbackServers) {
      const fbResult = await getAniflixSource(aniflixMatch, episodeNumber, fb);
      if (fbResult) return fbResult;
    }

    // Hindi completely failed — fall through to Zoro sub
    console.warn(`[Source] Hindi exhausted ep${episodeNumber}, trying Zoro sub`);
  }

  // ── C. English / Zoro path ─────────────────────────────────────────────────
  if (zoroEpisodeId) {
    const zoroCategory = isHindi ? "dub" : language === "english" ? "dub" : "sub";
    const data = await getZoroSources(zoroEpisodeId, zoroCategory, quality, null, excludeZoroKeys);
    if (data) {
      return { type: "zoro", data, serverName: "Zoro" };
    }
  }

  // ── D. Global last-resort: full Aniflix fallback even if user wanted English
  if (aniflixMatch) {
    const result = await getAniflixSource(aniflixMatch, episodeNumber);
    if (result) return result;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Legacy export — used by PlayerComponent.js
// ---------------------------------------------------------------------------

/**
 * Backwards-compatible wrapper used by the existing PlayerComponent.
 *
 * The new PlayerComponent will call resolveSource() directly, but for any
 * code path still calling getAnimeSources we return Zoro data.
 */
export async function getAnimeSources(id, provider, epid, epnum, subtype, server, apiServerUrl) {
  try {
    return await getZoroSources(epid, subtype, server || "hd-2", apiServerUrl);
  } catch (error) {
    console.error("[getAnimeSources legacy]", error);
    return null;
  }
}
