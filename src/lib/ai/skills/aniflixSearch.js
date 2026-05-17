function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactAnimeItem(anime) {
  return {
    aid: anime.aid,
    anilist_id: anime.anilist_id,
    name: anime.name,
    jname: anime.jname,
    genre: anime.genre,
    synopsis: anime.synopsis
      ? `${String(anime.synopsis).slice(0, 180)}...`
      : "",
    imdb_rating: anime.imdb_rating,
    studio: anime.studio,
    status: anime.status,
    type: anime.type,
  };
}

export function getCatalogContext(catalog, genres = [], query = "") {
  if (!Array.isArray(catalog) || catalog.length === 0) return "[]";

  const normalizedGenres = (genres || []).map((genre) => normalize(genre));
  const keywords = normalize(query)
    .split(" ")
    .filter((keyword) => keyword.length > 2);

  let filtered = catalog;
  if (normalizedGenres.length > 0) {
    filtered = filtered.filter((item) => {
      const itemGenres = normalize(item.genre);
      return normalizedGenres.some((genre) => itemGenres.includes(genre));
    });
  }

  const scored = filtered
    .map((anime) => {
      const blob = normalize(
        `${anime.name} ${anime.jname} ${anime.genre} ${anime.synopsis}`,
      );
      let score = 0;

      keywords.forEach((keyword) => {
        if (blob.includes(keyword)) score += 1;
      });

      if (
        normalize(anime.name) &&
        normalize(query).includes(normalize(anime.name))
      )
        score += 5;
      if (
        normalize(anime.jname) &&
        normalize(query).includes(normalize(anime.jname))
      )
        score += 5;

      return { anime, score };
    })
    .sort((left, right) => right.score - left.score);

  const topMatches = scored
    .filter((entry) => entry.score > 0)
    .slice(0, 60)
    .map((entry) => compactAnimeItem(entry.anime));

  const fallback = filtered.slice(0, 30).map(compactAnimeItem);
  return JSON.stringify(topMatches.length > 0 ? topMatches : fallback);
}

export function filterCatalogForContext(catalog, query) {
  return JSON.parse(getCatalogContext(catalog, [], query));
}

export function findByAnilistId(catalog, anilistId) {
  const id = String(anilistId || "").trim();
  if (!id) return undefined;
  return (catalog || []).find((item) => String(item.anilist_id) === id);
}

export function findByName(catalog, name) {
  const target = normalize(name);
  if (!target) return undefined;

  return (catalog || []).find((item) => {
    const english = normalize(item.name);
    const native = normalize(item.jname);
    return (
      english === target ||
      native === target ||
      english.includes(target) ||
      native.includes(target) ||
      target.includes(english) ||
      target.includes(native)
    );
  });
}
