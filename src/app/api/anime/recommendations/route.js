import { fetchAnilistJson } from "@/lib/anilistFetch";
import { sanitizeAnilistMedia } from "@/lib/contentFilter";

const RECOMMENDATIONS_QUERY = `
query ($id: Int) {
  Media (id: $id) {
    recommendations {
      nodes {
        mediaRecommendation {
          id
          title {
            romaji
            english
            userPreferred
          }
          coverImage {
            extraLarge
            large
          }
          bannerImage
          episodes
          status
          isAdult
          genres
          format
          season
          seasonYear
          nextAiringEpisode {
            airingAt
            timeUntilAiring
            episode
          }
        }
      }
    }
  }
}
`;

export const runtime = 'edge';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return new Response(JSON.stringify({ error: 'Missing anime ID' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const data = await fetchAnilistJson({
      query: RECOMMENDATIONS_QUERY,
      variables: { id: parseInt(id, 10) },
      cacheKey: `anilist:recommendations:${id}`,
      ttlSeconds: 60 * 60 * 24, // 24 hours
    });

    const recommendations = data?.data?.Media?.recommendations?.nodes || [];
    
    return new Response(JSON.stringify({ data: recommendations }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error fetching recommendations:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch recommendations', data: [] }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
