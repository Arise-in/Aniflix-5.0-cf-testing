"use server"
import { advancedsearch } from "../queries/search";
import { fetchAnilistJson } from "../anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from "../contentFilter";
import { getFallbackSearchPage } from "../anilistFallback";

const ONE_HOUR = 60 * 60;

function shouldHideAdultContent() {
    try {
        return cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    } catch {
        return false;
    }
}

function normalizeEnumValue(value) {
    const raw = String(value || "").trim();
    return raw ? raw.toUpperCase() : null;
}

function splitGenreFilters(genrevalue = []) {
    const genres = [];
    const tags = [];

    if (!Array.isArray(genrevalue)) {
        return { genres, tags };
    }

    for (const entry of genrevalue) {
        const value = String(entry?.value || entry?.name || "").trim();
        if (!value) continue;
        if (entry?.type === "tags") tags.push(value);
        else genres.push(value);
    }

    return { genres, tags };
}

function normalizeAdvancedSearchArgs(args) {
    const [
        firstArg = {},
        secondArg = 1,
        seasonvalue = null,
        formatvalue = null,
        genrevalue = [],
        sortbyvalue = null,
        currentPage = 1,
    ] = args;

    if (firstArg && typeof firstArg === "object" && !Array.isArray(firstArg)) {
        return {
            variables: firstArg,
            page: Math.max(1, Number(secondArg) || 1),
            fallbackArgs: {
                searchvalue: firstArg.search || "",
                selectedYear: firstArg.seasonYear || null,
                seasonvalue: firstArg.season || null,
                formatvalue: Array.isArray(firstArg.format) ? firstArg.format[0] : firstArg.format || null,
                genrevalue: [
                    ...(firstArg.genres || []).map((value) => ({ type: "genres", value })),
                    ...(firstArg.tags || []).map((value) => ({ type: "tags", value })),
                ],
                sortbyvalue: Array.isArray(firstArg.sort) ? firstArg.sort[0] : firstArg.sort || null,
                currentPage: Math.max(1, Number(secondArg) || 1),
            },
        };
    }

    const searchvalue = String(firstArg || "").trim();
    const selectedYear = Number.isFinite(Number(secondArg)) ? Number(secondArg) : null;
    const variables = {};

    if (searchvalue) variables.search = searchvalue;
    if (selectedYear) variables.seasonYear = selectedYear;

    const season = normalizeEnumValue(seasonvalue);
    if (season) variables.season = season;

    const format = normalizeEnumValue(formatvalue);
    if (format) variables.format = [format];

    const sort = normalizeEnumValue(sortbyvalue);
    if (sort) variables.sort = [sort];

    const filters = splitGenreFilters(genrevalue);
    if (filters.genres.length > 0) variables.genres = filters.genres;
    if (filters.tags.length > 0) variables.tags = filters.tags;

    const page = Math.max(1, Number(currentPage) || 1);

    return {
        variables,
        page,
        fallbackArgs: {
            searchvalue,
            selectedYear,
            seasonvalue,
            formatvalue,
            genrevalue,
            sortbyvalue,
            currentPage: page,
        },
    };
}

export const AdvancedSearchAnilist = async (...args) => {
    const hideAdultContent = shouldHideAdultContent();
    const { variables: normalizedSearchParams, page, fallbackArgs } = normalizeAdvancedSearchArgs(args);

    // Attempt Animetsu fetch first if there's a simple search query
    const { animetsuService, fetchWithAnimetsuFallback } = require('@/lib/animetsuService');
    const searchQuery = fallbackArgs?.searchvalue || normalizedSearchParams?.search;

    try {
        const fallbackLegacyFetcher = async () => {
            const variables = {
                page,
                type: "ANIME",
                ...normalizedSearchParams,
            };
            const cacheKey = `anilist:search:${JSON.stringify(variables)}`;
            const data = await fetchAnilistJson({
                query: advancedsearch,
                variables,
                cacheKey,
                ttlSeconds: ONE_HOUR,
                revalidateSeconds: ONE_HOUR,
            });
            const pageInfo = data?.data?.Page?.pageInfo || {};
            const media = filterContentList(data?.data?.Page?.media || [], hideAdultContent);
            return { pageInfo, media };
        };

        if (searchQuery) {
            const animetsuDataResult = await fetchWithAnimetsuFallback(
                (signal) => animetsuService.search(searchQuery, signal),
                fallbackLegacyFetcher
            );

            if (animetsuDataResult.source === 'animetsu') {
                const results = animetsuDataResult.data?.results || animetsuDataResult.data?.animes || [];
                return {
                    pageInfo: {
                        total: results.length,
                        perPage: results.length,
                        currentPage: 1,
                        lastPage: 1,
                        hasNextPage: false
                    },
                    media: filterContentList(results.map(item => ({
                        id: item.anilist_id || item.id,
                        anilistId: item.anilist_id || item.id,
                        title: item.name || item.title || {},
                        coverImage: {
                            large: item.poster || item.cover_image?.large,
                            extraLarge: item.poster || item.cover_image?.extraLarge || item.cover_image?.large,
                        },
                        description: item.description || '',
                        genres: item.genres || [],
                        status: item.status || null,
                        format: item.format || item.type || null,
                        episodes: item.episodes?.sub || item.total_eps || null,
                    })), hideAdultContent)
                };
            } else {
                return animetsuDataResult.data;
            }
        }

        // If no simple query, run the standard AniList advanced search
        return await fallbackLegacyFetcher();
    } catch (error) {
        console.error('Error in AdvancedSearchAnilist:', error);
        return getFallbackSearchPage({
            ...fallbackArgs,
            hideAdultContent,
        });
    }
};
