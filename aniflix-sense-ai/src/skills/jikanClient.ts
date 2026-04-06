const JIKAN = 'https://api.jikan.moe/v4';

export interface JikanAnime {
  mal_id: number;
  title: string;
  title_english?: string;
  title_japanese?: string;
  score?: number;
  scored_by?: number;
  episodes?: number;
  status?: string;
  synopsis?: string;
  year?: number;
  season?: string;
  studios?: { name: string }[];
  genres?: { mal_id: number; name: string }[];
  images?: { jpg?: { large_image_url?: string; image_url?: string } };
}

export const GENRE_IDS: Record<string, number> = {
  action: 1,
  comedy: 4,
  drama: 8,
  fantasy: 10,
  romance: 22,
  'sci-fi': 24,
  horror: 14,
  mystery: 7,
  psychological: 40,
  'slice of life': 36,
  sports: 30,
  supernatural: 37,
  adventure: 2,
  thriller: 41,
};

async function jikanFetch(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) return { data: [] };
  return res.json();
}

export async function getTopAiring(): Promise<JikanAnime[]> {
  const r = await jikanFetch(`${JIKAN}/top/anime?filter=airing&limit=10`);
  return r.data || [];
}

export async function getUpcoming(): Promise<JikanAnime[]> {
  const r = await jikanFetch(`${JIKAN}/seasons/upcoming?limit=10`);
  return r.data || [];
}

export async function getByGenre(genreId: number, limit = 8): Promise<JikanAnime[]> {
  const r = await jikanFetch(`${JIKAN}/anime?genres=${genreId}&order_by=score&sort=desc&limit=${limit}`);
  return r.data || [];
}

export async function searchAnime(query: string): Promise<JikanAnime[]> {
  const r = await jikanFetch(`${JIKAN}/anime?q=${encodeURIComponent(query)}&limit=8&order_by=score&sort=desc`);
  return r.data || [];
}
