"use server";

import { fetchAnimeKaiStreams } from "@/utils/animeKaiFetcher";
import {
  DESIDUB_SERVER_NAMES,
  fetchDesiDubServers,
} from "@/utils/desidubProvider";
import { isZoroEnabled } from "@/utils/serverConfig";
import {
  buildAniflixEmbedUrl,
  getRandomZoroKey,
  getZoroKeys,
  resolveAniflixServerConfig,
} from "@/utils/serverRuntimeConfig";
import { isAnikaiServerName, normalizeServerName } from "@/utils/watchUrl";
import { getAniflixEpisodeEntry } from "@/utils/aniflixEpisodeFetcher";
import { resolveAnimePaheSource } from "@/utils/animePaheFetcher";
import { scrapeRpmVideo } from "rpm-edge-scraper";
import { ExtractorFactory } from "@/utils/extractors/ExtractorFactory";
import {
  buildProtectedFrameUrl,
  buildProtectedMediaUrl,
} from "@/lib/playbackTokens";
import { protectAniflixEmbedUrl } from "@/lib/protectedPlayback";
import { getAppBaseUrl } from "@/lib/appIdentity";

// ---------------------------------------------------------------------------
// Zoro / HiAnime source fetching
// ---------------------------------------------------------------------------

// In-process source cache: key = `${episodeId}:${category}:${quality}`, ttl 5 min
const _sourceCache = new Map();
const SOURCE_CACHE_TTL = 5 * 60 * 1000;
const SOURCE_DEBUG_ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.ANIFLIX_DEBUG_SOURCES === "1";

function buildInternalExtractorUrl(embedUrl, serverName) {
  let apiBase = String(getAppBaseUrl() || "").trim();
  if (apiBase && !/^https?:\/\//i.test(apiBase)) {
    apiBase = `https://${apiBase.replace(/^\/+/, "")}`;
  }
  apiBase = apiBase.replace(/\/+$/, "");
  return `${apiBase}/api/extractor?url=${encodeURIComponent(embedUrl)}&server=${encodeURIComponent(serverName)}`;
}

function logSourceDebug(label, value) {
  const labelText = String(label || "").toLowerCase();
  const isFailure =
    labelText.includes("failure") ||
    labelText.includes("exhausted") ||
    labelText.includes("noplayableresults") ||
    labelText.includes("empty") ||
    labelText.includes("error");
  if (!SOURCE_DEBUG_ENABLED && !isFailure) return;

  const logger =
    labelText.includes("failure") || labelText.includes("error")
      ? console.error
      : labelText.includes("exhausted") ||
          labelText.includes("empty") ||
          labelText.includes("noplayableresults")
        ? console.warn
        : console.log;

  if (value === undefined) {
    logger(`[SourceDebug] ${label}`);
    return;
  }

  if (typeof value === "string") {
    logger(`[SourceDebug] ${label}: ${value}`);
    return;
  }

  try {
    logger(`[SourceDebug] ${label}: ${JSON.stringify(value, null, 2)}`);
  } catch {
    logger(`[SourceDebug] ${label}:`, value);
  }
}

function logBellionPlaybackUrls(label, payload) {
  const sources = Array.isArray(payload?.sources) ? payload.sources : [];
  const firstSource =
    sources[0]?.url ||
    sources[0]?.file ||
    sources[0]?.link ||
    sources[0]?.streamUrl ||
    null;
  const subtitles = (Array.isArray(payload?.tracks) ? payload.tracks : [])
    .filter((track) => track?.kind !== "thumbnails")
    .map((track) => track?.file || track?.url || track?.src)
    .filter(Boolean);

  console.log(`[Bellion] ${label} m3u8: ${firstSource || "null"}`);
  console.log(
    `[Bellion] ${label} subtitles: ${subtitles.length ? subtitles.join(" | ") : "none"}`,
  );
}

function getCachedSource(episodeId, category, quality, excludeKeys = []) {
  const key = `${episodeId}:${category}:${quality}`;
  const entry = _sourceCache.get(key);
  if (entry && Date.now() - entry.ts < SOURCE_CACHE_TTL) {
    if (
      excludeKeys?.length &&
      entry.data?._zoroKey &&
      excludeKeys.includes(entry.data._zoroKey)
    ) {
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

function isDesiDubServerName(server) {
  return DESIDUB_SERVER_NAMES.includes(String(server || ""));
}

async function getDesiDubSource(did, preferredServer = null) {
  const serverIndex = DESIDUB_SERVER_NAMES.indexOf(
    String(preferredServer || ""),
  );
  const cacheKey = `desidub:${did}:${serverIndex >= 0 ? serverIndex : "any"}`;
  const cached = getCachedSource(cacheKey, "hindi", "default");
  if (cached) return cached;

  const servers = await fetchDesiDubServers(did);
  if (!Array.isArray(servers) || servers.length === 0) return null;

  let selected = null;
  if (preferredServer) {
    selected = servers.find(
      s => s.name.toLowerCase() === String(preferredServer).toLowerCase() ||
           (String(preferredServer).toLowerCase() === "vmoly" && s.name.toLowerCase() === "vidmoly") ||
           (String(preferredServer).toLowerCase() === "vidmoly" && s.name.toLowerCase() === "vmoly")
    );
  }

  if (!selected) {
    selected = serverIndex >= 0 ? servers[serverIndex] || null : servers[0] || null;
  }

  if (!selected?.url) {
    console.error(
      `[DesiDub] No URL found for ${did} server index ${serverIndex}`,
    );
    return null;
  }

  // Double check that it's a URL and not an HTML snippet (safety fallback)
  const embedUrl =
    selected.url.includes("<iframe") || selected.url.includes("<IFRAME")
      ? selected.url.match(/src=['"]([^'"]+)['"]/i)?.[1] || selected.url
      : selected.url;

  // Try direct stream extraction if an extractor exists for the server
  const canonicalName = resolveAniflixServerConfig(preferredServer || selected.name || "DesiDub")?.name || preferredServer || selected.name || "DesiDub";
  const extractor = ExtractorFactory.getExtractor(canonicalName);
  if (extractor && embedUrl) {
    try {
      console.log(`[DesiDub-Direct] Extracting for ${canonicalName}: ${embedUrl}`);
      
      let extracted = null;
      try {
        const secret = process.env.ANIME_EPISODE_API_SECRET || process.env.EPISODE_API_SECRET || "";
        const extractorUrl = buildInternalExtractorUrl(embedUrl, canonicalName);
        console.log(`[DesiDub-Direct] Fetching from API: ${extractorUrl}`);
        const apiRes = await fetch(extractorUrl, {
          headers: {
            "x-aniflix-secret": secret,
          },
          next: { revalidate: 600 }
        });
        if (apiRes.ok) {
          const resJson = await apiRes.json();
          if (resJson && resJson.success) {
            extracted = resJson;
          }
        }
      } catch (apiErr) {
        console.error(`[DesiDub-Direct] API fetch failed, falling back to direct extraction:`, apiErr);
      }

      if (!extracted) {
        extracted = await extractor.extract(embedUrl);
      }

      if (extracted && extracted.streamUrl) {
        const playlistReferer = extracted.headers?.Referer || extracted.headers?.referer || embedUrl || null;
        const protectedUrl = await buildProtectedMediaUrl(extracted.streamUrl, playlistReferer, null, extracted.headers);
        
        const sources = [{
          file: protectedUrl,
          url: protectedUrl,
          link: protectedUrl,
          streamUrl: protectedUrl,
          directUrl: extracted.streamUrl,
          rawUrl: extracted.streamUrl,
          referer: playlistReferer,
          embed: embedUrl,
          serverLink: embedUrl,
          directDownload: null,
          resolution: "auto",
          quality: "auto",
          type: extracted.isM3U8 ? "hls" : "auto",
          isM3U8: extracted.isM3U8,
          isDub: true,
        }];

        const subtitles = await Promise.all(
          (extracted.subtitles || []).map(async (s) => {
            const proxiedUrl = s.url
              ? await buildProtectedMediaUrl(s.url, playlistReferer, null, extracted.headers)
              : null;
            return {
              url: proxiedUrl || s.url,
              file: proxiedUrl || s.url,
              label: s.lang || s.label || "English",
              kind: "captions",
              default: s.default || false,
            };
          })
        );

        const payload = {
          type: "aniflix-direct",
          sources,
          subtitles,
          spritesheet: extracted.spritesheet
            ? await buildProtectedMediaUrl(extracted.spritesheet, playlistReferer, null, extracted.headers)
            : null,
          skipTimes: {
            intro: extracted.skipIntro || null,
            outro: extracted.skipOutro || null,
          },
          serverName: preferredServer || selected.name || "DesiDub",
          embedUrl: embedUrl,
          streamProvider: "desidub",
          desidubServers: servers,
        };

        console.log(`[DesiDub-Direct] Successfully extracted direct stream for ${canonicalName}`);
        setCachedSource(cacheKey, "hindi", "default", payload);
        return payload;
      }
    } catch (err) {
      console.error(`[DesiDub-Direct] Failed to extract source for ${canonicalName}:`, err);
    }
  }

  const payload = {
    type: "aniflix",
    embedUrl: embedUrl,
    serverName: preferredServer || selected.name || "DesiDub",
    streamProvider: "desidub",
    desidubServers: servers,
  };

  console.log(`[DesiDub] Resolved ${preferredServer} for ${did}: ${embedUrl}`);
  setCachedSource(cacheKey, "hindi", "default", payload);
  return payload;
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
    const resp = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const json = await resp.json();
    if (!json?.data?.sources?.length) return null;

    const { data } = json;

    if (data.sources?.length) {
      data.sources = await Promise.all(
        data.sources.map(async (source) => ({
          ...source,
          url: source?.url
            ? await buildProtectedMediaUrl(source.url, null)
            : source?.url || null,
        })),
      );
    }

    return { data, key: baseUrl };
  } catch {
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
          console.log(
            `[Zoro] ok key=${key.slice(-20)} cat=${category} q=${quality}`,
          );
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
  const cached = getCachedSource(
    episodeId,
    category,
    preferredQuality,
    excludeKeys,
  );
  if (cached) {
    console.log(
      `[Zoro] cache hit ${episodeId} ${category} ${preferredQuality}`,
    );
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
      const result = await fetchZoroSources(
        specificKey,
        episodeId,
        category,
        quality,
      );
      if (result?.data) {
        const payload = { ...result.data, _zoroKey: result.key };
        setCachedSource(episodeId, category, quality, payload);
        return payload;
      }
    }
  }

  // Race all keys in parallel per quality (hd-2 first, then fallbacks)
  for (const quality of orderedQualities) {
    const result = await fetchZoroParallel(
      episodeId,
      category,
      quality,
      keysToUse,
    );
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
      const result = await fetchZoroParallel(
        episodeId,
        "sub",
        quality,
        keysToUse,
      );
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
 * - RpmShare → returns { type: 'aniflix-direct', sources, subtitles, thumbnails, serverName }
 * - Others   → returns { type: 'aniflix', embedUrl, serverName }
 *
 * @param {object} aniflixMatch  Parsed Aniflix record
 * @param {number} episodeNumber
 * @param {string} [preferredServer]  'Filemoon' | 'Cloudio' | 'RpmShare'
 */
export async function getAniflixSource(
  aniflixMatch,
  episodeNumber,
  preferredServer = null,
) {
  const extractRpmFileCode = (value) => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (raw.includes("#")) return raw.split("#").pop().split("?")[0];
    if (raw.includes("/e/"))
      return raw.split("/e/")[1].split("/")[0].split("?")[0];
    if (raw.includes("/d/"))
      return raw.split("/d/")[1].split("/")[0].split("?")[0];
    return raw.replace(/^.*\//, "").split("?")[0].split(".")[0];
  };

  const resolveRpmShareSource = async ({
    fileCode,
    embedUrl,
    canonicalName = "RpmShare",
  } = {}) => {
    const extractRpmFileCode = (value) => {
      const raw = String(value || "").trim();
      if (!raw) return "";
      if (raw.includes("#")) return raw.split("#").pop().split("?")[0];
      if (raw.includes("/e/"))
        return raw.split("/e/")[1].split("/")[0].split("?")[0];
      if (raw.includes("/d/"))
        return raw.split("/d/")[1].split("/")[0].split("?")[0];
      return raw.replace(/^.*\//, "").split("?")[0].split(".")[0];
    };

    const resolvedFileCode = String(
      fileCode || extractRpmFileCode(embedUrl),
    ).trim();
    if (!resolvedFileCode) return null;

    const rpmData = await scrapeRpmVideo(resolvedFileCode, {
      embedUrl,
      viewerHost: getAppHost(),
    });

    if (!rpmData?.masterPlaylist) return null;

    const playlistReferer = embedUrl || null;
    const sources = await Promise.all(
      (rpmData.qualities || []).map(async (q) => {
        const protectedUrl = q.url
          ? await buildProtectedMediaUrl(q.url, playlistReferer)
          : null;
        return {
          file: protectedUrl,
          url: protectedUrl,
          link: protectedUrl,
          streamUrl: protectedUrl,
          directUrl: q.url || null,
          rawUrl: q.url || null,
          referer: playlistReferer,
          embed: embedUrl || null,
          serverLink: embedUrl || null,
          directDownload: null,
          resolution: q.resolution || "auto",
          quality: q.resolution || "auto",
          type: "hls",
          isM3U8: true,
          isDub: true,
        };
      }),
    );

    if (sources.length === 0) {
      const protectedMasterPlaylist = await buildProtectedMediaUrl(
        rpmData.masterPlaylist,
        playlistReferer,
      );
      sources.push({
        file: protectedMasterPlaylist,
        url: protectedMasterPlaylist,
        link: protectedMasterPlaylist,
        streamUrl: protectedMasterPlaylist,
        directUrl: rpmData.masterPlaylist,
        rawUrl: rpmData.masterPlaylist,
        referer: playlistReferer,
        embed: embedUrl || null,
        serverLink: embedUrl || null,
        directDownload: null,
        resolution: "auto",
        quality: "auto",
        type: "hls",
        isM3U8: true,
        isDub: true,
      });
    }

    return {
      type: "aniflix-direct",
      serverName: canonicalName,
      sources,
      subtitles: (
        await Promise.all(
          (rpmData.subtitles || []).map(async (s) => {
            const proxiedUrl = s.url
              ? await buildProtectedMediaUrl(s.url, playlistReferer)
              : null;
            return {
              file: proxiedUrl,
              url: proxiedUrl,
              directUrl: s.url || null,
              label: s.label || "Unknown",
              kind: "captions",
            };
          }),
        )
      ).filter((track) => track?.file || track?.url),
      thumbnails: rpmData.thumbnail
        ? [
            {
              kind: "thumbnails",
              file: await buildProtectedMediaUrl(
                rpmData.thumbnail,
                playlistReferer,
              ),
              url: await buildProtectedMediaUrl(
                rpmData.thumbnail,
                playlistReferer,
              ),
              directUrl: rpmData.thumbnail,
              label: "Thumbnails",
            },
          ]
        : [],
      thumbnail: rpmData.thumbnail
        ? await buildProtectedMediaUrl(rpmData.thumbnail, playlistReferer)
        : null,
      poster: rpmData.poster || null,
      downloads: rpmData.download
        ? [
            {
              url: await buildProtectedMediaUrl(
                rpmData.download,
                playlistReferer,
              ),
              directUrl: rpmData.download,
              quality: "auto",
            },
          ]
        : [],
    };
  };

  const preferredServerLink = aniflixMatch?.preferredServerLink || null;
  const preferredFileCode = aniflixMatch?.preferredFileCode || null;
  const getCanonicalName = (value) =>
    resolveAniflixServerConfig(value)?.name || value;

  const getExtractorName = (value) => {
    const canonical = getCanonicalName(value);
    if (canonical === "Filemoon" || canonical === "Cloudio") return "Reanime";
    return canonical;
  };

  if (
    getCanonicalName(preferredServer || "") === "RpmShare" &&
    (preferredFileCode || preferredServerLink)
  ) {
    const directRpmResult = await resolveRpmShareSource({
      fileCode: preferredFileCode,
      embedUrl: preferredServerLink,
      canonicalName: "RpmShare",
    });
    if (directRpmResult) {
      return directRpmResult;
    }
  }

  if (!aniflixMatch) {
    logSourceDebug("getAniflixSource.noMatch", {
      episodeNumber,
      preferredServer,
    });
    return null;
  }

  const { cname, cid, servers } = aniflixMatch;
  const legacyCnames = Array.isArray(cname) ? cname.filter(Boolean) : [];
  const serverMap = servers && typeof servers === "object" ? servers : {};
  const availableCnames = legacyCnames.length
    ? legacyCnames
    : Object.keys(serverMap);

  if (!availableCnames.length) {
    logSourceDebug("getAniflixSource.emptyCname", {
      episodeNumber,
      preferredServer,
      aniflixMatch,
    });
    return null;
  }

  // Hindi preference order: Igris -> Tank -> Tusk.
  const PRIORITY_ORDER = ["Filemoon", "Cloudio", "RpmShare"];

  // Put preferred server first if specified
  let orderedCnames = [...availableCnames];
  if (preferredServer) {
    const isPreferred = (cn) => {
      const canonical = getCanonicalName(cn);
      if (canonical.toLowerCase() === preferredServer.toLowerCase())
        return true;
      if (cn.toLowerCase() === preferredServer.toLowerCase()) return true;
      return false;
    };
    orderedCnames = orderedCnames.filter((cn) => isPreferred(cn));
  } else {
    orderedCnames.sort((a, b) => {
      const ai = PRIORITY_ORDER.findIndex(
        (p) => p.toLowerCase() === getCanonicalName(a).toLowerCase(),
      );
      const bi = PRIORITY_ORDER.findIndex(
        (p) => p.toLowerCase() === getCanonicalName(b).toLowerCase(),
      );
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
  }

  logSourceDebug("getAniflixSource.start", {
    episodeNumber,
    preferredServer,
    orderedCnames,
    availableServers: servers,
  });

  for (const cn of orderedCnames) {
    const folderId =
      serverMap?.[cn] ||
      serverMap?.[getCanonicalName(cn)] ||
      (Array.isArray(cid) ? cid[legacyCnames.indexOf(cn)] : null);
    if (!folderId) {
      logSourceDebug("getAniflixSource.missingFolder", {
        cname: cn,
        canonicalName: getCanonicalName(cn),
        episodeNumber,
      });
      continue;
    }

    try {
      const episodeEntry = await getAniflixEpisodeEntry(
        cn,
        folderId,
        episodeNumber,
      );
      if (episodeEntry) {
        const canonicalName = getCanonicalName(cn);
        const embedUrl = episodeEntry?.embedUrl || null;
        const fileCode = episodeEntry?.file_code || null;
        logSourceDebug("getAniflixSource.entry", {
          cname: cn,
          canonicalName,
          folderId,
          episodeNumber,
          fileCode,
          embedUrl,
        });

        if (canonicalName === "RpmShare") {
          const rpmResult = await resolveRpmShareSource({
            fileCode: preferredFileCode || fileCode,
            embedUrl: preferredServerLink || embedUrl,
            canonicalName,
          });
          if (rpmResult) {
            return rpmResult;
          }
          continue;
        }

        // Try direct stream extraction if an extractor exists for the server
        const extractorName = getExtractorName(cn);
        const extractor = ExtractorFactory.getExtractor(extractorName);
        if (extractor && embedUrl) {
          try {
            logSourceDebug("getAniflixSource.extracting", {
              canonicalName,
              embedUrl,
            });
            
            let extracted = null;
            try {
              const secret = process.env.ANIME_EPISODE_API_SECRET || process.env.EPISODE_API_SECRET || "";
              const extractorUrl = buildInternalExtractorUrl(embedUrl, canonicalName);
              console.log(`[Aniflix-Direct] Fetching from API: ${extractorUrl}`);
              const apiRes = await fetch(extractorUrl, {
                headers: {
                  "x-aniflix-secret": secret,
                },
                next: { revalidate: 600 }
              });
              if (apiRes.ok) {
                const resJson = await apiRes.json();
                if (resJson && resJson.success) {
                  extracted = resJson;
                }
              }
            } catch (apiErr) {
              console.error(`[Aniflix-Direct] API fetch failed, falling back to direct extraction:`, apiErr);
            }

            if (!extracted) {
              extracted = await extractor.extract(embedUrl);
            }

            if (extracted && extracted.streamUrl) {
              const playlistReferer = extracted.headers?.Referer || extracted.headers?.referer || embedUrl || null;
              const protectedUrl = await buildProtectedMediaUrl(extracted.streamUrl, playlistReferer, null, extracted.headers);
              
              const sources = [{
                file: protectedUrl,
                url: protectedUrl,
                link: protectedUrl,
                streamUrl: protectedUrl,
                directUrl: extracted.streamUrl,
                rawUrl: extracted.streamUrl,
                referer: playlistReferer,
                embed: embedUrl,
                serverLink: embedUrl,
                directDownload: null,
                resolution: "auto",
                quality: "auto",
                type: extracted.isM3U8 ? "hls" : "auto",
                isM3U8: extracted.isM3U8,
                isDub: true,
              }];

              const subtitles = await Promise.all(
                (extracted.subtitles || []).map(async (s) => {
                  const proxiedUrl = s.url
                    ? await buildProtectedMediaUrl(s.url, playlistReferer, null, extracted.headers)
                    : null;
                  return {
                    file: proxiedUrl,
                    url: proxiedUrl,
                    directUrl: s.url || null,
                    label: s.lang || "Unknown",
                    kind: "captions",
                  };
                })
              );

              logSourceDebug("getAniflixSource.extractorResolved", {
                episodeNumber,
                serverName: canonicalName,
                streamUrl: extracted.streamUrl,
              });

              return {
                type: "aniflix-direct",
                serverName: canonicalName,
                sources,
                subtitles: subtitles.filter((track) => track?.file || track?.url),
                thumbnails: extracted.spritesheet
                  ? [
                      {
                        kind: "thumbnails",
                        file: await buildProtectedMediaUrl(extracted.spritesheet, playlistReferer, null, extracted.headers),
                        url: await buildProtectedMediaUrl(extracted.spritesheet, playlistReferer, null, extracted.headers),
                        directUrl: extracted.spritesheet,
                        label: "Thumbnails",
                      },
                    ]
                  : [],
                thumbnail: extracted.spritesheet
                  ? await buildProtectedMediaUrl(extracted.spritesheet, playlistReferer, null, extracted.headers)
                  : null,
                poster: null,
                downloads: [],
                skipTimes: {
                  intro: extracted.skipIntro || null,
                  outro: extracted.skipOutro || null,
                },
              };
            }
          } catch (extErr) {
            console.error(
              `[AniflixSource] Extractor failed for ${canonicalName} ep${episodeNumber}:`,
              extErr.message,
            );
            // Graceful fallback: continue and let it resolve as iframe embed
          }
        }

        logSourceDebug("getAniflixSource.iframeResolved", {
          episodeNumber,
          serverName: canonicalName,
          embedUrl,
        });
        return {
          type: "aniflix",
          embedUrl: embedUrl,
          serverName: canonicalName,
        };
      }
    } catch (err) {
      console.error(
        `[AniflixSource] ${cn} ep${episodeNumber} failed:`,
        err.message,
      );
      logSourceDebug("getAniflixSource.failure", {
        cname: cn,
        canonicalName: getCanonicalName(cn),
        folderId,
        episodeNumber,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  logSourceDebug("getAniflixSource.exhausted", {
    episodeNumber,
    preferredServer,
  });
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
    const playUrl = result?.src || result?.downloadUrl || null;
    if (!playUrl) return null;

    // Apply proxy if configured
    const src = await buildProtectedMediaUrl(playUrl, result.embed || null);
    const downloadUrl = result?.downloadUrl || playUrl;

    return {
      type: "animepahe",
      src,
      rawSrc: null,
      downloadUrl: downloadUrl
        ? await buildProtectedMediaUrl(downloadUrl, result.embed || null)
        : null,
      resolution: result.resolution || "720",
      isDub: result.isDub ?? false,
      isM3U8: result.isM3U8 ?? /\.m3u8($|\?)/i.test(String(playUrl || "")),
      serverName: "AnimePahe",
    };
  } catch (e) {
    console.error("[getAnimePaheSource] error:", e.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Bellion / AnimeKai source fetching
// ---------------------------------------------------------------------------

export async function getBellionSources(
  episodeId,
  category = "sub",
  excludeLinkIds = [],
) {
  if (!episodeId) return null;
  console.log("[Bellion] resolve request", {
    episodeId,
    category,
    excludeLinkIds,
  });
  logSourceDebug("getBellionSources.start", {
    episodeId,
    category,
    excludeLinkIds,
  });

  const cacheCategory = category === "dub" ? "animekai-dub" : "animekai-sub";
  const cached = getCachedSource(episodeId, cacheCategory, "default");
  if (
    cached &&
    (!excludeLinkIds?.length ||
      !cached?._animeKaiLinkId ||
      !excludeLinkIds.includes(cached._animeKaiLinkId))
  ) {
    logSourceDebug("getBellionSources.cacheHit", {
      episodeId,
      category,
      linkId: cached?._animeKaiLinkId || null,
      sourceCount: cached?.sources?.length || 0,
    });
    logBellionPlaybackUrls(`${category}-cached`, cached);
    return cached;
  }

  const typesToTry = category === "dub" ? ["dub"] : ["softsub", "hardsub"];

  for (const type of typesToTry) {
    try {
      logSourceDebug("getBellionSources.tryType", {
        episodeId,
        category,
        type,
        excludeLinkIds,
      });
      const streamData = await fetchAnimeKaiStreams(episodeId, type);
      const playableResults = (streamData?.results || []).filter(
        (result) =>
          Array.isArray(result?.sources) &&
          result.sources.length > 0 &&
          !excludeLinkIds.includes(result?.link_id),
      );
      const firstPlayable = playableResults[0] || null;
      if (!firstPlayable) {
        logSourceDebug("getBellionSources.noPlayableResults", {
          episodeId,
          category,
          type,
          resultCount: streamData?.results?.length || 0,
        });
        continue;
      }

      const iframeUrl = firstPlayable?.iframe || null;
      const embedUrl = firstPlayable?.embed_url || iframeUrl || null;
      const isDub = streamData?.isDub === true || type === "dub";
      const sources = (
        await Promise.all(
          (firstPlayable.sources || []).map(async (source) => {
            const rawUrl = source?.url || source?.file || null;
            if (!rawUrl) return null;
            const proxiedUrl = await buildProtectedMediaUrl(rawUrl, embedUrl);
            const resolution =
              source?.resolution || source?.quality || source?.label || null;

            return {
              ...source,
              file: proxiedUrl,
              url: proxiedUrl,
              link: proxiedUrl,
              streamUrl: proxiedUrl,
              directUrl: rawUrl,
              rawUrl,
              referer: embedUrl,
              resolution,
              quality: resolution,
              isDub,
              type:
                source?.type ||
                (String(rawUrl).includes(".m3u8") ? "hls" : "auto"),
              isM3U8:
                source?.isM3U8 === true || String(rawUrl).includes(".m3u8"),
            };
          }),
        )
      ).filter((source) => source?.url);
      if (!sources.length) continue;

      const tracks = (
        await Promise.all(
          (firstPlayable.tracks || firstPlayable.subtitles || []).map(
            async (track) => {
              const rawUrl = track?.url || track?.file || null;
              if (!rawUrl) return null;
              const proxiedUrl = await buildProtectedMediaUrl(rawUrl, embedUrl);

              return {
                kind: track?.kind || "subtitles",
                src: proxiedUrl,
                file: proxiedUrl,
                url: proxiedUrl,
                directUrl: rawUrl,
                label: track?.label || track?.lang || "",
                lang: track?.lang || track?.label || "",
                srcLang: track?.srcLang || track?.srclang || null,
                srclang: track?.srcLang || track?.srclang || null,
                default:
                  (track?.label || track?.lang || "").toLowerCase() ===
                  "english",
              };
            },
          ),
        )
      ).filter((track) => track?.file);

      const subtitles = tracks.filter((track) => track.kind !== "thumbnails");
      const thumbnails = tracks.filter((track) => track.kind === "thumbnails");
      const rawDownloadUrl = firstPlayable?.download || null;
      const downloadUrl = rawDownloadUrl
        ? await buildProtectedMediaUrl(rawDownloadUrl, embedUrl)
        : null;
      const skip = {
        intro: streamData?.intro || null,
        outro: streamData?.outro || null,
      };

      const normalized = {
        provider: "Bellion",
        serverName: "Bellion",
        stream_provider: "animekai",
        isDub,
        embed: embedUrl,
        embed_url: embedUrl,
        sources,
        tracks,
        subtitles,
        thumbnails,
        download: downloadUrl,
        downloadUrl,
        directDownload: rawDownloadUrl || null,
        proxiedDownloadUrl: downloadUrl,
        proxy: true,
        _animeKaiLinkId: firstPlayable?.link_id || null,
        _animeKaiServerId: firstPlayable?.server_id || null,
        _animeKaiEpisodeId: firstPlayable?.episode_id || null,
        _animeKaiServerName: firstPlayable?.name || null,
        _animeKaiFallbackLinks: playableResults
          .slice(1)
          .map((result) => result?.link_id)
          .filter(Boolean),
        downloads: downloadUrl
          ? [
              {
                name: firstPlayable?.name || "Bellion Download",
                download: downloadUrl,
                link: downloadUrl,
                streamUrl: null,
                mp4: null,
                proxiedDownload: downloadUrl,
                directDownload: rawDownloadUrl || null,
                embed: embedUrl || null,
                isDub,
                resolution:
                  sources[0]?.resolution || sources[0]?.quality || null,
                type: "download",
              },
            ]
          : [],
        intro: skip.intro,
        outro: skip.outro,
        skip,
      };

      logSourceDebug("getBellionSources.resolved", {
        episodeId,
        category,
        type,
        linkId: normalized._animeKaiLinkId,
        fallbackLinks: normalized._animeKaiFallbackLinks,
        sourceCount: normalized.sources.length,
        subtitleCount: normalized.subtitles.length,
        thumbnailCount: normalized.thumbnails.length,
        download: normalized.download || null,
      });
      logBellionPlaybackUrls(`${category}-active`, normalized);
      setCachedSource(episodeId, cacheCategory, "default", normalized);
      return normalized;
    } catch (error) {
      logSourceDebug("getBellionSources.failure", {
        episodeId,
        category,
        type,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
  }

  logSourceDebug("getBellionSources.exhausted", {
    episodeId,
    category,
    excludeLinkIds,
  });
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
 * @param {string[]} [params.excludeBellionLinkIds]  AnimeKai link_ids to skip (server failover)
 *
 * @returns {Promise<{type: 'zoro'|'aniflix'|'aniflix-direct'|'animepahe', data: object|{embedUrl: string}|null, serverName: string}|null>}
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
  excludeBellionLinkIds = [],
  preferredAniflixFileCode = null,
  preferredAniflixServerLink = null,
  preferredDesiDubDid = null,
}) {
  const isHindi = language === "hindi";
  const normalizedServerName = normalizeServerName(server);
  const isAnimePaheServer = normalizedServerName === "AnimePahe";
  const isZoroServer = isAnikaiServerName(server);
  const aniflixContext =
    aniflixMatch || preferredAniflixFileCode || preferredAniflixServerLink
      ? {
          ...(aniflixMatch || {}),
          servers:
            aniflixMatch?.servers || (server ? { [server]: "__direct__" } : {}),
          preferredFileCode:
            preferredAniflixFileCode || aniflixMatch?.preferredFileCode || null,
          preferredServerLink:
            preferredAniflixServerLink ||
            aniflixMatch?.preferredServerLink ||
            null,
        }
      : null;
  logSourceDebug("resolveSource.start", {
    zoroEpisodeId,
    episodeNumber,
    language,
    server,
    quality,
    titles,
    excludeZoroKeys,
    excludeBellionLinkIds,
    preferredAniflixFileCode,
    preferredAniflixServerLink,
    preferredDesiDubDid,
  });

  const isAniflixServer = resolveAniflixServerConfig(server) !== null || isDesiDubServerName(server);

  // ── Animetsu Path ──────────────────────────────────────────────────────────
  if (!isHindi && !isAniflixServer) {
    const { animetsuService, fetchWithAnimetsuFallback } = require('@/lib/animetsuService');
    const fallbackLegacyFetcher = async () => null; // We handle legacy fallback below instead
    const animetsuDataResult = await fetchWithAnimetsuFallback(
      (signal) => animetsuService.getWatch(
        aniflixMatch?.anilist_id || aniflixMatch?.id || preferredAniflixFileCode || zoroEpisodeId, // We need to supply Animetsu ID
        episodeNumber,
        server || 'pahe',
        language === 'english' ? 'dub' : 'sub',
        signal
      ),
      fallbackLegacyFetcher
    );

    if (animetsuDataResult.source === 'animetsu' && animetsuDataResult.data?.sources?.length) {
      const data = animetsuDataResult.data;
      return {
        type: "animetsu",
        src: data.sources[0].proxy_url,
        isM3U8: data.sources[0].isM3U8 ?? true,
        subtitles: data.subtitles,
        serverName: server || "pahe",
      };
    }
  }

  // ── A. AnimePahe (Beru) path ───────────────────────────────────────
  if (isAnimePaheServer) {
    const result = await getAnimePaheSource(titles, episodeNumber);
    if (result) return result;
    // fallthrough to Zoro
  }

  // ── B. Hindi/Aniflix path: user wants Hindi dub or Aniflix servers ─────────
  if ((isHindi || isAniflixServer) && !isZoroServer && !isAnimePaheServer) {
    if (preferredDesiDubDid || isDesiDubServerName(server)) {
      const desidubResult = await getDesiDubSource(preferredDesiDubDid, server);
      if (desidubResult) return desidubResult;
    }

    const result = await getAniflixSource(
      aniflixContext,
      episodeNumber,
      server,
    );
    if (result) {
      logSourceDebug("resolveSource.aniflixResolved", {
        episodeNumber,
        server,
        resultType: result.type,
        resultServerName: result.serverName,
      });
      return result;
    }

    // Aniflix fallback order: Igris -> Tank -> Tusk
    if (isHindi) {
      const fallbackServers = ["Filemoon", "Cloudio", "RpmShare"].filter(
        (s) => s !== server,
      );
      for (const fb of fallbackServers) {
        const fbResult = await getAniflixSource(
          aniflixContext,
          episodeNumber,
          fb,
        );
        if (fbResult) {
          logSourceDebug("resolveSource.hindiFallbackResolved", {
            episodeNumber,
            requestedServer: server,
            fallbackServer: fb,
            resultType: fbResult.type,
          });
          return fbResult;
        }
      }
    }

    // Hindi completely failed — fall through to Zoro sub
    console.warn(
      `[Source] Aniflix/Hindi exhausted ep${episodeNumber}, trying Zoro sub`,
    );
  }

  // ── C. English / Zoro path ─────────────────────────────────────────────────
  if (zoroEpisodeId) {
    const zoroCategory = isHindi
      ? "dub"
      : language === "english"
        ? "dub"
        : "sub";
    const bellionData = await getBellionSources(
      zoroEpisodeId,
      zoroCategory,
      excludeBellionLinkIds,
    );
    if (bellionData?.sources?.length) {
      logSourceDebug("resolveSource.bellionResolved", {
        zoroEpisodeId,
        zoroCategory,
        linkId: bellionData?._animeKaiLinkId || null,
        fallbackLinks: bellionData?._animeKaiFallbackLinks || [],
      });
      return { type: "zoro", data: bellionData, serverName: "Bellion" };
    }

    console.warn("[Source] Bellion unavailable", {
      zoroEpisodeId,
      zoroCategory,
      language,
      server,
      excludeBellionLinkIds,
    });

    const data = await getZoroSources(
      zoroEpisodeId,
      zoroCategory,
      quality,
      null,
      excludeZoroKeys,
    );
    if (data) {
      return { type: "zoro", data, serverName: "Zoro" };
    }
  }

  if (!isZoroServer && !isAnimePaheServer) {
    const result = await getAnimePaheSource(titles, episodeNumber);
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
export async function getAnimeSources(
  id,
  provider,
  epid,
  epnum,
  subtype,
  server,
  apiServerUrl,
) {
  try {
    const bellionCategory = subtype === "dub" ? "dub" : "sub";
    const bellionData = await getBellionSources(epid, bellionCategory);
    if (bellionData?.sources?.length) {
      return bellionData;
    }
    return await getZoroSources(epid, subtype, server || "hd-2", apiServerUrl);
  } catch (error) {
    console.error("[getAnimeSources legacy]", error);
    return null;
  }
}
