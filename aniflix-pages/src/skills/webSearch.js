const DDG_ENDPOINT = "https://api.duckduckgo.com/";
const JIKAN_ENDPOINT = "https://api.jikan.moe/v4";

export const GENRE_IDS = {
  action: 1,
  adventure: 2,
  comedy: 4,
  mystery: 7,
  drama: 8,
  fantasy: 10,
  horror: 14,
  romance: 22,
  "sci-fi": 24,
  sports: 30,
  "slice of life": 36,
  supernatural: 37,
  psychological: 40,
  thriller: 41,
};

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

export async function ddgSearch(query) {
  const url = `${DDG_ENDPOINT}?q=${encodeURIComponent(query)}&format=json&no_redirect=1&no_html=1`;
  const data = await getJson(url);

  return {
    abstract: data.Abstract,
    abstractText: data.AbstractText,
    relatedTopics: (data.RelatedTopics || [])
      .slice(0, 5)
      .map((topic) => topic?.Text)
      .filter(Boolean),
  };
}

export async function getTrending() {
  const data = await getJson(`${JIKAN_ENDPOINT}/top/anime?filter=airing&limit=12`);
  return data.data || [];
}

export async function getUpcoming() {
  const data = await getJson(`${JIKAN_ENDPOINT}/seasons/upcoming?limit=10`);
  return data.data || [];
}

export async function searchByGenre(genreId) {
  const data = await getJson(
    `${JIKAN_ENDPOINT}/anime?genres=${genreId}&order_by=score&sort=desc&limit=10`,
  );
  return data.data || [];
}
