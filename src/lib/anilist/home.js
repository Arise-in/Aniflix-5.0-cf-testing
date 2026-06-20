"use server"
import { megaHomePageQuery } from "../queries/home";
import { fetchAnilistJson } from "../anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from "../contentFilter";
import { getFallbackHomePageData } from "../anilistFallback";
import {
    fetchMiruroTrending,
    fetchMiruroPopular,
    fetchMiruroUpcoming,
    fetchMiruroRecent,
    fetchMiruroSchedule
} from "../miruro";

const ONE_HOUR = 60 * 60;

function shouldHideAdultContent() {
    try {
        return cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    } catch {
        return false;
    }
}

function normalizeHomeMedia(item) {
    if (!item || typeof item !== "object") return item;
    const coverLarge = item?.coverImage?.large || item?.coverImage?.extraLarge || "/default-banner.svg";
    const coverExtraLarge = item?.coverImage?.extraLarge || item?.coverImage?.large || coverLarge;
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
        },
        bannerImage: item?.bannerImage || coverExtraLarge || coverLarge,
    };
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
    const todayFuzzy = Number(`${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`);

    let season = "SPRING";
    const month = now.getMonth();
    if (month >= 2 && month <= 4) season = "SPRING";
    else if (month >= 5 && month <= 7) season = "SUMMER";
    else if (month >= 8 && month <= 10) season = "FALL";
    else season = "WINTER";

    const seasonYear = now.getFullYear();
    let scheduleFrom = null;
    let scheduleTo = null;
    if (includeSchedule) {
        const targetDate = new Date(date || now.toISOString().split('T')[0]);
        targetDate.setHours(0, 0, 0, 0);
        scheduleFrom = Math.floor(targetDate.getTime() / 1000);
        scheduleTo = scheduleFrom + 86400;
    }

    const genres = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Horror', 'Sci-Fi', 'Romance', 'Slice of Life'];
    const genreVariables = {};
    genres.forEach((genre, index) => { genreVariables[`genre${index + 1}`] = genre; });

    // Priority 1: Miruro Direct API (Primary)
    try {
        console.log('Attempting Miruro direct API as primary for home page');
        const [trending, popular, upcoming, recent, schedule] = await Promise.all([
            includeTrending ? fetchMiruroTrending(1, 15).then(res => res.results) : Promise.resolve([]),
            includePopular ? fetchMiruroPopular(1, 15).then(res => res.results) : Promise.resolve([]),
            includeUpcoming ? fetchMiruroUpcoming(1, 15).then(res => res.results) : Promise.resolve([]),
            includeSeasonal ? fetchMiruroRecent(1, 10).then(res => res.results) : Promise.resolve([]),
            includeSchedule ? fetchMiruroSchedule(1, 20).then(res => res.results) : Promise.resolve([])
        ]);

        const scheduleMap = schedule.map(s => {
            const media = s.media || s; // support direct media or schedule-wrapped media format
            return {
                id: String(media.id),
                anilistId: media.id,
                name: media.title?.english || media.title?.romaji || media.title?.userPreferred || media.title,
                poster: media.coverImage?.large || media.coverImage?.extraLarge,
                time: new Date(s.airingAt * 1000).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
                episode: s.next_episode || s.episode,
                airingAt: s.airingAt,
            };
        });

        if (trending?.length || popular?.length || upcoming?.length || recent?.length || schedule?.length) {
            return {
                trending: filterContentList(trending, hideAdultContent).map(normalizeHomeMedia),
                popular: filterContentList(popular, hideAdultContent).map(normalizeHomeMedia),
                top100: filterContentList(popular.slice(0, 10), hideAdultContent).map(normalizeHomeMedia),
                seasonal: filterContentList(recent, hideAdultContent).map(normalizeHomeMedia),
                movies: [],
                upcoming: filterContentList(upcoming, hideAdultContent).map(normalizeHomeMedia),
                schedule: scheduleMap,
                genres: [],
            };
        }
    } catch (miruroApiError) {
        console.warn('Miruro API wrapper failed for home page, falling back to AniList direct/caching:', miruroApiError);
    }

    // Priority 2: Direct/Cached AniList Query
    try {
        const flagsKey = [includeTrending ? 't' : '-', includePopular ? 'p' : '-', includeTop100 ? 'r' : '-', includeSeasonal ? 's' : '-', includeMovies ? 'm' : '-', includeUpcoming ? 'u' : '-', includeGenres ? 'g' : '-', includeSchedule ? 'c' : '-'].join('');
        const cacheKey = `anilist:mega:${todayFuzzy}:${season}:${seasonYear}:${scheduleFrom || '0'}:${flagsKey}`;
        const data = await fetchAnilistJson({
            query: megaHomePageQuery,
            variables: { todayFuzzy, season, seasonYear, scheduleFrom, scheduleTo, includeSchedule, includeTrending, includePopular, includeTop100, includeSeasonal, includeMovies, includeUpcoming, includeGenres, ...genreVariables },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
            timeoutMs: options?.timeoutMs,
        });

        const res = data?.data || {};
        const mappedSchedule = includeSchedule ? filterContentList(res.schedule?.airingSchedules || [], hideAdultContent).map((s) => ({
            id: String(s.media?.id),
            anilistId: s.media?.id,
            name: s.media?.title?.english || s.media?.title?.romaji || s.media?.title?.userPreferred,
            poster: s.media?.coverImage?.large || s.media?.coverImage?.extraLarge,
            time: new Date(s.airingAt * 1000).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
            episode: s.episode,
            airingAt: s.airingAt,
        })) : [];

        const usedGenreIds = new Set();
        [res.trending, res.popular, res.top100, res.seasonal, res.movies, res.upcoming].forEach(s => s?.media?.forEach(i => i?.id && usedGenreIds.add(String(i.id))));

        const mappedGenres = includeGenres ? genres.map((genre, index) => {
            const list = filterContentList(res[`g${index + 1}`]?.media || [], hideAdultContent);
            const filtered = list.filter(item => !usedGenreIds.has(String(item.id))).slice(0, 8);
            filtered.forEach(i => usedGenreIds.add(String(i.id)));
            return { title: genre, list: filtered.map(normalizeHomeMedia) };
        }).filter(g => g.list.length > 0) : [];

        return {
            trending: filterContentList(res.trending?.media || [], hideAdultContent).map(normalizeHomeMedia),
            popular: filterContentList(res.popular?.media || [], hideAdultContent).map(normalizeHomeMedia),
            top100: filterContentList(res.top100?.media || [], hideAdultContent).map(normalizeHomeMedia),
            seasonal: filterContentList(res.seasonal?.media || [], hideAdultContent).map(normalizeHomeMedia),
            movies: filterContentList(res.movies?.media || [], hideAdultContent).map(normalizeHomeMedia),
            upcoming: filterContentList(res.upcoming?.media || [], hideAdultContent).map(normalizeHomeMedia),
            schedule: mappedSchedule,
            genres: mappedGenres,
        };
    } catch (error) {
        console.error('Error fetching home page data from AniList:', error);
        
        // Priority 3: Miruro secure pipe fallback
        try {
            console.log('Attempting Miruro pipe fallback for home page');
            const [trending, popular, upcoming, recent, schedule] = await Promise.all([
                includeTrending ? fetchMiruroTrending(1, 15).then(res => res.results) : Promise.resolve([]),
                includePopular ? fetchMiruroPopular(1, 15).then(res => res.results) : Promise.resolve([]),
                includeUpcoming ? fetchMiruroUpcoming(1, 15).then(res => res.results) : Promise.resolve([]),
                includeSeasonal ? fetchMiruroRecent(1, 10).then(res => res.results) : Promise.resolve([]),
                includeSchedule ? fetchMiruroSchedule(1, 20).then(res => res.results) : Promise.resolve([])
            ]);
            
            const scheduleMap = schedule.map(s => ({
                id: String(s.id),
                anilistId: s.id,
                name: s.title?.english || s.title?.romaji || s.title?.userPreferred,
                poster: s.coverImage?.large || s.coverImage?.extraLarge,
                time: new Date(s.airingAt * 1000).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
                episode: s.next_episode,
                airingAt: s.airingAt,
            }));

            if (trending.length || popular.length || upcoming.length || recent.length) {
                return {
                    trending: filterContentList(trending, hideAdultContent).map(normalizeHomeMedia),
                    popular: filterContentList(popular, hideAdultContent).map(normalizeHomeMedia),
                    top100: filterContentList(popular.slice(0, 10), hideAdultContent).map(normalizeHomeMedia),
                    seasonal: filterContentList(recent, hideAdultContent).map(normalizeHomeMedia),
                    movies: [],
                    upcoming: filterContentList(upcoming, hideAdultContent).map(normalizeHomeMedia),
                    schedule: scheduleMap,
                    genres: [],
                };
            }
        } catch (miruroError) {
            console.error('Error fetching home page data from Miruro pipe fallback:', miruroError);
        }

        // Priority 4: Hardcoded local dataset fallback
        return getFallbackHomePageData();
    }
};

export const TrendingAnilist = async (options = {}) => {
    const data = await GetMegaHomePageDataAnilist(null, { ...options, includeTrending: true, includePopular: false, includeTop100: false, includeSeasonal: false, includeMovies: false, includeUpcoming: false, includeGenres: false, includeSchedule: false });
    return data.trending;
};

export const PopularAnilist = async (options = {}) => {
    const data = await GetMegaHomePageDataAnilist(null, { ...options, includeTrending: false, includePopular: true, includeTop100: false, includeSeasonal: false, includeMovies: false, includeUpcoming: false, includeGenres: false, includeSchedule: false });
    return data.popular;
};

export const Top100Anilist = async (options = {}) => {
    const data = await GetMegaHomePageDataAnilist(null, { ...options, includeTrending: false, includePopular: false, includeTop100: true, includeSeasonal: false, includeMovies: false, includeUpcoming: false, includeGenres: false, includeSchedule: false });
    return data.top100;
};

export const SeasonalAnilist = async (options = {}) => {
    const data = await GetMegaHomePageDataAnilist(null, { ...options, includeTrending: false, includePopular: false, includeTop100: false, includeSeasonal: true, includeMovies: false, includeUpcoming: false, includeGenres: false, includeSchedule: false });
    return data.seasonal;
};

export const MoviesAnilist = async (options = {}) => {
    const data = await GetMegaHomePageDataAnilist(null, { ...options, includeTrending: false, includePopular: false, includeTop100: false, includeSeasonal: false, includeMovies: true, includeUpcoming: false, includeGenres: false, includeSchedule: false });
    return data.movies;
};

export const TopUpcomingAnilist = async (options = {}) => {
    const data = await GetMegaHomePageDataAnilist(null, { ...options, includeTrending: false, includePopular: false, includeTop100: false, includeSeasonal: false, includeMovies: false, includeUpcoming: true, includeGenres: false, includeSchedule: false });
    return data.upcoming;
};
