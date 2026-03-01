"use server"
import { redis } from "@/lib/rediscache";
import { getRandomServer, getServers, getZoroKeys } from "@/utils/serverConfig";

async function fetchWithTimeout(url, init = {}, timeoutMs = 6500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

export async function getHomeData() {
    const servers = getServers();
    const shuffledServers = [...servers].sort(() => Math.random() - 0.5);
    
    for (const server of shuffledServers) {
        if (!server.url) continue; // skip servers without a base URL (e.g. Aniflix embed-only servers)
        const url = `${server.url}/api/v2/hianime/home`;
        
        try {
            const res = await fetchWithTimeout(url, { next: { revalidate: 3600 } }, 7000);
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
        const res = await fetchWithTimeout(`${defaultServer.url}/api/v2/hianime/home`, {}, 7000);
        const jsonResponse = await res.json();
        return jsonResponse.data;
    } catch (error) {
        console.error("All servers failed to fetch home data:", error);
        return null;
    }
}

export async function getRecentEpisodes() {
    return getRecentEpisodesByPage(1);
}

function normalizeBase(url) {
    if (!url || typeof url !== 'string') return '';
    return url.trim().replace(/\/+$/, '');
}

function mapRecentAnimeItem(i) {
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
        totalEpisodes: (subId > 10000 ? 0 : subId || 0) + (dubId > 10000 ? 0 : dubId || 0),
        currentEpisode: i.episodes?.sub || i.episodes?.dub || 0,
        coverImage: i.poster,
        latestEpisode: latestEpId ? `${i.id}?ep=${latestEpId}` : ''
    };
}

export async function getRecentEpisodesByPage(page = 1) {
    const safePage = Math.max(1, Number(page) || 1);
    const zoroBases = Array.from(new Set([
        ...getZoroKeys().map(normalizeBase),
        normalizeBase(process.env.API_ZORO),
        normalizeBase(process.env.ZORO_URI),
        normalizeBase(getRandomServer()?.url),
    ].filter(Boolean)));

    const recentPath = `/api/v2/hianime/category/recently-updated?page=${safePage}`;

    for (const base of zoroBases) {
        try {
            const res = await fetchWithTimeout(
                `${base}${recentPath}`,
                { cache: "no-store", next: { revalidate: 0 } },
                6000
            );
            if (!res.ok) continue;
            const jsonResponse = await res.json();
            const animes = jsonResponse?.data?.animes;
            if (Array.isArray(animes) && animes.length > 0) {
                return animes.map(mapRecentAnimeItem);
            }
        } catch (error) {
            console.error(`Error fetching Recent Episodes page ${safePage} from ${base}:`, error);
            continue;
        }
    }

    // Fallback: derive from home endpoint when recently-updated page is unavailable
    for (const base of zoroBases) {
        try {
            const res = await fetchWithTimeout(
                `${base}/api/v2/hianime/home`,
                { cache: "no-store", next: { revalidate: 0 } },
                6000
            );
            if (!res.ok) continue;
            const jsonResponse = await res.json();
            const fallbackAnimes = jsonResponse?.data?.latestEpisodeAnimes;
            if (Array.isArray(fallbackAnimes) && fallbackAnimes.length > 0) {
                return fallbackAnimes.map(mapRecentAnimeItem);
            }
        } catch (error) {
            console.error(`Error fetching home fallback for recent episodes from ${base}:`, error);
            continue;
        }
    }

    return [];
}

export async function getSchedule(date) {
    const servers = getServers();
    const shuffledServers = [...servers].sort(() => Math.random() - 0.5);
    
    for (const server of shuffledServers) {
        if (!server.url) continue; // skip servers without a base URL
        const url = `${server.url}/api/v2/hianime/schedule?date=${date}`;
        
        try {
            const res = await fetchWithTimeout(url, { next: { revalidate: 3600 } }, 7000);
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
