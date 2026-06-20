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

import { fetchMiruroInfo } from "../miruro";

export const AnimeInfoAnilist = async (animeid, options = {}) => {
    const hideAdultContent = shouldHideAdultContent();
    
    // Priority 1: Miruro Direct API
    try {
        console.log('Fetching from Miruro direct as primary for info:', animeid);
        const miruroData = await fetchMiruroInfo(animeid);
        if (miruroData) {
            return sanitizeAnilistMedia(miruroData, hideAdultContent);
        }
    } catch (miruroError) {
        console.warn('Miruro primary fetch failed, falling back to AniList direct GraphQL:', miruroError);
    }

    // Priority 2: Direct AniList Query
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
            throw new Error(`Anime not found in AniList: ${animeid}`);
        }
        return sanitizeAnilistMedia(data.data.Media, hideAdultContent);
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
        
        // Priority 3: Miruro secure pipe fallback
        try {
            console.log('Attempting Miruro pipe fallback for info:', animeid);
            const miruroData = await fetchMiruroInfo(animeid);
            if (miruroData) return sanitizeAnilistMedia(miruroData, hideAdultContent);
        } catch (miruroError) {
            console.error('Error fetching data from Miruro fallback:', miruroError);
        }

        // Priority 4: Hardcoded local dataset fallback
        return getFallbackAnimeInfo(animeid, hideAdultContent);
    }
}
