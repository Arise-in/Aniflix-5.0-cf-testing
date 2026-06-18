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

    // ── Launch Miruro parallel fetches immediately ────────────────────────────
    // These go through Miruro's pipe which uses non-blocked server IPs.
    // They run CONCURRENTLY with the AniList fetch below — whichever returns
    // valid data first wins. No 7-second wait for AniList timeout.
    const miruroPromises = {
        trending: includeTrending ? fetchMiruroTrending(1, 15).catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        popular: includePopular ? fetchMiruroPopular(1, 15).catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        upcoming: includeUpcoming ? fetchMiruroUpcoming(1, 15).catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        recent: includeSeasonal ? fetchMiruroRecent(1, 10).catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        schedule: includeSchedule ? fetchMiruroSchedule(1, 20).catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
    };

    // ── Launch AniList fetch concurrently ─────────────────────────────────────
    const flagsKey = [includeTrending ? 't' : '-', includePopular ? 'p' : '-', includeTop100 ? 'r' : '-', includeSeasonal ? 's' : '-', includeMovies ? 'm' : '-', includeUpcoming ? 'u' : '-', includeGenres ? 'g' : '-', includeSchedule ? 'c' : '-'].join('');
    const cacheKey = `anilist:mega:${todayFuzzy}:${season}:${seasonYear}:${scheduleFrom || '0'}:${flagsKey}`;

    const anilistPromise = fetchAnilistJson({
        query: megaHomePageQuery,
        variables: { todayFuzzy, season, seasonYear, scheduleFrom, scheduleTo, includeSchedule, includeTrending, includePopular, includeTop100, includeSeasonal, includeMovies, includeUpcoming, includeGenres, ...genreVariables },
        cacheKey,
        ttlSeconds: ONE_HOUR,
        revalidateSeconds: ONE_HOUR,
        timeoutMs: options?.timeoutMs || 7000,
    }).then(data => ({ type: 'anilist', data })).catch(err => {
        console.error('[home] AniList fetch failed, will use Miruro:', err?.message || err);
        return null;
    });

    // ── Race: take AniList if it succeeds within 5s, otherwise use Miruro ────
    let anilistResult = null;
    try {
        const raceTimeout = new Promise(resolve => setTimeout(() => resolve(null), 5000));
        anilistResult = await Promise.race([anilistPromise, raceTimeout]);
    } catch {
        anilistResult = null;
    }

    if (anilistResult?.type === 'anilist') {
        try {
            const res = anilistResult.data?.data || {};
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

            const trendingList = filterContentList(res.trending?.media || [], hideAdultContent).map(normalizeHomeMedia);
            const popularList = filterContentList(res.popular?.media || [], hideAdultContent).map(normalizeHomeMedia);
            const top100List = filterContentList(res.top100?.media || [], hideAdultContent).map(normalizeHomeMedia);
            const seasonalList = filterContentList(res.seasonal?.media || [], hideAdultContent).map(normalizeHomeMedia);
            const moviesList = filterContentList(res.movies?.media || [], hideAdultContent).map(normalizeHomeMedia);
            const upcomingList = filterContentList(res.upcoming?.media || [], hideAdultContent).map(normalizeHomeMedia);

            // Only return AniList data if it actually has content
            if (trendingList.length || popularList.length || seasonalList.length || moviesList.length) {
                return {
                    trending: trendingList,
                    popular: popularList,
                    top100: top100List,
                    seasonal: seasonalList,
                    movies: moviesList,
                    upcoming: upcomingList,
                    schedule: mappedSchedule,
                    genres: mappedGenres,
                };
            }
        } catch (parseError) {
            console.error('[home] AniList data parse failed:', parseError);
        }
    }

    // ── Miruro path: already started above, just await the results ───────────
    console.log('[home] Using Miruro as home page data source');
    try {
        const [trendingRes, popularRes, upcomingRes, recentRes, scheduleRes] = await Promise.all([
            miruroPromises.trending,
            miruroPromises.popular,
            miruroPromises.upcoming,
            miruroPromises.recent,
            miruroPromises.schedule,
        ]);

        const trending = trendingRes.results || [];
        const popular = popularRes.results || [];
        const upcoming = upcomingRes.results || [];
        const recent = recentRes.results || [];
        const schedule = scheduleRes.results || [];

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
        console.error('[home] Miruro path failed:', miruroError);
    }

    return getFallbackHomePageData();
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
