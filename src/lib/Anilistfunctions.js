"use server"
import { trending, animeinfo, advancedsearch, top100anime, seasonal, popular, movies, mediaByIds, topUpcoming, recentEpisodeExtrasByIds, topAnimeByGenre, homePageCombinedQuery, topAnimeByGenreCombined, schedule, megaHomePageQuery } from "./anilistqueries";

export const GetMegaHomePageDataAnilist = async (date, options = {}) => {
    const includeSchedule = options?.includeSchedule !== false;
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
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: megaHomePageQuery,
                variables: {
                    todayFuzzy,
                    season,
                    seasonYear,
                    scheduleFrom,
                    scheduleTo,
                    includeSchedule,
                    ...genreVariables
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        const res = data?.data || {};

        // Map schedule (only if requested)
        const schedules = includeSchedule ? (res.schedule?.airingSchedules || []) : [];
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
        const mappedGenres = genres.map((genre, index) => {
            const list = res[`g${index + 1}`]?.media || [];
            const picked = list.find((item) => item?.id && !usedGenreIds.has(item.id)) || list[0] || null;
            if (picked?.id) usedGenreIds.add(picked.id);
            return {
                genre,
                id: picked?.id || null,
                title: picked?.title || {},
                poster: picked?.bannerImage || picked?.coverImage?.extraLarge || picked?.coverImage?.large || null,
                color: picked?.coverImage?.color || null,
            };
        });

        return {
            trending: res.trending?.media || [],
            popular: res.popular?.media || [],
            top100: res.top100?.media || [],
            seasonal: res.seasonal?.media || [],
            movies: res.movies?.media || [],
            upcoming: res.upcoming?.media || [],
            schedule: mappedSchedule,
            genres: mappedGenres
        };
    } catch (error) {
        console.error('Error fetching Mega Home Page data from AniList:', error);
        return { 
            trending: [], popular: [], top100: [], seasonal: [], movies: [], upcoming: [], 
            schedule: [], genres: [] 
        };
    }
}

export const GetScheduleAnilist = async (date) => {
    // date: "YYYY-MM-DD"
    const targetDate = new Date(date);
    targetDate.setHours(0, 0, 0, 0);
    const from = Math.floor(targetDate.getTime() / 1000);
    const to = from + 86400;

    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: schedule,
                variables: {
                    from,
                    to,
                    perPage: 50,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        const schedules = data?.data?.Page?.airingSchedules || [];

        // Map AniList structure to the expected shape in EstimatedSchedule.js
        return {
            scheduledAnimes: schedules.map((s) => {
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
            })
        };
    } catch (error) {
        console.error('Error fetching schedule from AniList:', error);
        return { scheduledAnimes: [] };
    }
}


export const GetHomePageDataAnilist = async () => {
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
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: homePageCombinedQuery,
                variables: {
                    todayFuzzy,
                    season,
                    seasonYear
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        const res = data?.data || {};

        return {
            trending: res.trending?.media || [],
            popular: res.popular?.media || [],
            top100: res.top100?.media || [],
            seasonal: res.seasonal?.media || [],
            movies: res.movies?.media || [],
            upcoming: res.upcoming?.media || []
        };
    } catch (error) {
        console.error('Error fetching combined home page data from AniList:', error);
        return { trending: [], popular: [], top100: [], seasonal: [], movies: [], upcoming: [] };
    }
}


export const GetMultipleAnimeInfoAnilist = async (ids) => {
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: mediaByIds,
                variables: {
                    ids: ids,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page.media;
    } catch (error) {
        console.error('Error fetching multiple media data from AniList:', error);
        return [];
    }
}

export const TrendingAnilist = async () => {
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: trending,
                variables: {
                    page: 1,
                    perPage: 15,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page.media;
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
    }
}

export const PopularAnilist = async () => {
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: popular,
                variables: {
                    page: 1,
                    perPage: 15,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page.media;
    } catch (error) {
        console.error('Error fetching popular data from AniList:', error);
    }
}

export const Top100Anilist = async () => {
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: top100anime,
                variables: {
                    page: 1,
                    perPage: 10,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page.media;
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
    }
}

export const SeasonalAnilist = async () => {
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: seasonal,
                variables: {
                    page: 1,
                    perPage: 10,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page.media;
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
    }
}

export const MoviesAnilist = async () => {
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: movies,
                variables: {
                    page: 1,
                    perPage: 15,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page.media;
    } catch (error) {
        console.error('Error fetching movies from AniList:', error);
    }
}

export const TopUpcomingAnilist = async ({ page = 1, perPage = 50 } = {}) => {
    const now = new Date();
    const todayFuzzy = Number(
        `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`
    );

    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: topUpcoming,
                variables: {
                    page,
                    perPage,
                    today: todayFuzzy,
                },
            }),
            next: { revalidate: 60 * 60 * 2 },
        });

        const data = await response.json();
        return data?.data?.Page?.media || [];
    } catch (error) {
        console.error('Error fetching top upcoming from AniList:', error);
        return [];
    }
}

export const GetRecentEpisodeExtrasByIdsAnilist = async (ids) => {
    if (!ids || !Array.isArray(ids) || ids.length === 0) return [];

    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: recentEpisodeExtrasByIds,
                variables: {
                    ids,
                },
            }),
            next: { revalidate: 60 * 60 * 4 },
        });

        const data = await response.json();
        return data?.data?.Page?.media || [];
    } catch (error) {
        console.error('Error fetching recent episode extras from AniList:', error);
        return [];
    }
}

export const TopGenrePostersAnilist = async (genres = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Horror', 'Sci-Fi', 'Romance', 'Slice of Life']) => {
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

        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: topAnimeByGenreCombined,
                variables,
            }),
            next: { revalidate: 60 * 60 * 12 },
        });

        const data = await response.json();
        const resList = data?.data || {};

        const candidatesByGenre = normalizedGenres.map((genre, index) => {
            const list = resList[`g${index + 1}`]?.media;
            return {
                genre,
                media: Array.isArray(list) ? list : [],
            };
        });

        const usedAnimeIds = new Set();

        return candidatesByGenre.map(({ genre, media }) => {
            const picked = media.find((item) => item?.id && !usedAnimeIds.has(item.id)) || media[0] || null;

            if (picked?.id) {
                usedAnimeIds.add(picked.id);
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
    try {
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                query: animeinfo,
                variables: {
                    id: animeid,
                },
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Media;
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
    }
}

export const AdvancedSearch = async (searchvalue, selectedYear = null, seasonvalue = null, formatvalue = null, genrevalue = [], sortbyvalue = null, currentPage = 1) => {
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
        const response = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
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
            }),
            next: { revalidate: 3600 }
        });

        const data = await response.json();
        return data.data.Page;
    } catch (error) {
        console.error('Error fetching search data from AniList:', error);
    }
};
