import { redis } from "@/lib/rediscache";

const JIKAN_API_BASE = "https://api.jikan.moe/v4";

async function fetchJikanPage(malId, page) {
  try {
    const res = await fetch(`${JIKAN_API_BASE}/anime/${malId}/episodes?page=${page}`, {
      headers: { "User-Agent": "Arise-Anime-App" },
    });
    if (!res.ok) {
       return null;
    }
    return await res.json();
  } catch (e) {
    return null;
  }
}

export async function fetchAllJikanEpisodes(malId) {
   if (!malId) return new Map();
   
   const cacheKey = `jikan_episodes:${malId}`;
   
   try {
     const cachedStr = await redis.get(cacheKey);
     if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        return new Map(cached);
     }
   } catch {}

   const map = new Map();
   let page = 1;
   let hasNextPage = true;

   while (hasNextPage) {
      const data = await fetchJikanPage(malId, page);
      if (!data || !data.data) break;

      for (const ep of data.data) {
         if (ep.mal_id) {
            map.set(ep.mal_id, {
               filler: ep.filler,
               recap: ep.recap,
               score: ep.score,
               title: ep.title,
            });
         }
      }

      hasNextPage = data.pagination?.has_next_page;
      page++;
      
      if (hasNextPage) {
         await new Promise(r => setTimeout(r, 350));
      }
   }

   if (map.size > 0) {
      try {
         await redis.set(cacheKey, JSON.stringify(Array.from(map.entries())), "EX", 86400 * 7);
      } catch {}
   }

   return map;
}
