const ANILIST_URL = 'https://graphql.anilist.co';

const MEDIA_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    title { romaji english native }
    averageScore
    popularity
    status
    episodes
    season
    seasonYear
    description(asHtml: false)
    coverImage { large medium }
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
          type
          coverImage { medium }
        }
      }
    }
    externalLinks { url site type }
    nextAiringEpisode { episode airingAt }
    genres
  }
}`;

export interface AniListRelationNode {
  id: number;
  title: { romaji?: string; english?: string };
  status?: string;
  episodes?: number;
  seasonYear?: number;
  type?: string;
  coverImage?: { medium?: string };
}

export interface AniListRelationEdge {
  relationType: string;
  node: AniListRelationNode;
}

export interface AniListExternalLink {
  url: string;
  site: string;
  type?: string;
}

export interface AniListMedia {
  id: number;
  title: { romaji?: string; english?: string; native?: string };
  coverImage: { large?: string; medium?: string };
  bannerImage?: string;
  genres: string[];
  averageScore?: number;
  popularity?: number;
  description?: string;
  episodes?: number;
  status?: string;
  season?: string;
  seasonYear?: number;
  studios?: { nodes: { name: string }[] };
  trailer?: { id: string; site: string };
  relations?: { edges: AniListRelationEdge[] };
  externalLinks?: AniListExternalLink[];
  nextAiringEpisode?: { episode: number; airingAt: number };
}

export async function fetchAniListById(anilistId: number | string): Promise<AniListMedia | null> {
  const body = JSON.stringify({ query: MEDIA_QUERY, variables: { id: Number(anilistId) } });
  let res: Response | null = null;
  let fetchError: any = null;

  try {
    res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch (err) {
    fetchError = err;
  }

  const gotBlocked = res && (res.status === 403 || res.status === 401 || res.status === 503);
  const gotNetworkError = !res && fetchError;

  if (gotBlocked || gotNetworkError) {
    const proxies = [
      `https://api.cors.lol/?url=${encodeURIComponent(ANILIST_URL)}`,
      `https://proxy.corsfix.com/?${ANILIST_URL}`
    ];

    for (const proxyUrl of proxies) {
      try {
        const proxyResponse = await fetch(proxyUrl, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Origin': 'https://graphql.anilist.co'
          },
          body,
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
          res = new Response(text, {
            status: proxyResponse.status,
            headers: proxyResponse.headers,
          });
          fetchError = null;
          break;
        }
      } catch (proxyError) {
        console.error(`[AniList AI ts Skill] Proxy fallback failed:`, proxyError);
      }
    }
  }

  if (fetchError || !res || !res.ok) {
    return null;
  }

  try {
    const data = await res.json();
    return data.data?.Media || null;
  } catch {
    return null;
  }
}

export async function fetchMultipleAniList(ids: (number | string)[]): Promise<Map<number, AniListMedia>> {
  const results = new Map<number, AniListMedia>();
  const uniqueIds = [...new Set(ids.map(Number))];
  const promises = uniqueIds.map(async (id) => {
    const media = await fetchAniListById(id);
    if (media) results.set(media.id, media);
  });
  await Promise.all(promises);
  return results;
}

const STREAMING_PLATFORMS = ['Crunchyroll', 'Funimation', 'Netflix', 'Hidive', 'Disney Plus', 'Amazon Prime Video'];

export function detectDubSources(anilistData: AniListMedia | null): { available: boolean; sources: string[] } {
  if (!anilistData?.externalLinks) return { available: false, sources: [] };
  const dubSources = anilistData.externalLinks
    .filter(l => l.type === 'STREAMING' && STREAMING_PLATFORMS.includes(l.site))
    .map(l => l.site);
  return { available: dubSources.length > 0, sources: [...new Set(dubSources)] };
}
