"use server"
import { trending, animeinfo, advancedsearch, top100anime, seasonal, popular, movies, mediaByIds, topUpcoming, recentEpisodeExtrasByIds, topAnimeByGenre } from "./anilistqueries";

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
        }, { next: { revalidate: 3600 } });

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
        // }, { cache: "no-store" });
    }, { next: { revalidate: 3600 } });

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
        // }, { cache: "no-store" });
    }, { next: { revalidate: 3600 } });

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
        }, { next: { revalidate: 3600 } });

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
        }, { next: { revalidate: 3600 } });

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
        }, { next: { revalidate: 3600 } });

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

export const TopGenrePostersAnilist = async (genres = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Sci-Fi', 'Romance']) => {
    if (!Array.isArray(genres) || genres.length === 0) return [];

    const normalizedGenres = [...new Set(
        genres
            .map((genre) => (typeof genre === 'string' ? genre.trim() : ''))
            .filter(Boolean)
    )];

    if (normalizedGenres.length === 0) return [];

    try {
        const candidatesByGenre = await Promise.all(
            normalizedGenres.map(async (genre) => {
                try {
                    const response = await fetch('https://graphql.anilist.co', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Accept: 'application/json',
                        },
                        body: JSON.stringify({
                            query: topAnimeByGenre,
                            variables: {
                                genre,
                                perPage: 15,
                            },
                        }),
                        next: { revalidate: 60 * 60 * 12 },
                    });

                    const data = await response.json();
                    const list = data?.data?.Page?.media;
                    return {
                        genre,
                        media: Array.isArray(list) ? list : [],
                    };
                } catch {
                    return { genre, media: [] };
                }
            })
        );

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
        // }, { cache: "no-store" });
    }, { next: { revalidate: 3600 } });

        const data = await response.json();
        return data.data.Media;
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
    }
}

export const AdvancedSearch = async (searchvalue, selectedYear=null, seasonvalue=null, formatvalue=null, genrevalue=[], sortbyvalue=null, currentPage=1) => {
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
        });

        const data = await response.json();
        return data.data.Page;
    } catch (error) {
        console.error('Error fetching search data from AniList:', error);
    }
};
