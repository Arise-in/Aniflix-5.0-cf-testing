/**
 * Unified Search Service for Arise
 * Fallback Chain: AniList -> Jikan -> FindMyAnime
 */

import { lookupHasHindi, findHindiMatch } from './hindiAvailability';

const SEARCH_API_ENDPOINT = 'https://find-my-anime.dtimur.de/api';
const searchCache = new Map();

const getAnilistUrl = () => {
    if (typeof window !== "undefined") {
        const host = window.location.host || "";
        if (host.includes("arise.aniflix.uno") || host.includes("localhost") || host.includes("127.0.0.1")) {
            return "https://graphql.anilist.co";
        }
    }
    return "/api/anilist/proxy";
};

const fetchAniList = async (query, variables) => {
    const executeFetch = async (targetUrl) => {
        const isGet = targetUrl.startsWith("http") && targetUrl.includes("arise.aniflix.uno");
        const fetchUrl = isGet
            ? `${targetUrl}?query=${encodeURIComponent(query)}&variables=${encodeURIComponent(JSON.stringify(variables || {}))}`
            : targetUrl;

        return await fetch(fetchUrl, {
            method: isGet ? 'GET' : 'POST',
            headers: {
                Accept: 'application/json',
                ...(!isGet && { 'Content-Type': 'application/json' }),
            },
            ...(!isGet && { body: JSON.stringify({ query, variables }) })
        });
    };

    const primaryUrl = getAnilistUrl();
    let response = null;
    let success = false;
    let data = null;

    try {
        response = await executeFetch(primaryUrl);
        if (response.ok) {
            data = await response.json();
            if (!data?.errors || data.errors.length === 0) {
                success = true;
            }
        }
    } catch (e) {
        console.warn("[AniList searchService] Primary fetch failed:", e.message);
    }

    if (!success && primaryUrl === "https://graphql.anilist.co") {
        try {
            response = await executeFetch("/api/anilist/proxy");
            if (response.ok) {
                data = await response.json();
                if (!data?.errors || data.errors.length === 0) {
                    success = true;
                }
            }
        } catch (e) {
            console.warn("[AniList searchService] Local proxy fallback failed:", e.message);
        }
    }

    if (!success) {
        const host = typeof window !== "undefined" ? window.location.host || "" : "";
        if (!host.includes("arise.aniflix.uno")) {
            try {
                response = await executeFetch("https://arise.aniflix.uno/api/anilist/proxy");
                if (response.ok) {
                    data = await response.json();
                    if (!data?.errors || data.errors.length === 0) {
                        success = true;
                    }
                }
            } catch (e) {
                console.warn("[AniList searchService] Centralized proxy fallback failed:", e.message);
            }
        }
    }

    return success ? data : null;
};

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

/**
 * Executes a 3-tier fallback search
 * 1. AniList (GraphQL)
 * 2. Jikan (REST)
 * 3. FindMyAnime (REST)
 */
export async function executeSearch(query) {
    if (!query || query.trim().length === 0) return [];
    
    const normalizedQuery = normalizeQuery(query);
    if (searchCache.has(normalizedQuery)) {
        return searchCache.get(normalizedQuery);
    }

    let results = [];

    try {
        // Priority 1: AniList
        const anilistQuery = `
        query ($search: String) {
          Page(page: 1, perPage: 20) {
            media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
              id
              idMal
              title {
                romaji
                english
                native
              }
              coverImage {
                large
              }
              format
              status
              episodes
              averageScore
              seasonYear
              season
              genres
              isAdult
              description
            }
          }
        }`;
        
        const anilistData = await fetchAniList(anilistQuery, { search: query });
        if (!anilistData) {
            throw new Error("AniList fetch failed");
        }
        
        const media = anilistData?.data?.Page?.media;
        
        if (media && media.length > 0) {
            results = media.map(item => ({
                source: 'anilist',
                anilistId: String(item.id),
                malId: item.idMal ? String(item.idMal) : null,
                title: item.title.english || item.title.romaji || item.title.native,
                jname: item.title.romaji || item.title.english,
                poster: item.coverImage?.large,
                type: item.format || 'TV',
                status: item.status || 'FINISHED',
                episodes: item.episodes || 0,
                score: item.averageScore ? (item.averageScore / 10).toFixed(1) : "0",
                year: item.seasonYear,
                season: item.season,
                genres: item.genres || [],
                tags: [],
                studios: [],
                isAdult: item.isAdult,
                description: item.description || ""
            }));
            searchCache.set(normalizedQuery, results);
            return results;
        } else {
            throw new Error("AniList returned empty array");
        }
    } catch (anilistError) {
        console.warn("AniList fallback triggered:", anilistError);
        
        try {
            // Priority 2: Jikan
            const jikanRes = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(query)}`);
            if (!jikanRes.ok) {
                throw new Error(`Jikan Error: ${jikanRes.status}`);
            }
            
            const jikanData = await jikanRes.json();
            const data = jikanData?.data;
            
            if (data && data.length > 0) {
                results = data.map(item => ({
                    source: 'jikan',
                    anilistId: null, // Needs resolution
                    malId: String(item.mal_id),
                    title: item.title_english || item.title,
                    jname: item.title,
                    poster: item.images?.webp?.image_url || item.images?.jpg?.image_url,
                    type: item.type || 'TV',
                    status: item.status ? item.status.toUpperCase() : 'FINISHED',
                    episodes: item.episodes || 0,
                    score: item.score ? item.score.toFixed(1) : "0",
                    year: item.year,
                    season: item.season ? item.season.toUpperCase() : null,
                    genres: item.genres?.map(g => g.name) || [],
                    tags: [],
                    studios: item.studios?.map(s => s.name) || [],
                    isAdult: item.rating === "Rx - Hentai",
                    description: item.synopsis || ""
                }));
                searchCache.set(normalizedQuery, results);
                return results;
            } else {
                throw new Error("Jikan returned empty array");
            }
        } catch (jikanError) {
            console.warn("Jikan fallback triggered:", jikanError);
            
            try {
                // Priority 3: FindMyAnime
                const fmaRes = await fetch(`${SEARCH_API_ENDPOINT}?query=${encodeURIComponent(query)}`);
                if (fmaRes.ok) {
                    const fmaData = await fmaRes.json();
                    if (Array.isArray(fmaData) && fmaData.length > 0) {
                        results = fmaData.map(item => {
                            const providerMapping = item.providerIdMapping || {};
                            const anilistId = providerMapping.Anilist ? String(providerMapping.Anilist) : null;
                            const malId = providerMapping.MyAnimeList ? String(providerMapping.MyAnimeList) : null;
                            
                            if (!anilistId) return null;

                            return {
                                source: 'fma',
                                anilistId,
                                malId,
                                title: item.title,
                                jname: item.synonyms?.[0] || item.title,
                                poster: item.picture || item.thumbnail || "",
                                type: item.type || 'TV',
                                status: item.status || 'FINISHED',
                                episodes: item.episodes || 0,
                                score: item.score?.arithmeticMean ? Number(item.score.arithmeticMean).toFixed(1) : "0",
                                year: item.year || null,
                                season: item.season ? item.season.toUpperCase() : null,
                                genres: [],
                                tags: item.tags || [],
                                studios: item.studios || [],
                                isAdult: item.tags?.some(tag => ['Hentai', 'Adult', '18+'].includes(tag)) || false,
                                description: item.description || ""
                            };
                        }).filter(Boolean);
                        searchCache.set(normalizedQuery, results);
                        return results;
                    }
                }
            } catch (fmaError) {
                console.error('All search tiers failed:', fmaError);
            }
        }
    }
    
    searchCache.set(normalizedQuery, results);
    return results;
}

/**
 * Resolves a MAL ID to an AniList ID using GraphQL
 */
export async function resolveMalIdToAnilistId(malId) {
    if (!malId) return null;
    try {
        const query = `
        query ($malId: Int) {
          Media (idMal: $malId, type: ANIME) {
            id
            title {
              romaji
            }
          }
        }`;
        const data = await fetchAniList(query, { malId: Number(malId) });
        if (data) {
            return data?.data?.Media?.id ? String(data.data.Media.id) : null;
        }
    } catch (e) {
        console.error("Failed to resolve MAL ID:", e);
    }
    return null;
}

/**
 * Normalizes Aniflix results into Arise internal model
 */
export function normalizeAniflixResults(results) {
    if (!Array.isArray(results)) return [];
    return results.map(item => {
        const anilistId = (item.anilist_id && item.anilist_id !== "N/A") ? String(item.anilist_id) : null;
        const poster = item.poster || "";

        const isNonLatin = /[^A-Za-z0-9\s\-_:!?.&',]/.test(item.name || "");
        
        let bestName = item.name;
        if (isNonLatin && item.jname && !/[^A-Za-z0-9\s\-_:!?.&',]/.test(item.jname)) {
            bestName = item.jname;
        }

        return {
            source: 'aniflix',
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

