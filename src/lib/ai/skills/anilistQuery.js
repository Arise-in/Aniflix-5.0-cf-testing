const ANILIST_URL = "https://graphql.anilist.co";

const MEDIA_FIELDS = `
  id
  title { romaji english native }
  averageScore
  popularity
  status
  episodes
  season
  seasonYear
  description(asHtml: false)
  coverImage { extraLarge large medium color }
  bannerImage
  trailer { id site }
  studios(isMain: true) { nodes { name } }
  relations {
    edges {
      relationType
      node {
        id
        title { romaji english }
        status
        episodes
        seasonYear
      }
    }
  }
  externalLinks { url site type }
  nextAiringEpisode { episode airingAt }
  genres
`;

const MEDIA_QUERY = `
  query ($id: Int) {
    Media(id: $id, type: ANIME) {
      ${MEDIA_FIELDS}
    }
  }
`;

const SEARCH_QUERY = `
  query ($search: String) {
    Page(perPage: 1) {
      media(search: $search, type: ANIME) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

async function aniListRequest(query, variables) {
  try {
    const response = await fetch(ANILIST_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      throw new Error(`AniList returned status ${response.status}`);
    }

    return response.json();
  } catch (error) {
    console.error("AniList Fetch Error:", error);
    return null;
  }
}

export async function fetchAniListById(anilistId) {
  if (!anilistId) return null;

  if (typeof window !== "undefined") {
    try {
      const response = await fetch(
        `/api/anime/info?id=${encodeURIComponent(String(anilistId))}`,
      );
      if (!response.ok) return null;
      const json = await response.json();
      return json?.data || null;
    } catch (error) {
      console.error("AniList info proxy error:", error);
      return null;
    }
  }

  const json = await aniListRequest(MEDIA_QUERY, {
    id: parseInt(anilistId, 10),
  });
  return json?.data?.Media || null;
}

export async function searchAniListByTitle(title) {
  const query = String(title || "").trim();
  if (!query) return null;

  if (typeof window !== "undefined") {
    try {
      const response = await fetch(
        `/api/anime/search?q=${encodeURIComponent(query)}`,
      );
      if (!response.ok) return null;
      const json = await response.json();
      return json?.media?.[0] || null;
    } catch (error) {
      console.error("AniList search proxy error:", error);
      return null;
    }
  }

  const json = await aniListRequest(SEARCH_QUERY, { search: query });
  return json?.data?.Page?.media?.[0] || null;
}

export async function fetchMultipleAniList(ids) {
  const uniqueIds = [
    ...new Set((ids || []).map((id) => Number(id)).filter(Boolean)),
  ];
  const results = new Map();

  await Promise.all(
    uniqueIds.map(async (id) => {
      const media = await fetchAniListById(id);
      if (media) {
        results.set(media.id, media);
      }
    }),
  );

  return results;
}

const STREAMING_PLATFORMS = [
  "Crunchyroll",
  "Funimation",
  "Netflix",
  "Hidive",
  "Disney Plus",
  "Amazon Prime Video",
];

export function detectDubSources(anilistData) {
  if (!anilistData?.externalLinks) {
    return { available: false, sources: [] };
  }

  const sources = anilistData.externalLinks
    .filter(
      (link) =>
        link.type === "STREAMING" && STREAMING_PLATFORMS.includes(link.site),
    )
    .map((link) => link.site);

  return {
    available: sources.length > 0,
    sources: [...new Set(sources)],
  };
}

export async function fetchAniListDetails(anilistId) {
  return fetchAniListById(anilistId);
}
