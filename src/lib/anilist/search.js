"use server"
import { advancedsearch } from "../queries/search";
import { fetchAnilistJson } from "../anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from "../contentFilter";
import { getFallbackSearchPage } from "../anilistFallback";
import { fetchMiruroSearch, fetchMiruroFilter } from "../miruro";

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
    const selectedYear = Number.isFinite(Number(secondArg)) && Number(secondArg) > 1000 ? Number(secondArg) : null;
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
    const variables = {
        page,
        type: "ANIME",
        ...normalizedSearchParams,
    };

    // Priority 1: Direct AniList GraphQL Query
    try {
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

        return {
            pageInfo,
            media,
        };
    } catch (error) {
        console.warn('AniList direct GraphQL search query failed, falling back to Miruro direct API:', error.message || error);
        
        // Priority 2: Miruro Direct API Fallback
        try {
            let miruroData = null;
            const search = variables.search || "";
            const hasFilters = Object.keys(variables).some(k => k !== "search" && k !== "page" && k !== "type");

            if (search && !hasFilters) {
                console.log('Fetching search from Miruro direct API fallback:', search);
                miruroData = await fetchMiruroSearch(search, page, 20);
            } else if (hasFilters) {
                // Map variables to Miruro filter parameters
                const filterParams = {
                    page,
                    perPage: 20,
                };
                if (search) filterParams.query = search; // Pass query if supported
                if (variables.genres && variables.genres.length > 0) {
                    filterParams.genre = variables.genres[0]; // Wrapper takes first genre
                }
                if (variables.tags && variables.tags.length > 0) {
                    filterParams.tag = variables.tags[0]; // Wrapper takes first tag
                }
                if (variables.seasonYear) {
                    filterParams.year = variables.seasonYear;
                }
                if (variables.season) {
                    filterParams.season = variables.season.toLowerCase();
                }
                if (variables.format) {
                    // Wrapper takes format as string, e.g. "TV"
                    filterParams.format = Array.isArray(variables.format) ? variables.format[0] : variables.format;
                }
                if (variables.sort) {
                    // Map AniList sort to Miruro sort
                    filterParams.sort = Array.isArray(variables.sort) ? variables.sort[0] : variables.sort;
                }
                
                console.log('Fetching filtered results from Miruro direct API fallback:', filterParams);
                miruroData = await fetchMiruroFilter(filterParams);
            }

            if (miruroData && Array.isArray(miruroData.results)) {
                const media = filterContentList(miruroData.results, hideAdultContent);
                const total = miruroData.total || media.length;
                const perPage = miruroData.perPage || 20;
                const lastPage = Math.ceil(total / perPage);
                const pageInfo = {
                    total,
                    currentPage: miruroData.page || page,
                    lastPage,
                    hasNextPage: miruroData.hasNextPage || false,
                    perPage,
                };
                return {
                    pageInfo,
                    media,
                };
            }
        } catch (miruroError) {
            console.error('Error fetching search data from Miruro fallback:', miruroError);
        }

        // Priority 3: Hardcoded local dataset fallback
        return getFallbackSearchPage({
            ...fallbackArgs,
            hideAdultContent,
        });
    }
};
