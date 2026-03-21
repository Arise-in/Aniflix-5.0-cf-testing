import { NextResponse } from 'next/server';
import { fetchAnilistJson } from '@/lib/anilistFetch';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const ANILIST_API = 'https://graphql.anilist.co';

const recentlyAdded = `
  query($page: Int = 1, $perPage: Int = 50) {
    Page(page: $page, perPage: $perPage) {
      media(sort: UPDATED_TIME_DESC, type: ANIME) {
        id
        title {
          romaji
          english
        }
        coverImage {
          large
        }
      }
      pageInfo {
        total
        perPage
        currentPage
        lastPage
        hasNextPage
      }
    }
  }
`;

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get('page') || '1', 10);
  const perPage = Math.min(parseInt(searchParams.get('perPage') || '50', 10), 50);

  try {
    const json = await fetchAnilistJson({
      query: recentlyAdded,
      variables: { page, perPage },
      cacheKey: `anilist:recently-added:${page}:${perPage}`,
      ttlSeconds: 1800,
      revalidateSeconds: 1800,
    });
    const pageData = json?.data?.Page;

    return NextResponse.json(
      { media: pageData?.media || [], pageInfo: pageData?.pageInfo || null },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
        },
      }
    );
  } catch (err) {
    console.error('[/api/anilist/recently-added]', err);
    return NextResponse.json({ media: [], pageInfo: null }, { status: 500 });
  }
}
