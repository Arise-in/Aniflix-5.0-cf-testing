"use server"
import { schedule, topUpcoming, recentEpisodeExtrasByIds, notifications } from "../queries/misc";
import { fetchAnilistJson, requestAniListJson } from "../anilistFetch";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from "../contentFilter";
import { getFallbackRecentEpisodeExtras } from "../anilistFallback";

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
        console.error('Error in GetScheduleAnilist:', error);
        return [];
    }
};

export const GetRecentEpisodeExtrasAnilist = async (ids) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = `anilist:extras:${ids.join(',')}`;
        const data = await fetchAnilistJson({
            query: recentEpisodeExtrasByIds,
            variables: { ids },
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
