const tmdbAnimeMap = {};

const TMDB_KEY = String(process.env.TMDB_API_KEY || "").trim();

const tmdbIdCache = {};
const tmdbShowCache = {};
const tmdbSeasonCache = {};
const failedSeasonRequests = new Map();
const failedShowRequests = new Map();

const pendingIdRequests = new Map();
const pendingShowRequests = new Map();
const pendingSeasonRequests = new Map();

const FAILURE_CACHE_TTL = 1000 * 60 * 10;

export async function getOrSearchTMDBId(animeName) {
  const seasonMatch = animeName.match(/Season\s*(\d+)/i);
  const detectedSeason = seasonMatch ? parseInt(seasonMatch[1]) : null;
  const baseName = animeName.replace(/Season\s*\d+/i, '').replace(/【|】/g, '').trim();
  const cleanName = baseName;
  
  const getFromMap = (name) => {
    const entry = Object.entries(tmdbAnimeMap).find(([key]) => key.toLowerCase() === name.toLowerCase());
    return entry ? entry[1] : null;
  };

  const mapId = getFromMap(animeName) || getFromMap(cleanName);
  if (mapId) return { id: mapId, detectedSeason };

  if (tmdbIdCache[animeName]) return { id: tmdbIdCache[animeName], detectedSeason };
  if (tmdbIdCache[cleanName]) return { id: tmdbIdCache[cleanName], detectedSeason };
  if (!TMDB_KEY) return { id: null, detectedSeason };

  if (pendingIdRequests.has(cleanName)) {
    const id = await pendingIdRequests.get(cleanName);

  if (pendingIdRequests.has(cleanName)) {
    const id = await pendingIdRequests.get(cleanName);
    return { id, detectedSeason };
  }

    const searchPromise = (async () => {
      try {
        const url = `https://api.themoviedb.org/3/search/tv?query=${encodeURIComponent(cleanName)}&include_adult=false&api_key=${TMDB_KEY}&language=en-US`;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
        const res = await fetch(url, { 
          signal: ctrl.signal,
          headers: { "User-Agent": userAgent }
        });
        clearTimeout(t);
        if (!res.ok) {
          console.error(`TMDB search error for ${animeName}: Status ${res.status} ${res.statusText}`);
          return null;
        }
      const data = await res.json();
      const tmdbId = data.results?.find(res => 
        res.original_language === 'ja' || 
        res.origin_country?.includes('JP') ||
        res.genre_ids?.includes(16)
      )?.id || data.results?.[0]?.id;

      if (tmdbId) {
        tmdbIdCache[cleanName] = tmdbId;
        return tmdbId;
      }
    } catch (err) {
      console.error(`TMDB search error for ${animeName}:`, err.message);
    } finally {
      pendingIdRequests.delete(cleanName);
    }
    return null;
  })();

  pendingIdRequests.set(cleanName, searchPromise);
  const id = await searchPromise;
  return { id, detectedSeason };
}

export async function getTMDBShowDetails(tmdbId, forceRefresh = false) {
  if (!TMDB_KEY) return null;
  if (!forceRefresh && tmdbShowCache[tmdbId]) return tmdbShowCache[tmdbId];
  
  const now = Date.now();
  if (!forceRefresh && failedShowRequests.has(tmdbId)) {
    if (now - failedShowRequests.get(tmdbId) < FAILURE_CACHE_TTL) return null;
  }

  if (pendingShowRequests.has(tmdbId)) return await pendingShowRequests.get(tmdbId);

    const showPromise = (async () => {
      try {
        const url = `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_KEY}&language=en-US`;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
        const res = await fetch(url, { 
          signal: ctrl.signal,
          headers: { "User-Agent": userAgent }
        });
        clearTimeout(t);
        if (!res.ok) throw new Error(`Status ${res.status} ${res.statusText}`);
      const data = await res.json();
      const details = {
        id: data.id,
        name: data.name,
        seasons: data.seasons || [],
        poster: data.poster_path,
        backdrop: data.backdrop_path,
        totalEpisodes: data.number_of_episodes || 0,
        totalSeasons: data.number_of_seasons || 0
      };
      tmdbShowCache[tmdbId] = details;
      return details;
    } catch (err) {
      console.error(`TMDB show info error ID ${tmdbId}:`, err.message);
      failedShowRequests.set(tmdbId, Date.now());
      return null;
    } finally {
      pendingShowRequests.delete(tmdbId);
    }
  })();

  pendingShowRequests.set(tmdbId, showPromise);
  return await showPromise;
}

export function generateTMDBSeasonMap(showDetails) {
  if (!showDetails || !showDetails.seasons) return [];
  
  const map = [];
  let cumulativeEpisodes = 0;
  
  const sortedSeasons = [...showDetails.seasons]
    .filter(s => s.season_number > 0)
    .sort((a, b) => a.season_number - b.season_number);

  for (const s of sortedSeasons) {
    const isLast = s.season_number === sortedSeasons[sortedSeasons.length - 1].season_number;
    
    // Improved count prediction
    let count = s.episode_count || 0;
    
    // If count is 0 but it's not the last season, it's a TMDB glitch
    if (count === 0 && !isLast) {
      count = 12; // Generic safe assumption for a season to keep map moving
    }
    
    const start = cumulativeEpisodes + 1;
    const end = cumulativeEpisodes + count;
    
    map.push({
      season: s.season_number,
      start,
      end: count > 0 ? end : start + 999, // Ongoing shows like One Piece
      episodeCount: count,
      isPlaceholder: count === 0
    });
    
    cumulativeEpisodes += count;
  }
  
  return map;
}

export async function getTMDBSeasonData(tmdbId, season, debugLogs = null) {
  if (!TMDB_KEY) return null;
  const cacheKey = `${tmdbId}-S${season}`;
  
  const log = (msg, color = "#ffaa00") => {
    if (debugLogs) {
      if (!debugLogs.messages) debugLogs.messages = [];
      debugLogs.messages.push(msg);
    }
  };

  if (tmdbSeasonCache[cacheKey]) {
    log(`S${season} (Cache Hit)`, "#00ff88");
    return tmdbSeasonCache[cacheKey];
  }
  
  const now = Date.now();
  if (failedSeasonRequests.has(cacheKey)) {
    if (now - failedSeasonRequests.get(cacheKey) < FAILURE_CACHE_TTL) return null;
  }

  if (pendingSeasonRequests.has(cacheKey)) return await pendingSeasonRequests.get(cacheKey);

  log(`Fetching S${season} for ID ${tmdbId}...`);

    const seasonPromise = (async () => {
      try {
        const url = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${season}?api_key=${TMDB_KEY}&language=en-US`;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
        const res = await fetch(url, { 
          signal: ctrl.signal,
          headers: { "User-Agent": userAgent }
        });
        clearTimeout(t);
        if (!res.ok) {
          log(`S${season} Fetch Failed (${res.status} ${res.statusText})`, "#ff4444");
          failedSeasonRequests.set(cacheKey, Date.now());
          return null;
        }
      const data = await res.json();
      if (!data.episodes) return null;

      log(`S${season} Received ${data.episodes.length} episodes`, "#00ff88");

      const episodeMap = {};
      data.episodes.forEach(ep => {
        episodeMap[ep.episode_number] = {
          thumbnail: ep.still_path ? `https://image.tmdb.org/t/p/w533_and_h300_bestv2${ep.still_path}` : null,
          synopsis: ep.overview || "",
          title: ep.name || "",
          rating: typeof ep.vote_average === 'number' ? ep.vote_average : null,
          airDate: ep.air_date || "",
          source: "tmdb-batch"
        };
      });
      tmdbSeasonCache[cacheKey] = episodeMap;
      return episodeMap;
    } catch (err) {
      log(`S${season} Fatal: ${err.message}`, "#ff4444");
      failedSeasonRequests.set(cacheKey, Date.now());
      return null;
    } finally {
      pendingSeasonRequests.delete(cacheKey);
    }
  })();

  pendingSeasonRequests.set(cacheKey, seasonPromise);
  return await seasonPromise;
}

export async function fetchTMDBMetadataForRange(animeName, misses, debugLogs, optionalTmdbId = null) {
  let tmdbId = optionalTmdbId;
  
  const log = (msg) => {
    if (debugLogs) {
      if (!debugLogs.messages) debugLogs.messages = [];
      debugLogs.messages.push(msg);
    }
  };

  if (!tmdbId) {
    const idInfo = await getOrSearchTMDBId(animeName);
    tmdbId = idInfo.id;
  }

  if (!tmdbId) {
    log(`No TMDB ID found for ${animeName}`);
    return {};
  }
  
  let showDetails = await getTMDBShowDetails(tmdbId);
  if (!showDetails) return {};

  let seasonMap = generateTMDBSeasonMap(showDetails);
  debugLogs.seasonMap = seasonMap;
  debugLogs.tmdbId = tmdbId;

  const missesAsObjects = misses.map(m => typeof m === 'object' ? m : { number: parseInt(m), mapping: null }).filter(m => !isNaN(m.number));
  if (missesAsObjects.length === 0) return {};

  const missesNumbers = missesAsObjects.map(m => m.number);
  const maxMiss = Math.max(...missesNumbers);
  const maxInMap = seasonMap.length > 0 ? seasonMap[seasonMap.length - 1].end : 0;
  
  log(`Processing ${missesAsObjects.length} misses (Max: ${maxMiss}, Map: ${maxInMap})`);

  if (maxMiss > maxInMap || seasonMap.length === 0) {
    log(`Refreshing map to find episodes beyond ${maxInMap}`);
    debugLogs.refreshTriggered = true;
    showDetails = await getTMDBShowDetails(tmdbId, true);
    seasonMap = generateTMDBSeasonMap(showDetails);
    debugLogs.seasonMap = seasonMap;
  }

  const results = {};
  const neededSeasons = new Set();
  
  // PASS 1: Resolve seasons from mappings or map
  for (const miss of missesAsObjects) {
    if (miss.mapping && miss.mapping.season) {
      neededSeasons.add(parseInt(miss.mapping.season));
    } else {
      const epNum = miss.number;
      const seasonEntry = seasonMap.find(s => epNum >= s.start && epNum <= s.end);
      if (seasonEntry) {
        neededSeasons.add(seasonEntry.season);
      } else {
        const prevSeasons = seasonMap.filter(s => s.start <= epNum).sort((a, b) => b.season - a.season);
        if (prevSeasons.length > 0) {
          neededSeasons.add(prevSeasons[0].season);
          neededSeasons.add(prevSeasons[0].season + 1);
        } else {
          neededSeasons.add(1);
        }
      }
    }
  }

  log(`Resolved seasons: [${Array.from(neededSeasons).join(', ')}]`);
  debugLogs.neededSeasons = Array.from(neededSeasons);

  // PASS 2: Fetch and Match
  await Promise.all(Array.from(neededSeasons).map(async (sNum) => {
    const seasonData = await getTMDBSeasonData(tmdbId, sNum, debugLogs);
    if (seasonData) {
      let matchedInSeason = 0;
      
        for (const miss of missesAsObjects) {
          if (results[miss.number.toString()]) continue; // Already filled

          let epMeta = null;

          // Try mapping match first
          if (miss.mapping && parseInt(miss.mapping.season) === sNum) {
            const relEp = parseInt(miss.mapping.episode);
            // Try as relative first, then as absolute
            epMeta = seasonData[relEp] || seasonData[relEp.toString()];
            
            // If mapping used absolute episode number (e.g. 201) but TMDB uses relative (6)
            if (!epMeta && relEp === miss.number) {
              const seasonEntry = seasonMap.find(sm => sm.season === sNum);
              if (seasonEntry) {
                const calculatedRel = miss.number - seasonEntry.start + 1;
                epMeta = seasonData[calculatedRel] || seasonData[calculatedRel.toString()];
              }
            }
            
            if (epMeta) log(`S${sNum} Mapped Match: Ep ${miss.number} -> TMDB E${relEp}`);
          }

          // Try map-based match second
          if (!epMeta) {
            const seasonEntry = seasonMap.find(sm => sm.season === sNum);
            if (seasonEntry) {
              const relativeEpNum = miss.number - seasonEntry.start + 1;
              epMeta = seasonData[relativeEpNum] || seasonData[relativeEpNum.toString()];
              
              // Fallback: Try absolute matching if TMDB somehow uses absolute numbers in this season
              if (!epMeta) {
                epMeta = seasonData[miss.number] || seasonData[miss.number.toString()];
              }
            }
          }

          // Try blind match last - Assume the episode belongs to this season if it's "close enough"
          // This helps when the map is shifted
          if (!epMeta) {
             const seasonEntry = seasonMap.find(sm => sm.season === sNum);
             const epCount = Object.keys(seasonData).length;
             
             // If we have no mapping, but we are in this season, try all possible relative positions
             // This is a bit desperate but works if the map is just slightly off
             const prevSeason = seasonMap.find(sm => sm.season === sNum - 1);
             const baseOffset = prevSeason ? prevSeason.end : 0;
             const relativeByPrevEnd = miss.number - baseOffset;
             
             if (relativeByPrevEnd > 0 && relativeByPrevEnd <= epCount) {
               epMeta = seasonData[relativeByPrevEnd] || seasonData[relativeByPrevEnd.toString()];
               if (epMeta) log(`S${sNum} Blind Match (via Prev End): Ep ${miss.number} -> TMDB E${relativeByPrevEnd}`);
             }
             
             // One last try: if the absolute episode number is within the total range of this season's count
             // but our map is completely wrong, we can't do much without more info.
          }


        if (epMeta) {
          results[miss.number.toString()] = epMeta;
          matchedInSeason++;
        }
      }
      log(`S${sNum} Total matched: ${matchedInSeason}`);
    }
  }));

  debugLogs.finalFilled = Object.keys(results).length;
  log(`Completed. Total Filled: ${debugLogs.finalFilled}`);
  return results;
}

export async function tryTMDBFallback(animeName, season, episode, preFetchedInfo = null) {
  const debugLogs = { singleFetch: true };
  const results = await fetchTMDBMetadataForRange(animeName, [episode], debugLogs);
  return results[episode.toString()] || null;
}

export async function getTMDBAnimeInfo(animeName) {
  const idInfo = await getOrSearchTMDBId(animeName);
  if (!idInfo.id) return null;
  const showDetails = await getTMDBShowDetails(idInfo.id);
  if (!showDetails) return null;
  return {
    tmdbId: idInfo.id,
    detectedSeason: idInfo.detectedSeason,
    showDetails
  };
}
