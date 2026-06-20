"use server"
import { schedule, topUpcoming, recentEpisodeExtrasByIds, notifications } from "../queries/misc";
import { fetchAnilistJson } from "../anilistFetch";
import { requestAniListJson } from "../anilistGateway";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from "../contentFilter";
import { getFallbackRecentEpisodeExtras } from "../anilistFallback";
import { fetchMiruroSchedule } from "../miruro";

const ONE_HOUR = 60 * 60;

function shouldHideAdultContent() {
    try {
        return cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    } catch {
        return false;
    }
}

export const GetScheduleAnilist = async (from, to, page = 1) => {
    const hideAdultContent = shouldHideAdultContent();
    
    // Priority 1: Direct AniList GraphQL Query
    try {
        const cacheKey = `anilist:schedule:${from}:${to}:${page}`;
        const data = await fetchAnilistJson({
            query: schedule,
            variables: { from, to, page, perPage: 50 },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });
        const schedules = data?.data?.Page?.airingSchedules || [];
        return filterContentList(schedules, hideAdultContent);
    } catch (error) {
        console.warn('AniList direct schedule query failed, falling back to Miruro direct API:', error.message || error);
        
        // Priority 2: Miruro Direct API Fallback
        try {
            console.log('Fetching schedule from Miruro direct API as fallback, page:', page);
            const miruroData = await fetchMiruroSchedule(page, 50);
            if (miruroData && Array.isArray(miruroData.results)) {
                // Re-wrap to match AniList's nested schedule structure: { episode, airingAt, timeUntilAiring, media }
                const schedules = miruroData.results.map(item => {
                    const media = {
                        id: item.id,
                        title: item.title,
                        coverImage: item.coverImage,
                        bannerImage: item.bannerImage,
                        format: item.format,
                        season: item.season,
                        seasonYear: item.seasonYear,
                        episodes: item.episodes,
                        duration: item.duration,
                        status: item.status,
                        averageScore: item.averageScore,
                        meanScore: item.meanScore,
                        popularity: item.popularity,
                        favourites: item.favourites,
                        genres: item.genres,
                        source: item.source,
                        countryOfOrigin: item.countryOfOrigin,
                        isAdult: item.isAdult,
                        studios: item.studios,
                        nextAiringEpisode: item.nextAiringEpisode,
                        startDate: item.startDate,
                        endDate: item.endDate
                    };
                    return {
                        episode: item.next_episode || item.episode,
                        airingAt: item.airingAt,
                        timeUntilAiring: item.timeUntilAiring,
                        media
                    };
                });
                
                // Filter by time range if requested
                const filteredByTime = schedules.filter(item => {
                    if (from && item.airingAt < from) return false;
                    if (to && item.airingAt > to) return false;
                    return true;
                });
                
                return filterContentList(filteredByTime, hideAdultContent);
            }
        } catch (miruroError) {
            console.error('Error fetching schedule data from Miruro fallback:', miruroError);
        }

        // Priority 3: Fallback empty array
        return [];
    }
};

export const GetRecentEpisodeExtrasByIdsAnilist = async (ids) => {
    if (!ids || ids.length === 0) return [];
    try {
        const sortedIds = [...ids].map(id => Number(id)).filter(Number.isFinite).sort((a, b) => a - b);
        const data = await fetchAnilistJson({
            query: `query($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids) { id bannerImage coverImage { large extraLarge } title { english romaji userPreferred } format episodes nextAiringEpisode { episode airingAt } } } }`,
            variables: { ids: sortedIds },
            cacheKey: `anilist:extras:${sortedIds.join(',')}`,
            ttlSeconds: 3600,
        });
        return data?.data?.Page?.media || [];
    } catch (error) {
        console.error('Error in GetRecentEpisodeExtrasByIdsAnilist:', error);
        return [];
    }
};

export const GetRecentEpisodeExtrasAnilist = async (ids) => {
    if (!ids || ids.length === 0) return [];
    const hideAdultContent = shouldHideAdultContent();
    try {
        const sortedIds = [...ids].map(id => Number(id)).filter(Number.isFinite).sort((a, b) => a - b);
        const cacheKey = `anilist:extras:${sortedIds.join(',')}`;
        const data = await fetchAnilistJson({
            query: recentEpisodeExtrasByIds,
            variables: { ids: sortedIds },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });
        const media = data?.data?.Page?.media || [];
        return filterContentList(media, hideAdultContent);
    } catch (error) {
        console.error('Error in GetRecentEpisodeExtrasAnilist:', error);
        return getFallbackRecentEpisodeExtras(ids);
    }
};

export const GetNotificationsAnilist = async (page = 1, token) => {
    try {
        const result = await requestAniListJson({
            query: notifications,
            variables: { page },
            authorization: `Bearer ${token}`
        });
        return result.json?.data?.Page || null;
    } catch (error) {
        console.error('Error fetching notifications:', error);
        return null;
    }
};
