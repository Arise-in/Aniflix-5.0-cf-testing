"use server"
import { fetchPaheAiringPage } from "@/lib/pahe";
import { redis } from "@/lib/rediscache";
import { isZoroEnabled } from "@/utils/serverConfig";
import { getRandomServer, getZoroServers } from "@/utils/serverRuntimeConfig";

async function fetchWithTimeout(url, init = {}, timeoutMs = 6500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const mergedInit = {
        ...init,
        headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; AniflixBot/1.0)',
            ...(init.headers || {})
        },
        signal: controller.signal
    };

    try {
        return await fetch(url, mergedInit);
    } finally {
        clearTimeout(timer);
    }
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = 6500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const mergedInit = {
        ...init,
        headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; AniflixBot/1.0)',
            ...(init.headers || {})
        },
        signal: controller.signal
    };

    try {
        const resp = await fetch(url, mergedInit);
        if (!resp.ok) return null;
        return await resp.json();
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export async function getHomeData() {
    if (!isZoroEnabled()) return null;

    const servers = getZoroServers();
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
    if (!defaultServer?.url) return null;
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

function buildImageProxyUrl(url) {
    if (!url || typeof url !== 'string') return null;
    try {
        const parsed = new URL(url);
        if (parsed.hostname === 'i.animepahe.si') {
            return `/api/imgproxy?url=${encodeURIComponent(url)}`;
        }
    } catch {
        return url;
    }
    return url;
}

function buildAnimePaheAiringUrl(base, page) {
    const clean = normalizeBase(base);
    if (!clean) return null;
    if (/\/api$/i.test(clean)) {
        return `${clean}?m=airing&page=${page}`;
    }
    return `${clean}/api?m=airing&page=${page}`;
}

async function fetchAnimePaheAiringPage(page) {
    const payload = await fetchPaheAiringPage(page);
    return Array.isArray(payload?.data) && payload.data.length > 0 ? payload.data : null;
}

function mapRecentAnimeItem(i) {
    const resolveAnilistId = () => {
        const candidates = [
            i?.anilistId,
            i?.anilist_id,
            i?.aniListId,
            i?.anilistID,
            i?.anilist,
        ];
        for (const candidate of candidates) {
            const num = Number(candidate);
            if (Number.isFinite(num) && num > 0) return num;
        }
        return null;
    };

    const subId = i.episodes?.sub;
    const dubId = i.episodes?.dub;
    const latestEpId = subId || dubId;
    const poster = i?.poster || i?.image || i?.coverImage || null;
    const bannerImage = i?.bannerImage || i?.banner || null;
    const anilistId = resolveAnilistId();

    return {
        ...i,
        id: i.id,
        anilistId,
        title: {
            romaji: i.name,
            english: i.name
        },
        status: i.type,
        format: i.type,
        totalEpisodes: (subId > 10000 ? 0 : subId || 0) + (dubId > 10000 ? 0 : dubId || 0),
        currentEpisode: i.episodes?.sub || i.episodes?.dub || 0,
        coverImage: poster,
        poster,
        bannerImage,
        latestEpisode: latestEpId ? `${i.id}?ep=${latestEpId}` : '',
        source: i?.source || 'zoro',
    };
}

function mapAnimePaheAiringItem(item) {
    if (!item) return null;
    const episodeNumber = parseInt(item.episode ?? item.episode2 ?? item.ep ?? item.episodeNumber, 10) || 0;
    const title = item.anime_title || item.animeTitle || item.title || item.name || '';
    const snapshot = item.snapshot || item.image || item.thumbnail || null;
    const proxiedSnapshot = buildImageProxyUrl(snapshot);
    const createdAt = item.created_at || item.createdAt || null;

    return {
        id: item.id,
        anilistId: null,
        title: {
            romaji: title,
            english: title,
        },
        name: title,
        currentEpisode: episodeNumber || 0,
        episodes: { sub: episodeNumber || 0, dub: 0 },
        coverImage: proxiedSnapshot,
        poster: proxiedSnapshot,
        bannerImage: proxiedSnapshot,
        animePaheEpisodeImage: proxiedSnapshot,
        animePaheEpisodeImageRaw: snapshot,
        animePaheAbsoluteEpisode: episodeNumber || 0,
        createdAt,
        animePaheAnimeId: item.anime_id ?? item.animeId ?? null,
        animePaheEpisodeId: item.id ?? null,
        animePaheSession: item.anime_session ?? null,
        animePaheEpisodeSession: item.session ?? null,
        animePaheFansub: item.fansub ?? null,
        animePaheFiller: item.filler ?? null,
        source: 'animepahe',
    };
}

export async function getRecentEpisodesByPage(page = 1) {
    const safePage = Math.max(1, Number(page) || 1);

    // Primary: AnimePahe airing feed (with Beru fallback)
    const animePaheList = await fetchAnimePaheAiringPage(safePage);
    if (Array.isArray(animePaheList) && animePaheList.length > 0) {
        const mapped = animePaheList.map(mapAnimePaheAiringItem).filter(Boolean);
        if (mapped.length > 0) return mapped;
    }

    if (!isZoroEnabled()) return [];

    // Use a prioritized list of bases for Cloudflare stability
    const zoroBases = Array.from(new Set([
        normalizeBase(process.env.API_ZORO),
        normalizeBase(process.env.ZORO_URI),
        normalizeBase(getRandomServer()?.url),
    ].filter(Boolean))).slice(0, 3); // Limit to top 3 for speed

    const recentPath = `/api/v2/hianime/category/recently-updated?page=${safePage}`;

    // Try in parallel with a shorter timeout for better UX
    const fetchPromises = zoroBases.map(async (base) => {
        try {
            const res = await fetchWithTimeout(
                `${base}${recentPath}`,
                { cache: "no-store" },
                4500 // Faster timeout for parallel attempts
            );
            if (!res.ok) return null;
            const jsonResponse = await res.json();
            const animes = jsonResponse?.data?.animes;
            if (Array.isArray(animes) && animes.length > 0) return animes;
            return null;
        } catch (error) {
            return null;
        }
    });

    try {
        const results = await Promise.all(fetchPromises);
        const firstSuccess = results.find(res => res !== null);
        if (firstSuccess) return firstSuccess.map(mapRecentAnimeItem);
    } catch (err) {
        console.error("Parallel fetch failed for recent episodes", err);
    }

    // Fallback: derive from home endpoint
    for (const base of zoroBases) {
        try {
            const res = await fetchWithTimeout(
                `${base}/api/v2/hianime/home`,
                { cache: "no-store" },
                4500
            );
            if (!res.ok) continue;
            const jsonResponse = await res.json();
            const fallbackAnimes = jsonResponse?.data?.latestEpisodeAnimes;
            if (Array.isArray(fallbackAnimes) && fallbackAnimes.length > 0) {
                return fallbackAnimes.map(mapRecentAnimeItem);
            }
        } catch (error) {
            continue;
        }
    }

    return [];
}

export async function getSchedule(date) {
    if (!isZoroEnabled()) return null;

    const servers = getZoroServers();
    // Prioritize only the top 2 servers for schedule to reduce subrequests on Cloudflare
    const prioritizedServers = servers.slice(0, 2);
    
    for (const server of prioritizedServers) {
        if (!server.url) continue;
        const url = `${server.url}/api/v2/hianime/schedule?date=${date}`;
        
        try {
            const res = await fetchWithTimeout(url, { next: { revalidate: 3600 } }, 5000);
            if (!res.ok) continue;
            
            const jsonResponse = await res.json();
            if (jsonResponse.success) {
                return jsonResponse.data;
            }
        } catch (error) {
            continue;
        }
    }
    return null;
}
