"use server"
import { redis } from '@/lib/rediscache';
import { AnimeInfoAnilist } from '@/lib/Anilistfunctions'
import { searchZoroSlug } from './episode';

export async function getMappings(anilistId) {
    const data = await getInfo(anilistId);
    if (!data) return null;
    
    const title = data.title.english || data.title.romaji || data.title.userPreferred;
    const zoroId = await searchZoroSlug(title);
    
    // Return a simplified mapping object
    return { 
        zoro: { sub: zoroId }, 
        id: data.id, 
        malId: data.idMal, 
        title: data.title.romaji 
    };
}

async function getInfo(id) {
    try {
        let cachedData;
        if (redis) {
            cachedData = await redis.get(`info_v2:${id}`);
            if (!JSON.parse(cachedData) || JSON.parse(cachedData)?.length === 0) {
                await redis.del(`info_v2:${id}`);
                cachedData = null;
            }
        }
        if (cachedData) {
            return JSON.parse(cachedData);
        } else {
            const data = await AnimeInfoAnilist(id);
            const cacheTime = data?.status === 'FINISHED' ? 60 * 60 * 24 * 45 : 60 * 60 * 3;
            if (redis && data !== null && data) {
                await redis.set(`info_v2:${id}`, JSON.stringify(data), "EX", cacheTime);
            }
            return data;
        }
    } catch (error) {
        console.error("Error fetching info: ", error);
        return null;
    }
}
