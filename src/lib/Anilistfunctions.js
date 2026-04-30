"use server"
import { trending, animeinfo, advancedsearch, top100anime, seasonal, popular, movies, mediaByIds, topUpcoming, recentEpisodeExtrasByIds, topAnimeByGenre, homePageCombinedQuery, topAnimeByGenreCombined, schedule, megaHomePageQuery } from "./anilistqueries";
import { fetchAnilistJson } from "./anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList, sanitizeAnilistMedia } from "./contentFilter";
import {
    getFallbackAnimeInfo,
    getFallbackHomePageData,
    getFallbackMultipleMedia,
    getFallbackRecentEpisodeExtras,
    getFallbackSearchPage,
} from "./anilistFallback";

const ONE_HOUR = 60 * 60;
const TWO_HOURS = 2 * ONE_HOUR;
const FOUR_HOURS = 4 * ONE_HOUR;
const SIX_HOURS = 6 * ONE_HOUR;
const TWELVE_HOURS = 12 * ONE_HOUR;

function normalizeHomeMedia(item) {
    if (!item || typeof item !== "object") return item;

    const coverLarge =
        item?.coverImage?.large ||
        item?.coverImage?.extraLarge ||
        item?.bannerImage ||
        "/default-banner.svg";
    const coverExtraLarge =
        item?.coverImage?.extraLarge ||
        item?.coverImage?.large ||
        item?.bannerImage ||
        coverLarge;

    return {
        ...item,
        title: item?.title || {},
        description: item?.description || "",
        genres: Array.isArray(item?.genres) ? item.genres : [],
        studios: item?.studios || { nodes: [] },
        coverImage: {
            ...(item?.coverImage || {}),
            large: coverLarge,
            extraLarge: coverExtraLarge,
            medium: item?.coverImage?.medium || coverLarge,
            color: item?.coverImage?.color || null,
        },
        bannerImage: item?.bannerImage || coverExtraLarge || coverLarge,
    };
}

function parseCalendarDate(dateString) {
    if (!dateString || typeof dateString !== "string") return null;
    const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    return {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
    };
}

function formatTimeFromOffset(airingAt, timezoneOffsetMinutes = 0) {
    const offsetMinutes = Number.isFinite(Number(timezoneOffsetMinutes))
        ? Number(timezoneOffsetMinutes)
        : 0;
    const localDate = new Date((Number(airingAt) - offsetMinutes * 60) * 1000);
    const hours = String(localDate.getUTCHours()).padStart(2, '0');
    const minutes = String(localDate.getUTCMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
}

function normalizeIdList(ids) {
    if (!Array.isArray(ids)) return [];
    return [...new Set(
        ids
            .map((id) => Number(id))
            .filter((n) => Number.isFinite(n) && n > 0)
    )].sort((a, b) => a - b);
}

function shouldHideAdultContent() {
    try {
        return cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    } catch {
        return false;
    }
}

export const GetMegaHomePageDataAnilist = async (date, options = {}) => {
    const hideAdultContent = shouldHideAdultContent();
    const includeSchedule = options?.includeSchedule !== false;
    const includeTrending = options?.includeTrending !== false;
    const includePopular = options?.includePopular !== false;
    const includeTop100 = options?.includeTop100 !== false;
    const includeSeasonal = options?.includeSeasonal !== false;
    const includeMovies = options?.includeMovies !== false;
    const includeUpcoming = options?.includeUpcoming !== false;
    const includeGenres = options?.includeGenres !== false;
    const now = new Date();
    const todayFuzzy = Number(
        `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`
    );

    let season = "SPRING";
    const month = now.getMonth();
    if (month >= 2 && month <= 4) season = "SPRING";
    else if (month >= 5 && month <= 7) season = "SUMMER";
    else if (month >= 8 && month <= 10) season = "FALL";
    else season = "WINTER";

    const seasonYear = now.getFullYear();

    // Schedule variables (only needed if schedule is requested)
    let scheduleFrom = null;
    let scheduleTo = null;
    if (includeSchedule) {
        const targetDate = new Date(date || now.toISOString().split('T')[0]);
        targetDate.setHours(0, 0, 0, 0);
        scheduleFrom = Math.floor(targetDate.getTime() / 1000);
        scheduleTo = scheduleFrom + 86400;
    }

    // Genre variables
    const genres = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Horror', 'Sci-Fi', 'Romance', 'Slice of Life'];
    const genreVariables = {};
    genres.forEach((genre, index) => {
        genreVariables[`genre${index + 1}`] = genre;
    });

    try {
        const scheduleKey = includeSchedule ? `${scheduleFrom}-${scheduleTo}` : 'no-schedule';
        const flagsKey = [
            includeTrending ? 't' : '-',
            includePopular ? 'p' : '-',
            includeTop100 ? 'r' : '-',
            includeSeasonal ? 's' : '-',
            includeMovies ? 'm' : '-',
            includeUpcoming ? 'u' : '-',
            includeGenres ? 'g' : '-',
            includeSchedule ? 'c' : '-',
        ].join('');
        const cacheKey = `anilist:mega:${todayFuzzy}:${season}:${seasonYear}:${scheduleKey}:${flagsKey}`;
        const data = await fetchAnilistJson({
            query: megaHomePageQuery,
            variables: {
                todayFuzzy,
                season,
                seasonYear,
                scheduleFrom,
                scheduleTo,
                includeSchedule,
                includeTrending,
                includePopular,
                includeTop100,
                includeSeasonal,
                includeMovies,
                includeUpcoming,
                includeGenres,
                ...genreVariables
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        const res = data?.data || {};

        // Map schedule (only if requested)
        const schedules = includeSchedule ? filterContentList(res.schedule?.airingSchedules || [], hideAdultContent) : [];
        const mappedSchedule = schedules.map((s) => {
            const airDate = new Date(s.airingAt * 1000);
            const time = airDate.toLocaleTimeString('en-US', {
                hour12: false,
                hour: '2-digit',
                minute: '2-digit',
            });
            return {
                id: String(s.media?.id),
                anilistId: s.media?.id,
                name: s.media?.title?.english || s.media?.title?.romaji || s.media?.title?.userPreferred,
                poster: s.media?.coverImage?.large || s.media?.coverImage?.extraLarge,
                time,
                episode: s.episode,
                airingAt: s.airingAt,
            };
        });

        // Map genres (dedupe anime across genre banners)
        const usedGenreIds = new Set();
        
        // Optional: Add IDs from other main sections if available to avoid redundancy
        const mainSections = [res.trending, res.popular, res.top100, res.seasonal, res.movies, res.upcoming];
        mainSections.forEach(section => {
            section?.media?.forEach(item => {
                if (item?.id) usedGenreIds.add(String(item.id));
            });
        });

        const mappedGenres = includeGenres ? genres.map((genre, index) => {
            const list = filterContentList(res[`g${index + 1}`]?.media || [], hideAdultContent);
            // Strictly find the first one that hasn't been used yet
            let picked = list.find((item) => item?.id && !usedGenreIds.has(String(item.id)));
            
            // If all 15 in this genre were already used in other sections or previous genres, 
            // fallback to the first one available in the list that wasn't used BY A PREVIOUS GENRE
            // (Actually, if it's already in usedGenreIds, it might be in a main section OR a previous genre.
            // Let's just pick the first one if we absolutely run out of unique ones)
            if (!picked && list.length > 0) {
                picked = list[0];
            }

            if (picked?.id) {
                usedGenreIds.add(String(picked.id));
            }

            return {
                genre,
                id: picked?.id || null,
                title: picked?.title || {},
                poster: picked?.bannerImage || picked?.coverImage?.extraLarge || picked?.coverImage?.large || null,
                color: picked?.coverImage?.color || null,
            };
        }) : [];

        return {
            trending: includeTrending ? filterContentList(res.trending?.media || [], hideAdultContent).map(normalizeHomeMedia) : [],
            popular: includePopular ? filterContentList(res.popular?.media || [], hideAdultContent).map(normalizeHomeMedia) : [],
            top100: includeTop100 ? filterContentList(res.top100?.media || [], hideAdultContent).map(normalizeHomeMedia) : [],
            seasonal: includeSeasonal ? filterContentList(res.seasonal?.media || [], hideAdultContent).map(normalizeHomeMedia) : [],
            movies: includeMovies ? filterContentList(res.movies?.media || [], hideAdultContent).map(normalizeHomeMedia) : [],
            upcoming: includeUpcoming ? filterContentList(res.upcoming?.media || [], hideAdultContent).map(normalizeHomeMedia) : [],
            schedule: mappedSchedule,
            genres: mappedGenres
        };
    } catch (error) {
        console.error('Error fetching Mega Home Page data from AniList:', error);
        return getFallbackHomePageData({
            includeSchedule,
            includeTrending,
            includePopular,
            includeTop100,
            includeSeasonal,
            includeMovies,
            includeUpcoming,
            includeGenres,
        }, hideAdultContent);
    }
}

export const GetScheduleAnilist = async (date, timezoneOffsetMinutes = 0) => {
    const hideAdultContent = shouldHideAdultContent();
    const parts = parseCalendarDate(date);
    if (!parts) {
        return { scheduledAnimes: [] };
    }

    const offsetMinutes = Number.isFinite(Number(timezoneOffsetMinutes))
        ? Number(timezoneOffsetMinutes)
        : 0;
    const startMs =
        Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0) +
        offsetMinutes * 60 * 1000;
    const from = Math.floor(startMs / 1000);
    const to = from + 86400;

    try {
        const cacheKey = `anilist:schedule:${from}:${to}`;
        const data = await fetchAnilistJson({
            query: schedule,
            variables: {
                from,
                to,
                perPage: 50,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        const schedules = filterContentList(data?.data?.Page?.airingSchedules || [], hideAdultContent);

        // Map AniList structure to the expected shape in EstimatedSchedule.js
        return {
            scheduledAnimes: schedules.map((s) => {
                return {
                    id: String(s.media?.id),
                    anilistId: s.media?.id,
                    name: s.media?.title?.english || s.media?.title?.romaji || s.media?.title?.userPreferred,
                    poster: s.media?.coverImage?.large || s.media?.coverImage?.extraLarge || s.media?.bannerImage || '/default-banner.svg',
                    time: formatTimeFromOffset(s.airingAt, offsetMinutes),
                    episode: s.episode,
                    airingAt: s.airingAt,
                };
            })
        };
    } catch (error) {
        console.error('Error fetching schedule from AniList:', error);
        return { scheduledAnimes: [] };
    }
}


export const GetHomePageDataAnilist = async () => {
    const hideAdultContent = shouldHideAdultContent();
    const now = new Date();
    const todayFuzzy = Number(
        `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`
    );

    let season = "SPRING";
    const month = now.getMonth();
    if (month >= 2 && month <= 4) season = "SPRING";
    else if (month >= 5 && month <= 7) season = "SUMMER";
    else if (month >= 8 && month <= 10) season = "FALL";
    else season = "WINTER";

    const seasonYear = now.getFullYear();

    try {
        const cacheKey = `anilist:home:${todayFuzzy}:${season}:${seasonYear}`;
        const data = await fetchAnilistJson({
            query: homePageCombinedQuery,
            variables: {
                todayFuzzy,
                season,
                seasonYear
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        const res = data?.data || {};

        return {
            trending: filterContentList(res.trending?.media || [], hideAdultContent).map(normalizeHomeMedia),
            popular: filterContentList(res.popular?.media || [], hideAdultContent).map(normalizeHomeMedia),
            top100: filterContentList(res.top100?.media || [], hideAdultContent).map(normalizeHomeMedia),
            seasonal: filterContentList(res.seasonal?.media || [], hideAdultContent).map(normalizeHomeMedia),
            movies: filterContentList(res.movies?.media || [], hideAdultContent).map(normalizeHomeMedia),
            upcoming: filterContentList(res.upcoming?.media || [], hideAdultContent).map(normalizeHomeMedia)
        };
    } catch (error) {
        console.error('Error fetching combined home page data from AniList:', error);
        const fallback = await getFallbackHomePageData({}, hideAdultContent);
        return {
            trending: fallback.trending || [],
            popular: fallback.popular || [],
            top100: fallback.top100 || [],
            seasonal: fallback.seasonal || [],
            movies: fallback.movies || [],
            upcoming: fallback.upcoming || [],
        };
    }
}


export const GetMultipleAnimeInfoAnilist = async (ids) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const normalizedIds = normalizeIdList(ids);
        if (normalizedIds.length === 0) return [];
        const cacheKey = `anilist:mediaByIds:${normalizedIds.join(',')}`;
        const data = await fetchAnilistJson({
            query: mediaByIds,
            variables: {
                ids: normalizedIds,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching multiple media data from AniList:', error);
        return getFallbackMultipleMedia(ids, hideAdultContent);
    }
}

export const TrendingAnilist = async () => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = 'anilist:trending:p1:pp15';
        const data = await fetchAnilistJson({
            query: trending,
            variables: {
                page: 1,
                perPage: 15,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
        const fallback = await getFallbackHomePageData({
            includePopular: false,
            includeTop100: false,
            includeSeasonal: false,
            includeMovies: false,
            includeUpcoming: false,
            includeGenres: false,
            includeSchedule: false,
        }, hideAdultContent);
        return fallback.trending || [];
    }
}

export const PopularAnilist = async () => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = 'anilist:popular:p1:pp15';
        const data = await fetchAnilistJson({
            query: popular,
            variables: {
                page: 1,
                perPage: 15,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching popular data from AniList:', error);
        const fallback = await getFallbackHomePageData({
            includeTrending: false,
            includeTop100: false,
            includeSeasonal: false,
            includeMovies: false,
            includeUpcoming: false,
            includeGenres: false,
            includeSchedule: false,
        }, hideAdultContent);
        return fallback.popular || [];
    }
}

export const Top100Anilist = async () => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = 'anilist:top100:p1:pp10';
        const data = await fetchAnilistJson({
            query: top100anime,
            variables: {
                page: 1,
                perPage: 10,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
        const fallback = await getFallbackHomePageData({
            includeTrending: false,
            includePopular: false,
            includeSeasonal: false,
            includeMovies: false,
            includeUpcoming: false,
            includeGenres: false,
            includeSchedule: false,
        }, hideAdultContent);
        return fallback.top100 || [];
    }
}

export const SeasonalAnilist = async () => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = 'anilist:seasonal:p1:pp10';
        const data = await fetchAnilistJson({
            query: seasonal,
            variables: {
                page: 1,
                perPage: 10,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
        const fallback = await getFallbackHomePageData({
            includeTrending: false,
            includePopular: false,
            includeTop100: false,
            includeMovies: false,
            includeUpcoming: false,
            includeGenres: false,
            includeSchedule: false,
        }, hideAdultContent);
        return fallback.seasonal || [];
    }
}

export const MoviesAnilist = async () => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = 'anilist:movies:p1:pp15';
        const data = await fetchAnilistJson({
            query: movies,
            variables: {
                page: 1,
                perPage: 15,
            },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching movies from AniList:', error);
        const fallback = await getFallbackHomePageData({
            includeTrending: false,
            includePopular: false,
            includeTop100: false,
            includeSeasonal: false,
            includeUpcoming: false,
            includeGenres: false,
            includeSchedule: false,
        }, hideAdultContent);
        return fallback.movies || [];
    }
}

export const TopUpcomingAnilist = async ({ page = 1, perPage = 50 } = {}) => {
    const hideAdultContent = shouldHideAdultContent();
    const now = new Date();
    const todayFuzzy = Number(
        `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`
    );

    try {
        const cacheKey = `anilist:upcoming:${page}:${perPage}:${todayFuzzy}`;
        const data = await fetchAnilistJson({
            query: topUpcoming,
            variables: {
                page,
                perPage,
                today: todayFuzzy,
            },
            cacheKey,
            ttlSeconds: TWO_HOURS,
            revalidateSeconds: TWO_HOURS,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching top upcoming from AniList:', error);
        const fallback = await getFallbackHomePageData({
            includeTrending: false,
            includePopular: false,
            includeTop100: false,
            includeSeasonal: false,
            includeMovies: false,
            includeGenres: false,
            includeSchedule: false,
        }, hideAdultContent);
        return fallback.upcoming || [];
    }
}

export const GetRecentEpisodeExtrasByIdsAnilist = async (ids) => {
    const hideAdultContent = shouldHideAdultContent();
    if (!ids || !Array.isArray(ids) || ids.length === 0) return [];

    try {
        const normalizedIds = normalizeIdList(ids);
        if (normalizedIds.length === 0) return [];
        const cacheKey = `anilist:recentExtras:${normalizedIds.join(',')}`;
        const data = await fetchAnilistJson({
            query: recentEpisodeExtrasByIds,
            variables: {
                ids: normalizedIds,
            },
            cacheKey,
            ttlSeconds: FOUR_HOURS,
            revalidateSeconds: FOUR_HOURS,
        });

        return filterContentList(data?.data?.Page?.media || [], hideAdultContent);
    } catch (error) {
        console.error('Error fetching recent episode extras from AniList:', error);
        return getFallbackRecentEpisodeExtras(ids, hideAdultContent);
    }
}

export const TopGenrePostersAnilist = async (genres = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Horror', 'Sci-Fi', 'Romance', 'Slice of Life']) => {
    const hideAdultContent = shouldHideAdultContent();
    if (!Array.isArray(genres) || genres.length === 0) return [];

    const normalizedGenres = [...new Set(
        genres
            .map((genre) => (typeof genre === 'string' ? genre.trim() : ''))
            .filter(Boolean)
    )].slice(0, 10); // Limiting to 10 genres as per our combined query

    if (normalizedGenres.length === 0) return [];

    try {
        const variables = { perPage: 15 };
        normalizedGenres.forEach((genre, index) => {
            variables[`genre${index + 1}`] = genre;
        });

        const cacheKey = `anilist:topGenres:${normalizedGenres.join('|')}`;
        const data = await fetchAnilistJson({
            query: topAnimeByGenreCombined,
            variables,
            cacheKey,
            ttlSeconds: TWELVE_HOURS,
            revalidateSeconds: TWELVE_HOURS,
        });

        const resList = data?.data || {};

        const candidatesByGenre = normalizedGenres.map((genre, index) => {
            const list = filterContentList(resList[`g${index + 1}`]?.media || [], hideAdultContent);
            return {
                genre,
                media: Array.isArray(list) ? list : [],
            };
        });

        const usedAnimeIds = new Set();

        return candidatesByGenre.map(({ genre, media }) => {
            // Find the first anime in the list that hasn't been picked for another genre yet
            let picked = media.find((item) => item?.id && !usedAnimeIds.has(String(item.id)));
            
            // Fallback if all 15 are somehow already taken (highly unlikely)
            if (!picked && media.length > 0) {
                picked = media[0];
            }

            if (picked?.id) {
                usedAnimeIds.add(String(picked.id));
            }

            return {
                genre,
                id: picked?.id || null,
                title: picked?.title || {},
                poster: picked?.bannerImage || picked?.coverImage?.extraLarge || picked?.coverImage?.large || null,
                color: picked?.coverImage?.color || null,
            };
        });
    } catch (error) {
        console.error('Error fetching top genre posters from AniList:', error);
        return normalizedGenres.map((genre) => ({ genre, id: null, title: {}, poster: null, color: null }));
    }
}

export const AnimeInfoAnilist = async (animeid) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = `anilist:info:${animeid}`;
        const data = await fetchAnilistJson({
            query: animeinfo,
            variables: {
                id: animeid,
            },
            cacheKey,
            ttlSeconds: SIX_HOURS,
            revalidateSeconds: ONE_HOUR,
        });

        if (!data?.data?.Media) {
            throw new Error(`Anime not found: ${animeid}`);
        }
        return sanitizeAnilistMedia(data.data.Media, hideAdultContent);
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
        return getFallbackAnimeInfo(animeid, hideAdultContent);
    }
}

export const AdvancedSearch = async (searchvalue, selectedYear = null, seasonvalue = null, formatvalue = null, genrevalue = [], sortbyvalue = null, currentPage = 1) => {
    const hideAdultContent = shouldHideAdultContent();
    const types = {};

    for (const item of genrevalue) {
        const { type, value } = item;

        if (types[type]) {
            types[type].push(value);
        } else {
            types[type] = [value];
        }
    }

    try {
        const typesKey = Object.entries(types)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, values]) => `${key}:${[...values].sort().join('|')}`)
            .join(',');
        const searchKey = encodeURIComponent(String(searchvalue || '').trim().toLowerCase());
        const cacheKey = [
            'anilist:search',
            searchKey || 'all',
            selectedYear || 'any',
            seasonvalue || 'any',
            formatvalue || 'any',
            sortbyvalue || 'any',
            currentPage || 1,
            typesKey || 'none',
        ].join(':');

        const data = await fetchAnilistJson({
            query: advancedsearch,
            variables: {
                ...(searchvalue && {
                    search: searchvalue,
                    ...(!sortbyvalue && { sort: "SEARCH_MATCH" }),
                }),
                type: "ANIME",
                ...(selectedYear && { seasonYear: selectedYear }),
                ...(seasonvalue && { season: seasonvalue }),
                ...(formatvalue && { format: formatvalue }),
                ...(sortbyvalue && { sort: sortbyvalue }),
                ...(types && { ...types }),
                ...(currentPage && { page: currentPage }),
            },
            cacheKey,
            ttlSeconds: TWELVE_HOURS,
            revalidateSeconds: ONE_HOUR,
        });

        const page = data?.data?.Page;
        if (!page) return page;
        return {
            ...page,
            media: filterContentList(page.media || [], hideAdultContent),
        };
    } catch (error) {
        console.error('Error fetching search data from AniList:', error);
        return getFallbackSearchPage({
            searchvalue,
            selectedYear,
            seasonvalue,
            formatvalue,
            genrevalue,
            sortbyvalue,
            currentPage,
            hideAdultContent,
        });
    }
};
