import "server-only";

import { redis } from "@/lib/rediscache";
import {
  ANIFLIX_SERVER_CONFIGS,
  resolveAniflixServerConfig,
  buildAniflixApiUrl,
  buildAniflixEmbedUrl,
} from "./serverRuntimeConfig";

const MAX_PAGES = parseInt(process.env.MAX_FETCH_PAGES || "3", 10);
const ANIFLIX_FETCH_TIMEOUT_MS = parseInt(process.env.ANIFLIX_FETCH_TIMEOUT_MS || "8000", 10);
const ANIFLIX_FETCH_RETRIES = parseInt(process.env.ANIFLIX_FETCH_RETRIES || "2", 10);

async function fetchAniflixJson(apiUrl) {
  for (let attempt = 0; attempt <= ANIFLIX_FETCH_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANIFLIX_FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(apiUrl, {
        next: { revalidate: 300 },
        signal: controller.signal,
        headers: {
          Accept: "application/json,text/plain;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
          "Cache-Control": "no-cache",
          "User-Agent": "Mozilla/5.0 (compatible; AniflixEdgeClient/1.0)",
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          console.warn(`[AniflixEpisodeFetcher] 404 Not Found (handled gracefully) | URL: ${apiUrl}`);
          return { files: [] };
        }
        console.error(`[AniflixEpisodeFetcher] FETCH_ERROR: ${response.status} ${response.statusText} | URL: ${apiUrl}`);
        throw new Error(`HTTP ${response.status}`);
      }

      const json = await response.json();
      console.log(`[AniflixEpisodeFetcher] FETCH_SUCCESS: ${response.status} | URL: ${apiUrl}`);
      return json;
    } catch (error) {
      if (attempt === ANIFLIX_FETCH_RETRIES) {
        console.error(`[AniflixEpisodeFetcher] FETCH_FATAL: ${error.message} | URL: ${apiUrl}`);
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function extractEpisodeNumber(title) {
  let match = title.match(/^(\d{1,4})\s*[-–]/);
  if (match) return parseInt(match[1], 10);
  match = title.match(/\bEP\s*(\d{1,4})\b/i);
  if (match) return parseInt(match[1], 10);
  match = title.match(/S\d+E(\d+)/i);
  if (match) return parseInt(match[1], 10);
  match = title.match(/(?:^|\D)(\d{1,4})(?:\D|$)/);
  if (match) return parseInt(match[1], 10);
  return 1;
}

function extractFileCode(raw) {
  if (!raw) return "";
  let code = raw;
  if (raw.includes("/e/")) code = raw.split("/e/")[1].split("/")[0].split("?")[0];
  else if (raw.includes("/d/")) code = raw.split("/d/")[1].split("/")[0].split("?")[0];
  else code = raw.replace(/^.*\//, "").split("?")[0].split(".")[0];
  return code;
}

export async function fetchAniflixEpisodes(cname, folderId) {
  const config = resolveAniflixServerConfig(cname);
  if (!config) {
    console.warn(`[AniflixFetcher] Unknown server: ${cname}`);
    return [];
  }

  const cacheKey = `aniflix:eps:${cname}:${folderId}`;
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch {}
  }

  const allFiles = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const apiUrl = buildAniflixApiUrl(config, folderId, page);
    try {
      const data = await fetchAniflixJson(apiUrl);
      const files = data?.result?.files || data?.files || data?.data?.files || [];
      if (!files.length) break;
      allFiles.push(...files);
    } catch (err) {
      console.error(`[AniflixFetcher] Page ${page} fetch error:`, err.message);
      break;
    }
  }

  const episodes = allFiles
    .map((file) => {
      const rawCode = file.file_code || file.link || file.url || "";
      const fileCode = extractFileCode(rawCode);
      return {
        episodeNumber: extractEpisodeNumber(file.title || ""),
        title: file.title || "",
        file_code: fileCode,
        thumbnail: file.thumbnail || file.splash_img || "",
        embedUrl: buildAniflixEmbedUrl(config, fileCode),
        serverName: config.name,
      };
    })
    .sort((a, b) => a.episodeNumber - b.episodeNumber);

  const seen = new Set();
  const unique = episodes.filter((episode) => {
    if (seen.has(episode.episodeNumber)) return false;
    seen.add(episode.episodeNumber);
    return true;
  });

  const cacheTtl = parseInt(process.env.EPISODES_CACHE_TIME || "300", 10);
  if (redis) {
    try {
      await redis.set(cacheKey, JSON.stringify(unique), "EX", cacheTtl);
    } catch {}
  }

  return unique;
}

export async function getAniflixEpisodeEmbed(cname, folderId, episodeNumber) {
  const episodes = await fetchAniflixEpisodes(cname, folderId);
  if (!episodes.length) return null;

  const directMatch = episodes.find((episode) => episode.episodeNumber === episodeNumber);
  if (directMatch?.embedUrl) return directMatch.embedUrl;

  const sorted = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
  const byPosition = sorted[episodeNumber - 1];
  if (byPosition?.embedUrl) return byPosition.embedUrl;

  return null;
}

export async function getAniflixEpisodeEntry(cname, folderId, episodeNumber) {
  const episodes = await fetchAniflixEpisodes(cname, folderId);
  if (!episodes.length) return null;

  const directMatch = episodes.find((episode) => episode.episodeNumber === episodeNumber);
  if (directMatch) return directMatch;

  const sorted = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
  return sorted[episodeNumber - 1] || null;
}

export async function fetchCloudioEpisodes(folderId) {
  const config = ANIFLIX_SERVER_CONFIGS.Cloudio;
  const cacheKey = `aniflix:eps:Cloudio:${folderId}`;

  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch {}
  }

  const apiUrl = config.apiUrlTemplate.replace("{FOLDER_ID}", folderId);
  try {
    console.log(`[AniflixFetcher] Fetching Cloudio episodes from:`, apiUrl);
    const data = await fetchAniflixJson(apiUrl);
    console.log(
      `[AniflixFetcher] Cloudio episodes fetch success. Returned files count:`,
      data?.result?.files?.length || 0,
    );
    const files = data?.result?.files || [];
    if (!files.length) return [];

    const episodes = files
      .map((file) => {
        const rawCode = file.file_code || file.link || file.url || "";
        const fileCode = extractFileCode(rawCode);
        return {
          episodeNumber: extractEpisodeNumber(file.title || ""),
          title: file.title || "",
          file_code: fileCode,
          thumbnail: file.thumbnail || file.splash_img || "",
          embedUrl: buildAniflixEmbedUrl(config, fileCode),
          serverName: config.name,
        };
      })
      .sort((a, b) => a.episodeNumber - b.episodeNumber);

    const seen = new Set();
    const unique = episodes.filter((episode) => {
      if (seen.has(episode.episodeNumber)) return false;
      seen.add(episode.episodeNumber);
      return true;
    });

    const cacheTtl = parseInt(process.env.EPISODES_CACHE_TIME || "300", 10);
    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(unique), "EX", cacheTtl);
      } catch {}
    }

    return unique;
  } catch (err) {
    console.error("[AniflixFetcher] Cloudio fetchEpisodes error:", err.message);
    return [];
  }
}
