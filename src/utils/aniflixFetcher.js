
let cachedData = null;

/**
 * Fetches and caches the Aniflix anime data.
 * The data is fetched once per app session and stored in sessionStorage.
 */
export async function getAniflixData() {
  if (cachedData) return cachedData;

  // Check sessionStorage for cached data
  if (typeof window !== 'undefined') {
    const sessionCache = sessionStorage.getItem('aniflix_data_cache');
    if (sessionCache) {
      try {
        cachedData = JSON.parse(sessionCache);
        return cachedData;
      } catch (e) {
        sessionStorage.removeItem('aniflix_data_cache');
      }
    }
  }

  try {
    const response = await fetch('https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt');
    if (!response.ok) throw new Error('Failed to fetch anime data');
    
    const text = await response.text();
    const data = JSON.parse(text);
    
    // Map to a shorter format for fast processing and saving space in sessionStorage
    cachedData = data.map(item => ({
      aid: item.aid,
      name: item.name?.toLowerCase().trim(),
      jname: item.jname?.toLowerCase().trim(),
      poster: item.poster,
      banner: item.banner,
      cname: item.cname,
      cid: item.cid
    }));

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('aniflix_data_cache', JSON.stringify(cachedData));
      } catch (e) {
        console.warn('sessionStorage limit reached, data not cached permanently');
      }
    }
    
    return cachedData;
  } catch (error) {
    console.error('Error fetching Aniflix data:', error);
    return [];
  }
}

/**
 * Matches an anime name against the Aniflix data (strict case-insensitive).
 */
export async function findAniflixMatch(animeName) {
  if (!animeName) return null;
  const data = await getAniflixData();
  const lowerName = animeName.toLowerCase().trim();
  
  return data.find(item => 
    (item.name && item.name === lowerName) || 
    (item.jname && item.jname === lowerName)
  ) || null;
}
