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

    // ── Launch Miruro fetch immediately in parallel with AniList ─────────────
    // Miruro's pipe works from CF Pages; AniList direct may be blocked.
    // Starting both at t=0 means we pay no extra latency for the fallback.
    const miruroPromise = fetchMiruroInfo(animeid).catch(err => {
        console.warn('[watch] Miruro info fetch failed:', err?.message || err);
        return null;
    });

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
            timeoutMs: options?.timeoutMs || 6000,
        });

        if (!data?.data?.Media) {
            throw new Error(`Anime not found: ${animeid}`);
        }
        return sanitizeAnilistMedia(data.data.Media, hideAdultContent);
    } catch (error) {
        console.error('[watch] AniList info fetch failed, checking Miruro:', error?.message || error);
        try {
            const miruroData = await miruroPromise;
            if (miruroData) {
                console.log('[watch] Using Miruro info for:', animeid);
                return sanitizeAnilistMedia(miruroData, hideAdultContent);
            }
        } catch (miruroError) {
            console.error('[watch] Miruro info also failed:', miruroError?.message || miruroError);
        }
        return getFallbackAnimeInfo(animeid, hideAdultContent);
    }
};
