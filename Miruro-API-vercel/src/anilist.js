const ANILIST_URL = 'https://graphql.anilist.co';

export const LIST_FIELDS = `
    id
    title { romaji english native }
    coverImage { large extraLarge }
    bannerImage
    format
    season
    seasonYear
    episodes
    duration
    status
    averageScore
    meanScore
    popularity
    favourites
    genres
    source
    countryOfOrigin
    isAdult
    studios(isMain: true) { nodes { name isAnimationStudio } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    startDate { year month day }
    endDate { year month day }
`;

export const FULL_FIELDS = `
    id
    idMal
    title { romaji english native }
    description(asHtml: false)
    coverImage { large extraLarge color }
    bannerImage
    format
    season
    seasonYear
    episodes
    duration
    status
    averageScore
    meanScore
    popularity
    favourites
    trending
    genres
    tags { name rank isMediaSpoiler }
    source
    countryOfOrigin
    isAdult
    hashtag
    synonyms
    siteUrl
    trailer { id site thumbnail }
    studios { nodes { id name isAnimationStudio siteUrl } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    startDate { year month day }
    endDate { year month day }
    characters(sort: [ROLE, RELEVANCE], perPage: 25) {
        edges {
            role
            node { id name { full native } image { large } }
            voiceActors(language: JAPANESE) { id name { full native } image { large } languageV2 }
        }
    }
    staff(sort: RELEVANCE, perPage: 25) {
        edges {
            role
            node { id name { full native } image { large } }
        }
    }
    relations {
        edges {
            relationType(version: 2)
            node {
                id
                title { romaji english native }
                coverImage { large }
                format
                type
                status
                episodes
                meanScore
            }
        }
    }
    recommendations(sort: RATING_DESC, perPage: 10) {
        nodes {
            rating
            mediaRecommendation {
                id
                title { romaji english native }
                coverImage { large }
                format
                episodes
                status
                meanScore
                averageScore
            }
        }
    }
    externalLinks { url site type }
    streamingEpisodes { title thumbnail url site }
    stats {
        scoreDistribution { score amount }
        statusDistribution { status amount }
    }
`;

export const SORT_MAP = {
  SCORE_DESC: 'SCORE_DESC',
  POPULARITY_DESC: 'POPULARITY_DESC',
  TRENDING_DESC: 'TRENDING_DESC',
  START_DATE_DESC: 'START_DATE_DESC',
  FAVOURITES_DESC: 'FAVOURITES_DESC',
  UPDATED_AT_DESC: 'UPDATED_AT_DESC',
};

export async function anilistQuery(query, variables) {
  let body = { query };
  if (variables) body.variables = variables;

  let res = null;
  let fetchError = null;

  try {
    res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    fetchError = err;
  }

  const gotBlocked = res && (res.status === 403 || res.status === 401 || res.status === 503);
  const gotNetworkError = !res && fetchError;

  if (gotBlocked || gotNetworkError) {
    const reason = gotBlocked ? `HTTP ${res.status} Forbidden` : fetchError?.message || "Network error";
    console.warn(`[AniList Vercel API] Direct request failed (${reason}). Retrying via public CORS proxy fallback...`);
    
    const proxies = [
      `https://api.cors.lol/?url=${encodeURIComponent(ANILIST_URL)}`,
      `https://proxy.corsfix.com/?${ANILIST_URL}`
    ];

    for (const proxyUrl of proxies) {
      try {
        const proxyRes = await fetch(proxyUrl, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Origin': 'https://graphql.anilist.co'
          },
          body: JSON.stringify(body),
        });
        if (proxyRes.ok) {
          const text = await proxyRes.text();
          if (proxyRes.status === 403) {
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
          
          let parsedJson = null;
          try {
            parsedJson = JSON.parse(text);
          } catch {
            // not valid JSON
          }
          
          if (parsedJson) {
            if (!parsedJson.data && parsedJson.errors) {
              throw new Error(parsedJson.errors[0]?.message || 'AniList GraphQL error');
            }
            return parsedJson.data || {};
          }
        }
      } catch (proxyError) {
        console.error(`[AniList Vercel API] Proxy fallback failed:`, proxyError.message);
      }
    }
  }

  if (fetchError) throw fetchError;
  if (!res.ok) throw new Error('AniList query failed: HTTP ' + res.status);

  let json = await res.json();
  if (!json.data && json.errors) {
    throw new Error(json.errors[0]?.message || 'AniList GraphQL error');
  }
  return json.data || {};
}

export async function fetchCollection(sortType, status, page, perPage) {
  let statusFilter = status ? ', status: ' + status : '';
  let gql = `
    query ($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        media(type: ANIME, sort: [${sortType}]${statusFilter}) {
          ${LIST_FIELDS}
        }
      }
    }
  `;
  let data = await anilistQuery(gql, { page, perPage });
  let pd = data.Page || {};
  let pi = pd.pageInfo || {};
  return {
    page: pi.currentPage || page,
    perPage: pi.perPage || perPage,
    total: pi.total || 0,
    hasNextPage: pi.hasNextPage || false,
    results: pd.media || [],
  };
}
