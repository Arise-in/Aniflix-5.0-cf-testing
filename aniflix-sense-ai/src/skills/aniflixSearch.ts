import { AnimeItem } from '@/context/AniflixContext';

export function searchByGenre(catalog: AnimeItem[], genres: string[]): AnimeItem[] {
  const lowerGenres = genres.map(g => g.toLowerCase());
  return catalog.filter(item => {
    const itemGenres = (item.genre || '').toLowerCase();
    return lowerGenres.some(g => itemGenres.includes(g));
  }).slice(0, 12);
}

export function fuzzySearchByName(catalog: AnimeItem[], query: string): AnimeItem[] {
  const lower = query.toLowerCase();
  return catalog.filter(item => {
    const name = (item.name || '').toLowerCase();
    const jname = (item.jname || '').toLowerCase();
    return name.includes(lower) || jname.includes(lower) || levenshteinClose(name, lower);
  }).slice(0, 8);
}

function levenshteinClose(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 3) return false;
  let dist = 0;
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    if (a[i] !== b[i]) dist++;
    if (dist > 2) return false;
  }
  return dist <= 2;
}

export function searchByMood(catalog: AnimeItem[], mood: string): AnimeItem[] {
  const moodToGenre: Record<string, string[]> = {
    sad: ['drama', 'romance'],
    happy: ['comedy', 'slice of life'],
    dark: ['horror', 'thriller', 'psychological'],
    exciting: ['action', 'adventure', 'shounen'],
    cozy: ['slice of life', 'comedy'],
    scary: ['horror', 'thriller'],
    emotional: ['drama', 'romance'],
    'feel good': ['comedy', 'slice of life'],
    intense: ['action', 'thriller'],
    hype: ['action', 'shounen', 'adventure'],
    chill: ['slice of life', 'comedy'],
    nostalgic: ['slice of life', 'drama'],
    serious: ['psychological', 'thriller', 'seinen'],
    mature: ['seinen', 'psychological'],
    fun: ['comedy', 'parody'],
    relaxing: ['slice of life', 'comedy'],
  };
  const genres = moodToGenre[mood.toLowerCase()] || ['action'];
  return searchByGenre(catalog, genres);
}

/** Build CATALOG_CONTEXT string for AI injection — keeps tokens low */
export function getCatalogContext(catalog: AnimeItem[], genres?: string[]): string {
  let filtered = catalog;
  if (genres && genres.length > 0) {
    const lowerGenres = genres.map(g => g.toLowerCase());
    filtered = catalog.filter(item => {
      const g = (item.genre || '').toLowerCase();
      return lowerGenres.some(genre => g.includes(genre));
    });
  }
  // If filter returns too few, include broader set
  if (filtered.length < 20) {
    filtered = catalog;
  }
  const sample = filtered.slice(0, 60).map(a => ({
    aid: a.aid,
    name: a.name,
    jname: a.jname,
    genre: a.genre,
    anilist_id: a.anilist_id,
    imdb_rating: a.imdb_rating,
    studio: a.studio,
    status: a.status,
    type: a.type,
  }));
  return JSON.stringify(sample);
}

/** Find anime by anilist_id */
export function findByAnilistId(catalog: AnimeItem[], anilistId: string | number): AnimeItem | undefined {
  const id = String(anilistId);
  return catalog.find(item => String(item.anilist_id) === id);
}

/** Find anime by name (fuzzy) */
export function findByName(catalog: AnimeItem[], name: string): AnimeItem | undefined {
  const lower = name.toLowerCase();
  return catalog.find(item => {
    const n = (item.name || '').toLowerCase();
    const j = (item.jname || '').toLowerCase();
    return n === lower || j === lower || n.includes(lower) || lower.includes(n);
  });
}
