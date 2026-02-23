"use server"
import { redis } from "@/lib/rediscache";
import { getRandomServer, getServers } from "@/utils/serverConfig";

export async function getHomeData() {
    const servers = getServers();
    const shuffledServers = [...servers].sort(() => Math.random() - 0.5);
    
    for (const server of shuffledServers) {
        if (!server.url) continue; // skip servers without a base URL (e.g. Aniflix embed-only servers)
        const url = `${server.url}/api/v2/hianime/home`;
        
        try {
            const res = await fetch(url, { next: { revalidate: 3600 } });
            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            
            const jsonResponse = await res.json();
            if (jsonResponse.success) {
                return jsonResponse.data;
            }
        } catch (error) {
            console.error(`Error fetching home data from ${server.name}:`, error);
            continue; // Try next server
        }
    }
    
    // Fallback to default if all configured servers fail
    const defaultServer = getRandomServer();
    try {
        const res = await fetch(`${defaultServer.url}/api/v2/hianime/home`);
        const jsonResponse = await res.json();
        return jsonResponse.data;
    } catch (error) {
        console.error("All servers failed to fetch home data:", error);
        return null;
    }
}

export async function getRecentEpisodes() {
    const url = `${process.env.API_ZORO}/api/v2/hianime/category/recently-updated`;
    
    try {
        const res = await fetch(url);
        const jsonResponse = await res.json();

        const { data } = jsonResponse;
        
        if (!data || !data.animes) {
            return [];
        }
        
        return data.animes.map((i) => {
            // In recently-updated, sub/dub often contain the latest episode IDs
            const subId = i.episodes?.sub;
            const dubId = i.episodes?.dub;
            const latestEpId = subId || dubId;
            
            return {
                ...i,
                id: i.id,
                title: {
                    romaji: i.name,
                    english: i.name
                },
                status: i.type,
                format: i.type,
                // If the numbers are huge, they are likely IDs, not counts
                totalEpisodes: (subId > 10000 ? 0 : subId || 0) + (dubId > 10000 ? 0 : dubId || 0),
                currentEpisode: i.episodes?.sub || i.episodes?.dub || 0,
                coverImage: i.poster,
                latestEpisode: latestEpId ? `${i.id}?ep=${latestEpId}` : ''
            };
        });
    } catch (error) {
        console.error("Error fetching Recent Episodes:", error);
        return [];
    }
}

export async function getSchedule(date) {
    const servers = getServers();
    const shuffledServers = [...servers].sort(() => Math.random() - 0.5);
    
    for (const server of shuffledServers) {
        if (!server.url) continue; // skip servers without a base URL
        const url = `${server.url}/api/v2/hianime/schedule?date=${date}`;
        
        try {
            const res = await fetch(url, { next: { revalidate: 3600 } });
            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            
            const jsonResponse = await res.json();
            if (jsonResponse.success) {
                return jsonResponse.data;
            }
        } catch (error) {
            console.error(`Error fetching schedule from ${server.name}:`, error);
            continue;
        }
    }
    return null;
}
