import { notifications, playeranimeinfo, userlists, userprofile, userFullProfile } from "./anilistqueries";
import { toast } from 'sonner';

const GraphQlClient = async (token, query, variables) => {
    const executeFetch = async (targetUrl) => {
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

    const isSuccessful = (res, data) => {
        if (!res || !res.ok || !data) return false;
        if (res.status === 403) return false;
        if (data.errors && data.errors.some(err => String(err.message || "").toLowerCase().includes("block") || err.status === 403)) {
            return false;
        }
        return true;
    };

    const host = typeof window !== "undefined" ? window.location.host || "" : "";
    const isWorkingDomain = host.includes("arise.aniflix.uno") || host.includes("localhost") || host.includes("127.0.0.1");
    
    const urlsToTry = [];
    if (isWorkingDomain) {
        urlsToTry.push("https://graphql.anilist.co");
        urlsToTry.push("/api/anilist/proxy");
    } else {
        urlsToTry.push("/api/anilist/proxy");
        urlsToTry.push("https://graphql.anilist.co");
    }
    
    if (!host.includes("arise.aniflix.uno")) {
        urlsToTry.push("https://arise.aniflix.uno/api/anilist/proxy");
    }

    let lastError = null;
    for (const url of urlsToTry) {
        try {
            const response = await executeFetch(url);
            const data = await response.json().catch(() => null);
            if (isSuccessful(response, data)) {
                if (data.errors) {
                    console.error("[AniList GraphQL Error]", data.errors);
                }
                return data;
            }
        } catch (error) {
            console.warn(`[AniList client] Fetch to ${url} failed:`, error.message);
            lastError = error;
        }
    }
    throw lastError || new Error("All AniList connection attempts failed");
};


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
