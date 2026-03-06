"use server";
import { CombineEpisodeMeta } from "@/utils/EpisodeFunctions";
import { redis } from "@/lib/rediscache";
import { getLoadBalancedServer, recordServerRequest, getServers } from "@/utils/serverConfig";
import { findAniflixMatchByAnilistId, fetchAniflixEpisodes } from "@/utils/aniflixFetcher";

async function fetchWithTracking(url, serverName) {
  const startTime = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(url, { 
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    const responseTime = Date.now() - startTime;
    
    if (!resp.ok) {
      recordServerRequest(serverName, responseTime, false);
      return { success: false, data: null, responseTime };
    }
    
    const jsonResponse = await resp.json();
    const success = jsonResponse.success !== false;
    recordServerRequest(serverName, responseTime, success);
    
    return { success, data: jsonResponse, responseTime };
  } catch (error) {
    clearTimeout(timeoutId);
    const responseTime = Date.now() - startTime;
    recordServerRequest(serverName, responseTime, false);
    return { success: false, data: null, responseTime };
  }
}

/**
 * Fetches episode metadata from AniZip (for images and titles)
 * @param {string} anilistId - AniList ID
 */
export async function fetchAnizipData(anilistId) {
  const url = `https://api.ani.zip/mappings?anilist_id=${anilistId}`;

  try {
    const resp = await fetch(url);
    const jsonResponse = await resp.json();

    return jsonResponse.episodes ? Object.values(jsonResponse.episodes) : [];
  } catch (err) {
    return [];
  }
}

/**
 * Searches for Zoro slug using anime title and additional parameters for better matching
 */
export async function searchZoroSlug(title, extraParams = {}, apiServerUrl) {
  let selectedServer;
  let baseUrl;
  
  if (apiServerUrl) {
    baseUrl = apiServerUrl;
    const servers = getServers();
    selectedServer = servers.find(s => s.url === apiServerUrl) || { name: 'custom', url: apiServerUrl };
  } else {
    selectedServer = getLoadBalancedServer();
    baseUrl = selectedServer.url;
  }
  
  let url = `${baseUrl}/api/v2/hianime/search?q=${encodeURIComponent(title)}&page=1`;

  if (extraParams.type) url += `&type=${encodeURIComponent(extraParams.type.toLowerCase())}`;
  if (extraParams.status) {
    const statusMap = {
      'FINISHED': 'finished',
      'RELEASING': 'currently_airing',
      'NOT_YET_RELEASED': 'not_yet_aired'
    };
    const mappedStatus = statusMap[extraParams.status] || extraParams.status.toLowerCase();
    url += `&status=${encodeURIComponent(mappedStatus)}`;
  }
  if (extraParams.season) url += `&season=${encodeURIComponent(extraParams.season.toLowerCase())}`;

  console.log(`[ZORO SEARCH URL]: ${url}`);

  const result = await fetchWithTracking(url, selectedServer.name);
  
  if (result.success && result.data?.success && result.data?.data) {
    const { animes, mostPopularAnimes } = result.data.data;
    
    // If we have search results, we should ONLY look at search results
    // mostPopularAnimes often contains irrelevant trending shows
    const allAnimes = (animes && animes.length > 0) 
      ? animes.map(a => ({ ...a, isSearchResult: true }))
      : (mostPopularAnimes || []).map(a => ({ ...a, isSearchResult: false }));
    
    if (allAnimes.length === 0) return null;

      const normalizedTitle = title.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const targetType = extraParams.type?.toUpperCase() || 'TV';
      const queryWords = title.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(w => w.length > 1);
      
      const scoredAnimes = allAnimes.map(anime => {
        let score = 0;
        const rawName = anime.name || '';
        const rawJname = anime.jname || '';
        const animeName = rawName.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const animeJname = rawJname.toUpperCase().replace(/[^A-Z0-9]/g, '');
        
        // 1. Exact or simple inclusion match
        if (animeName === normalizedTitle || animeJname === normalizedTitle) {
          score += 100;
        } else if (animeName.includes(normalizedTitle) || animeJname.includes(normalizedTitle) || normalizedTitle.includes(animeName)) {
          score += 50;
        }

        // 2. Word overlap scoring (Handles "Season X" in middle, etc.)
        const animeWords = rawName.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(w => w.length > 1);
        const jnameWords = rawJname.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(w => w.length > 1);
        
        const nameOverlap = queryWords.filter(w => animeWords.includes(w)).length;
        const jnameOverlap = queryWords.filter(w => jnameWords.includes(w)).length;
        const maxOverlap = Math.max(nameOverlap, jnameOverlap);
        
        if (queryWords.length > 0) {
          const overlapRatio = maxOverlap / queryWords.length;
          score += overlapRatio * 100;
        }

        // 3. Penalty for seasonal/type mismatches IF we have some match
        if (score > 0) {
          if (animeName.includes('SEASON') && !normalizedTitle.includes('SEASON')) score -= 20;
          if (animeName.includes('2ND') && !normalizedTitle.includes('2ND')) score -= 20;
          if (animeName.includes('MOVIE') && !normalizedTitle.includes('MOVIE')) score -= 30;
        }
        
        // 4. Type bonus
        if (anime.type?.toUpperCase() === targetType) {
          score += 30;
        } else if (anime.type?.toUpperCase() === 'TV') {
          score += 20;
        }
        
        // 5. Results source priority (Avoid Zoro's trending injection if no title match)
        if (anime.isSearchResult) {
          if (maxOverlap > 0 || score > 40) {
            score += 50;
          } else {
            score -= 100; // Heavily penalize irrelevant trending results injected by Zoro
          }
        } else {
          score -= 80; // Penalty for most popular fallback
        }
        
        // 6. Length difference penalty
        const lengthDiff = Math.abs(animeName.length - normalizedTitle.length);
        score -= (lengthDiff * 1.5); 

        // 7. Episode count slight bonus (Prefer actual shows over OVAs/Specials if tied)
        const subEps = anime.episodes?.sub || 0;
        const dubEps = anime.episodes?.dub || 0;
        const totalEps = Math.max(subEps, dubEps);
        if (totalEps > 10) score += 10;
        
        return { ...anime, matchScore: score };
      });
    
      scoredAnimes.sort((a, b) => b.matchScore - a.matchScore);
      
      // Detailed logging for debugging
      const topResults = scoredAnimes.slice(0, 3).map(a => `${a.name} (${a.matchScore.toFixed(1)})`).join(', ');
      console.log(`[ZORO MATCH] Top candidates for "${title}": ${topResults}`);
      
      if (scoredAnimes[0].matchScore < 40) {
        console.log(`[ZORO MATCH] Winner ${scoredAnimes[0].name} has low score (${scoredAnimes[0].matchScore.toFixed(1)}), skipping.`);
        return null;
      }

      console.log(`[ZORO MATCH] Picked ${scoredAnimes[0].name} (ID: ${scoredAnimes[0].id})`);
    return scoredAnimes[0].id;
  }
  
  return null;
}

/**
 * Fetches episode list from Zoro API
 */
export async function fetchEpisodes(id, title = "", extraParams = {}, apiServerUrl) {
  let finalId = id;
  let selectedServer;
  let baseUrl;
  
  if (apiServerUrl) {
    baseUrl = apiServerUrl;
    const servers = getServers();
    selectedServer = servers.find(s => s.url === apiServerUrl) || { name: 'custom', url: apiServerUrl };
  } else {
    selectedServer = getLoadBalancedServer();
    baseUrl = selectedServer.url;
  }

  if (!isNaN(id) && title) {
    const slug = await searchZoroSlug(title, extraParams, baseUrl);
    if (slug) finalId = slug;
  }

  const url = `${baseUrl}/api/v2/hianime/anime/${finalId}/episodes`;
  const result = await fetchWithTracking(url, selectedServer.name);
  
  if (result.success && result.data?.data?.episodes) {
    return result.data.data.episodes.map(ep => ({
      number: ep.number,
      id: ep.episodeId,
      title: ep.title,
      isFiller: ep.isFiller
    }));
  }
  
  return [];
}

import { fetchTMDBMetadataForRange, getTMDBAnimeInfo } from "@/utils/tmdbFallback";

/**
 * Fetches only metadata for a specific range of episodes
 */
export async function getEpisodesMetadata(animeName, tmdbId, episodeNumbers) {
  const debugLogs = {
    anime: animeName,
    tmdbId,
    episodeNumbers,
    timestamp: new Date().toISOString()
  };

  try {
    const results = await fetchTMDBMetadataForRange(animeName, episodeNumbers, debugLogs, tmdbId);
    return { success: true, metadata: results, debugLogs };
  } catch (err) {
    console.error(`[Metadata Action Error] ${animeName}:`, err.message);
    return { success: false, error: err.message, debugLogs };
  }
}

/**
 * Main function to get episodes
 */
export const getEpisodes = async (id, status, refresh = false, title = "", apiServerUrl, extraParams = {}) => {
  const debugLogs = {
    timestamp: new Date().toISOString(),
    id,
    title,
    misses: [],
    anizipAvailable: false,
    seasonMap: [],
    neededSeasons: [],
    refreshTriggered: false
  };

  // Redis cache key — stable across servers since it's content-based
  const cacheKey = `episodes:v2:${id}`;
  const cacheTTL = status ? 60 * 15 : 60 * 60 * 6; // 15min if airing, 6h if finished

  try {
    // Return cached result unless refresh is forced
    if (!refresh && redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.episodes?.length > 0) {
            return { episodes: parsed.episodes, debugLogs: { ...debugLogs, cached: true } };
          }
        }
      } catch {}
    }

    let selectedServer;
    let baseUrl;
    
    if (apiServerUrl) {
      baseUrl = apiServerUrl;
      const servers = getServers();
      selectedServer = servers.find(s => s.url === apiServerUrl) || { name: 'custom', url: apiServerUrl };
    } else {
      selectedServer = getLoadBalancedServer();
      baseUrl = selectedServer.url;
    }
    
    if (!baseUrl) throw new Error("No API server URL available");

      let finalId = id;
      let aniflixMatch = null;
      let hindiEpisodeNumbers = new Set();
      // Try to find a verified Aniflix match for this AniList ID.
      // If found, prefer ADATA's canonical name for Zoro search (more reliable than AniList title).
      let searchTitle = title;
      if (!isNaN(id) && id) {
        try {
          aniflixMatch = await findAniflixMatchByAnilistId(id);
          if (aniflixMatch?.name) {
            searchTitle = aniflixMatch.name;
            console.log(`[getEpisodes] Using ADATA canonical name for Zoro search: "${searchTitle}" (was: "${title}")`);
          }
        } catch (e) {
          // Non-critical — fall back to AniList title
        }
      }
      if (!isNaN(id) && searchTitle) {
        const slug = await searchZoroSlug(searchTitle, extraParams, baseUrl);
        if (slug) finalId = slug;
      }

      if (aniflixMatch?.servers) {
        try {
          const serverEntries = Object.entries(aniflixMatch.servers).filter(([, folderId]) => !!folderId);
          if (serverEntries.length > 0) {
            const priority = ['Cloudio', 'Aniflix', 'Filemoon', 'RpmShare'];
            const orderedEntries = serverEntries.sort(([a], [b]) => {
              const ai = priority.indexOf(a);
              const bi = priority.indexOf(b);
              const aRank = ai === -1 ? 999 : ai;
              const bRank = bi === -1 ? 999 : bi;
              return aRank - bRank;
            });

            for (const [cname, folderId] of orderedEntries) {
              let list = [];
              try {
                list = await fetchAniflixEpisodes(cname, folderId);
              } catch {
                list = [];
              }

              for (const ep of list) {
                const episodeNumber = parseInt(ep?.episodeNumber, 10);
                if (Number.isFinite(episodeNumber) && episodeNumber > 0) {
                  hindiEpisodeNumbers.add(episodeNumber);
                }
              }

              if (hindiEpisodeNumbers.size > 0) {
                break;
              }
            }
          }
        } catch {
          // Non-critical: if this fails, we fall back to total_episodes (if present)
        }
      }

      if (hindiEpisodeNumbers.size === 0) {
        const totalHindiEpisodes = parseInt(aniflixMatch?.total_episodes, 10);
        if (Number.isFinite(totalHindiEpisodes) && totalHindiEpisodes > 0) {
          for (let i = 1; i <= totalHindiEpisodes; i += 1) {
            hindiEpisodeNumbers.add(i);
          }
        }
      }

    const [zoroEpisodes, anizipData] = await Promise.all([
      fetchEpisodes(finalId, "", extraParams, baseUrl),
      fetchAnizipData(id)
    ]);

    let episodes = [];
    if (zoroEpisodes && zoroEpisodes.length > 0) {
      const zoroEpisodesWithHindi = zoroEpisodes.map((ep) => {
        const episodeNumber = parseInt(ep?.number, 10);
        return {
          ...ep,
          isHindi: Number.isFinite(episodeNumber) && hindiEpisodeNumbers.has(episodeNumber),
        };
      });
      episodes.push({
        episodes: zoroEpisodesWithHindi,
        providerId: "ZORO",
      });
    }

    // Identify TMDB ID and Season Map early
    const tmdbInfo = await getTMDBAnimeInfo(title);
    if (tmdbInfo) {
      debugLogs.tmdbId = tmdbInfo.tmdbId;
    }

    if (anizipData && anizipData.length > 0) {
      try {
        const initialRange = zoroEpisodes.slice(0, 100).map(e => e.number);
        episodes = await CombineEpisodeMeta(episodes, anizipData, title, debugLogs, initialRange, tmdbInfo?.tmdbId);
      } catch (metaErr) {
        console.error("[META MERGE ERROR]", metaErr);
      }
    }

    // Cache the result
    if (redis && episodes.length > 0) {
      try {
        await redis.set(cacheKey, JSON.stringify({ episodes }), "EX", cacheTTL);
      } catch {}
    }

    return { episodes, debugLogs };
  } catch (error) {
    console.error("[GET EPISODES FATAL ERROR]", error);
    return { episodes: [], debugLogs, error: error.message };
  }
};
