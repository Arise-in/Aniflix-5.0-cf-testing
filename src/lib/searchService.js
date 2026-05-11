/**
 * Unified Search Service for Arise
 * Uses find-my-anime.dtimur.de as primary search engine
 * Enriches results with Hindi availability from Aniflix
 */

import { lookupHasHindi, findHindiMatch } from './hindiAvailability';

const SEARCH_API_ENDPOINT = 'https://find-my-anime.dtimur.de/api';
const searchCache = new Map();

/**
 * Normalizes find-my-anime API results into Arise internal model
 */
function getBestTitle(item, query = "") {
    // User requested to use the direct title from the API
    return item.title;
}

export function normalizeSearchResults(results, hindiLookup, query = "") {
    if (!Array.isArray(results)) return [];

    return results.map(item => {
        const providerMapping = item.providerIdMapping || {};
        const anilistId = providerMapping.Anilist ? String(providerMapping.Anilist) : null;
        const malId = providerMapping.MyAnimeList ? String(providerMapping.MyAnimeList) : null;
        
        // Find Hindi match
        const match = findHindiMatch(hindiLookup, {
            id: anilistId,
            malId: malId,
            title: {
                romaji: item.title,
                english: item.title,
            }
        });

        const aniflixAid = match?.aid ? Number(match.aid) : null;
        const hasHindi = Boolean(match);

        // STRICT FILTER: External discovery MUST have an AniList ID to be considered
        if (!anilistId) return null;

        // PRIORITIZE POSTERS: Avoid proxy domains like img.ani.zip as requested
        // find-my-anime provides MAL pictures which are on cdn.myanimelist.net (allowed)
        const poster = item.picture || item.thumbnail || "";

        // Normalize year and season
        const year = item.year || null;
        const season = item.season ? item.season.toUpperCase() : null;

        const isAdult = item.tags?.some(tag => 
            ['Hentai', 'Adult', '18+'].includes(tag)
        ) || false;

        // Use arithmeticMean as standard score
        const rawScore = item.score?.arithmeticMean || 0;
        const formattedScore = rawScore ? Number(rawScore).toFixed(1) : "0";

        return {
            title: getBestTitle(item, query),
            jname: item.synonyms?.[0] || item.title,
            poster: poster,
            type: item.type || 'TV',
            status: item.status || 'FINISHED',
            episodes: item.episodes || 0,
            score: formattedScore,
            year: year,
            season: season,
            genres: [],
            tags: item.tags || [],
            studios: item.studios || [],
            anilistId,
            malId,
            hindi: hasHindi,
            aniflixAid,
            isAdult,
            description: item.description || ""
        };
    }).filter(Boolean);
}

/**
 * Normalizes Aniflix results into Arise internal model
 */
export function normalizeAniflixResults(results) {
    if (!Array.isArray(results)) return [];
    return results.map(item => {
        const anilistId = (item.anilist_id && item.anilist_id !== "N/A") ? String(item.anilist_id) : null;
        const poster = item.poster || "";

        // Detect if name is non-Latin (like Arabic in the user's screenshot)
        const isNonLatin = /[^A-Za-z0-9\s\-_:!?.&',]/.test(item.name || "");
        
        // Prefer jname if name is non-Latin and jname is Latin (usually Romaji is better than Arabic/Hindi if English is missing)
        // Ideally we want English, but Aniflix API often only has 'name' (can be any language) and 'jname' (Romaji/Native)
        let bestName = item.name;
        if (isNonLatin && item.jname && !/[^A-Za-z0-9\s\-_:!?.&',]/.test(item.jname)) {
            bestName = item.jname;
        }

        return {
            title: bestName,
            jname: item.jname,
            poster: poster,
            type: item.type || 'TV',
            status: item.status || 'FINISHED',
            episodes: item.total_episodes || 0,
            score: item.imdb_rating || 0,
            year: null,
            season: null,
            genres: [],
            tags: [],
            studios: [],
            anilistId,
            malId: null,
            hindi: true,
            aniflixAid: item.aid,
            isAdult: false,
            description: item.synopsis || ""
        };
    });
}

/**
 * Performs search against find-my-anime API and Aniflix API
 */
export async function searchAnime(query) {
    if (!query || query.trim().length === 0) return [];
    
    const normalizedQuery = normalizeQuery(query);
    if (searchCache.has(normalizedQuery)) {
        return searchCache.get(normalizedQuery);
    }

    try {
        // Parallel fetch from primary search engine and local aniflix index
        const [fmaResponse, aniflixResponse] = await Promise.all([
            fetch(`${SEARCH_API_ENDPOINT}?query=${encodeURIComponent(query)}`).then(r => r.ok ? r.json() : []),
            fetch(`/api/aniflix/search?q=${encodeURIComponent(query)}`).then(r => r.ok ? r.json() : { results: [] })
        ]);
        
        const fmaResults = Array.isArray(fmaResponse) ? fmaResponse : [];
        const aniflixResults = aniflixResponse?.results || [];

        // Store raw results in cache for consistency
        const combined = { fma: fmaResults, aniflix: aniflixResults };
        searchCache.set(normalizedQuery, combined);
        
        return combined;
    } catch (error) {
        console.error('Search fetch failed:', error);
        return { fma: [], aniflix: [] };
    }
}

/**
 * Normalizes query string for better matching
 */
export function normalizeQuery(query) {
    if (!query) return "";
    return query
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // Remove accents
        .replace(/[^\w\s]/gi, '') // Remove punctuation
        .replace(/\s+/g, ' ') // Normalize spaces
        .trim();
}
