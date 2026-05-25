"use server"
import { animeinfo } from "../queries/watch";
import { fetchAnilistJson } from "../anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, sanitizeAnilistMedia } from "../contentFilter";
import { getFallbackAnimeInfo } from "../anilistFallback";
import { getAnimetsuAnimeDetails } from "../animetsu";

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
    
    // Priority 1: Try Animetsu /api/anime/[id]
    try {
        const animetsuData = await getAnimetsuAnimeDetails(animeid);
        if (animetsuData) {
            return sanitizeAnilistMedia(animetsuData, hideAdultContent);
        }
    } catch (err) {
        console.warn(`[AniList Watch Client] Animetsu detail fetch failed for ${animeid}, falling back to GraphQL...`, err);
    }

    // Priority 2: Fallback to original AniList GraphQL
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
