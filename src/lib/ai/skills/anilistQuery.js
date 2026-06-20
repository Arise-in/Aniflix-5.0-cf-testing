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
  let response = null;
  let fetchError = null;

  try {
    response = await fetch(ANILIST_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch (error) {
    fetchError = error;
  }

  const gotBlocked = response && (response.status === 403 || response.status === 401 || response.status === 503);
  const gotNetworkError = !response && fetchError;

  if (gotBlocked || gotNetworkError) {
    const reason = gotBlocked ? `HTTP ${response.status} Forbidden` : fetchError?.message || "Network error";
    console.warn(`[AniList AI Skill] Direct request failed (${reason}). Retrying via public CORS proxy fallback...`);
    
    const proxies = [
      `https://api.cors.lol/?url=${encodeURIComponent(ANILIST_URL)}`,
      `https://proxy.corsfix.com/?${ANILIST_URL}`
    ];

    for (const proxyUrl of proxies) {
      try {
        const proxyResponse = await fetch(proxyUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Origin: "https://graphql.anilist.co",
          },
          body: JSON.stringify({ query, variables }),
        });
        if (proxyResponse.ok) {
          const text = await proxyResponse.text();
          if (proxyResponse.status === 403) {
            const lowerText = text.toLowerCase();
            if (
              lowerText.includes("corsproxy") || 
              lowerText.includes("cors.lol") || 
              lowerText.includes("corsfix") || 
              lowerText.includes("pricing") || 
              lowerText.includes("upgrade") ||
              lowerText.includes("server-side request")
            ) {
              continue;
            }
          }
          let parsed = null;
          try {
            parsed = JSON.parse(text);
          } catch {}
          if (parsed) return parsed;
        }
      } catch (proxyError) {
        console.error(`[AniList AI Skill] Proxy fallback failed:`, proxyError.message);
      }
    }
  }

  if (fetchError) {
    console.error("AniList Fetch Error:", fetchError);
    return null;
  }

  if (!response.ok) {
    console.error(`AniList returned status ${response.status}`);
    return null;
  }

  return response.json();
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
