"use server"
import { animeinfo } from "../queries/watch";
import { fetchAnilistJson } from "../anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, sanitizeAnilistMedia } from "../contentFilter";
import { getFallbackAnimeInfo } from "../anilistFallback";

const ONE_HOUR = 60 * 60;
const SIX_HOURS = 6 * ONE_HOUR;

function shouldHideAdultContent() {
    try {
        return cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    } catch {
        return false;
    }
}

export const AnimeInfoAnilist = async (animeid, options = {}) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = `anilist:info_v2:${animeid}`;
        const data = await fetchAnilistJson({
            query: animeinfo,
            variables: {
                id: animeid,
            },
            cacheKey,
            ttlSeconds: SIX_HOURS,
            revalidateSeconds: ONE_HOUR,
            timeoutMs: options?.timeoutMs,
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
