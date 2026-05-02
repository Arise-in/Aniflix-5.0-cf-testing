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

export const AdvancedSearchAnilist = async (searchParams, page = 1) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const variables = {
            page,
            type: "ANIME",
            ...searchParams,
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

        return {
            pageInfo,
            media,
        };
    } catch (error) {
        console.error('Error in AdvancedSearchAnilist:', error);
        return getFallbackSearchPage();
    }
};
