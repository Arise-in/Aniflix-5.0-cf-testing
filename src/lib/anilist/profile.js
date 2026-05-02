"use server"
import { userprofile, userFullProfile, updatelist } from "../queries/profile";
import { fetchAnilistJson } from "../anilistFetch";
import { requestAniListJson } from "../anilistGateway";
import { cookies } from "next/headers";
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from "../contentFilter";

const ONE_HOUR = 60 * 60;

function shouldHideAdultContent() {
    try {
        return cookies().get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    } catch {
        return false;
    }
}

export const GetUserProfileAnilist = async (username, status = null) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = `anilist:profile:${username}:${status || 'all'}`;
        const data = await fetchAnilistJson({
            query: userprofile,
            variables: { username, status },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        const collection = data?.data?.MediaListCollection || {};
        if (collection.lists) {
            collection.lists = collection.lists.map(list => ({
                ...list,
                entries: filterContentList(list.entries || [], hideAdultContent)
            }));
        }
        return collection;
    } catch (error) {
        console.error('Error in GetUserProfileAnilist:', error);
        return null;
    }
};

export const GetUserFullProfileAnilist = async (username) => {
    const hideAdultContent = shouldHideAdultContent();
    try {
        const cacheKey = `anilist:fullprofile:${username}`;
        const data = await fetchAnilistJson({
            query: userFullProfile,
            variables: { username },
            cacheKey,
            ttlSeconds: ONE_HOUR,
            revalidateSeconds: ONE_HOUR,
        });

        const user = data?.data?.User || null;
        const collection = data?.data?.MediaListCollection || {};
        if (collection.lists) {
            collection.lists = collection.lists.map(list => ({
                ...list,
                entries: filterContentList(list.entries || [], hideAdultContent)
            }));
        }
        return { user, collection };
    } catch (error) {
        console.error('Error in GetUserFullProfileAnilist:', error);
        return null;
    }
};

export const UpdateMediaListEntryAnilist = async (variables, token) => {
    try {
        const result = await requestAniListJson({
            query: updatelist,
            variables,
            authorization: `Bearer ${token}`
        });
        return result.json?.data?.SaveMediaListEntry || null;
    } catch (error) {
        console.error('Error updating media list:', error);
        return null;
    }
};
