import { notifications, playeranimeinfo, userlists, userprofile, userFullProfile } from "./anilistqueries";
import { toast } from 'sonner';

const getAnilistProxy = () => {
    if (typeof window !== "undefined") {
        const host = window.location.host || "";
        if (host.includes("aniflix.uno") && !host.includes("arise.aniflix.uno")) {
            return "https://arise.aniflix.uno/api/anilist/proxy";
        }
    }
    return "/api/anilist/proxy";
};

const getAnilistUrl = () => {
    if (typeof window !== "undefined") {
        const host = window.location.host || "";
        if (host.includes("aniflix.uno") && !host.includes("arise.aniflix.uno")) {
            return "https://arise.aniflix.uno/api/anilist/proxy";
        }
    }
    return "https://graphql.anilist.co";
};

const GraphQlClient = async (token, query, variables) => {
    const executeFetch = async (isProxy) => {
        const targetUrl = getCosmeticProxyOrUrl(isProxy);
        const isGet = targetUrl.startsWith("http") && targetUrl.includes("arise.aniflix.uno");
        const fetchUrl = isGet
            ? `${targetUrl}?query=${encodeURIComponent(query)}&variables=${encodeURIComponent(JSON.stringify(variables || {}))}`
            : targetUrl;

        return await fetch(fetchUrl, {
            method: isGet ? "GET" : "POST",
            headers: {
                Accept: 'application/json',
                ...(!isGet && { "Content-Type": "application/json" }),
                ...(token && { Authorization: "Bearer " + token }),
            },
            ...(!isGet && { body: JSON.stringify({ query, variables }) }),
        });
    };

    try {
        const response = await executeFetch(true);

        let data = null;
        try {
            data = await response.json();
        } catch {
            // failed to parse
        }

        const isBlocked = response.status === 403 || 
            (data?.errors && data.errors.some(err => 
                String(err.message || "").toLowerCase().includes("block") || err.status === 403
            ));

        if (isBlocked || !response.ok || !data) {
            console.warn("[AniList Proxy] Proxy failed/blocked. Falling back to direct AniList API query.");
            const directResponse = await executeFetch(false);
            data = await directResponse.json();
        }

        if (data.errors) {
            console.error("[AniList GraphQL Error]", data.errors);
        }
        return data;
    } catch (error) {
        console.error("[AniList GraphQL Exception]", error.message);
        try {
            console.warn("[AniList Proxy] Exception occurred. Falling back to direct AniList API query.");
            const directResponse = await executeFetch(false);
            return await directResponse.json();
        } catch (fallbackError) {
            console.error("[AniList Direct Fallback Exception]", fallbackError.message);
            throw error;
        }
    }
};

function getCosmeticProxyOrUrl(isProxy) {
    return isProxy ? getAnilistProxy() : getAnilistUrl();
}


export const Usernotifications = async (token, currentPage) => {
    try {
        const data = await GraphQlClient(token, notifications, {
            page: currentPage,
            perPage: 15,
        });
        return data?.data?.Page;
    } catch (error) {
        console.error('Error fetching notifications from AniList:', error);
    }
}


export const WatchPageInfo = async (token, animeid) => {
    try {
        const data = await GraphQlClient(token, playeranimeinfo, {
            id: animeid,
        });
        return data?.data?.Media;
    } catch (error) {
        console.error('Error fetching data from AniList:', error);
    }
}

export const getUserLists = async (token, id) => {
    const res = await GraphQlClient(token, userlists, { id });
    return res?.data?.Media?.mediaListEntry;
};

export const saveProgress = async (token, id, progress) => {
    const updatelistprogress = `
    mutation($mediaId: Int, $progress: Int, $progressVolumes: Int) {
      SaveMediaListEntry(mediaId: $mediaId, progress: $progress, progressVolumes: $progressVolumes) {
        id
        mediaId
        progress
        status
      }
    }
  `;
  const variables = {
    mediaId : id,
    progress: progress,
    progressVolumes: 0
  }
  try {
    const res = await GraphQlClient(token, updatelistprogress, variables);
    toast.success("Episode progress saved successfully");
  } catch (error) {
    console.log("An error occurred while updating list");
    toast.error("An error occurred while updating list");
  }
}

export const UserProfile = async (token, username) => {
    const res = await GraphQlClient(token, userprofile, { username });
    return res.data.MediaListCollection;
}

export const UserFullProfile = async (token, username) => {
    try {
        const res = await GraphQlClient(token, userFullProfile, { username });
        if (!res?.data) {
            console.error("[UserFullProfile] No data returned", res);
            return null;
        }
        return {
            user: res.data.User,
            lists: res.data.MediaListCollection?.lists || [],
        };
    } catch (error) {
        console.error("[UserFullProfile] Error:", error.message);
        return null;
    }
}
