import { NextResponse } from 'next/server';
import { fetchAnilistJson } from '@/lib/anilistFetch';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { getFallbackSearchPage } from '@/lib/anilistFallback';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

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
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    const json = await fetchAnilistJson({
      query: recentlyAdded,
      variables: { page, perPage },
    });
    const pageData = json?.data?.Page;

    return NextResponse.json(
      { media: filterContentList(pageData?.media || [], hideAdultContent), pageInfo: pageData?.pageInfo || null },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
        },
      }
    );
  } catch (err) {
    console.error('[/api/anilist/recently-added]', err);
    const fallback = await getFallbackSearchPage({
      currentPage: page,
      perPage,
      hideAdultContent,
    });
    return NextResponse.json(
      {
        media: fallback?.media || [],
        pageInfo: fallback?.pageInfo || null,
        fallbackUsed: true,
        source: 'aniflix',
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
        },
      }
    );
  }
}
