"use server";

import { getRandomZoroKey, getZoroKeys, getAniflixServers, resolveAniflixServerConfig } from "@/utils/serverConfig";
import { getAniflixEpisodeEmbed } from "@/utils/aniflixFetcher";

// ---------------------------------------------------------------------------
// Zoro / HiAnime source fetching
// ---------------------------------------------------------------------------

/**
 * Fetch sources from ONE specific Zoro API base URL.
 * Does NOT do any load balancing — caller is responsible for key selection.
 */
async function fetchZoroSources(baseUrl, episodeId, category, server) {
  const url = `${baseUrl}/api/v2/hianime/episode/sources?animeEpisodeId=${episodeId}&server=${server}&category=${category}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const resp = await fetch(url, { cache: "no-store", signal: controller.signal });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const json = await resp.json();
    if (!json?.data?.sources?.length) return null;

    const { data } = json;

    // Proxy M3U8 sources through the configured proxy to bypass CORS/geo-blocks
    if (data.sources && process.env.NEXT_PUBLIC_PROXY_URI) {
      data.sources = data.sources.map((s) => ({
        ...s,
        url: `${process.env.NEXT_PUBLIC_PROXY_URI}${encodeURIComponent(s.url)}`,
      }));
    }

    return data;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name !== "AbortError") {
      console.error(`[ZoroFetch] Error for ${baseUrl}:`, err.message);
    }
    return null;
  }
}

/**
 * Fetch Zoro sources with random key selection and per-quality fallback.
 *
 * Strategy:
 *  - Pick a RANDOM Zoro key (not round-robin)
 *  - If it fails, try remaining keys in random order
 *  - Returns { data, usedKey } or null
 *
 * @param {string} episodeId  Zoro episode ID (e.g. "one-piece-100?ep=2345")
 * @param {string} category   'sub' | 'dub'
 * @param {string} quality    'hd-2' | 'hd-3' | 'hd-1' | 'raw'
 */
async function fetchZoroWithRandomKey(episodeId, category, quality) {
  const keys = getZoroKeys();
  if (!keys.length) return null;

  // Shuffle a copy of the keys array
  const shuffled = [...keys].sort(() => Math.random() - 0.5);

  for (const key of shuffled) {
    const data = await fetchZoroSources(key, episodeId, category, quality);
    if (data) {
      console.log(`[Zoro] ✓ key=${key.slice(-20)} cat=${category} q=${quality}`);
      return { data, usedKey: key };
    }
    console.warn(`[Zoro] ✗ key=${key.slice(-20)} cat=${category} q=${quality}`);
  }
  return null;
}

/**
 * Main Zoro source getter.
 * Tries all qualities in order for the given category; falls back to sub if dub fails.
 *
 * Global Zoro fallback order (per PRD):
 *   HD-2 → HD-3 → HD-1 → raw
 *   then if dub fails: re-try as sub (HD-2 → HD-3 → HD-1)
 */
export async function getZoroSources(
  episodeId,
  category = "sub",
  preferredQuality = "hd-2",
  specificKey = null,
) {
  // Quality priority as per PRD
  const qualityOrder = ["hd-2", "hd-3", "hd-1", "raw"];

  // Reorder: start from preferredQuality
  const pIdx = qualityOrder.indexOf(preferredQuality);
  const orderedQualities =
    pIdx > 0
      ? [...qualityOrder.slice(pIdx), ...qualityOrder.slice(0, pIdx)]
      : qualityOrder;

  // If a specific Zoro key was pinned (e.g. from selectedServer), try that first
  if (specificKey) {
    for (const quality of orderedQualities) {
      const data = await fetchZoroSources(specificKey, episodeId, category, quality);
      if (data) return data;
    }
  }

  // Try with random key selection across all qualities
  for (const quality of orderedQualities) {
    const result = await fetchZoroWithRandomKey(episodeId, category, quality);
    if (result) return result.data;
  }

  // Dub fallback → sub
  if (category === "dub") {
    console.log(`[Zoro] Dub exhausted, falling back to sub`);
    for (const quality of orderedQualities) {
      const result = await fetchZoroWithRandomKey(episodeId, "sub", quality);
      if (result) return result.data;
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
        return { type: 'aniflix', embedUrl, serverName: canonicalName };
      }
    } catch (err) {
      console.error(`[AniflixSource] ${cn} ep${episodeNumber} failed:`, err.message);
    }
  }

  return null;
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
 *
 * @param {object} params
 * @param {string} params.zoroEpisodeId   Zoro episode ID string
 * @param {object} params.aniflixMatch    Parsed Aniflix record (may be null)
 * @param {number} params.episodeNumber   Numeric episode number
 * @param {string} params.language        'english' | 'hindi'
 * @param {string} params.server          UI server name: 'Zoro' | 'Filemoon' | 'Cloudio' | 'RpmShare'
 * @param {string} params.quality         Zoro quality hint: 'hd-2' | 'hd-3' | 'hd-1'
 *
 * @returns {Promise<{type: 'zoro'|'aniflix', data: object|{embedUrl: string}, serverName: string}|null>}
 */
export async function resolveSource({
  zoroEpisodeId,
  aniflixMatch,
  episodeNumber,
  language = "english",
  server = null,
  quality = "hd-2",
}) {
  const isHindi = language === "hindi";
  const isZoroServer = server === "Zoro" || server === null;

  // ── A. Hindi path: user wants Hindi dub (Aniflix servers) ─────────────────
  if (isHindi && !isZoroServer) {
    const result = await getAniflixSource(aniflixMatch, episodeNumber, server);
    if (result) {
      return result; // already has { type: 'aniflix'|'cloudio-hls', ... }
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

  // ── B. English / Zoro path ─────────────────────────────────────────────────
  if (zoroEpisodeId) {
    const zoroCategory = isHindi ? "sub" : language === "english" ? "dub" : "sub";
    const data = await getZoroSources(zoroEpisodeId, zoroCategory, quality);
    if (data) {
      return { type: "zoro", data, serverName: "Zoro" };
    }
  }

  // ── C. Global last-resort: full Aniflix fallback even if user wanted English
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
