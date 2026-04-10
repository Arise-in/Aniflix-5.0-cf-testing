import { NextResponse } from 'next/server';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { getAniflixData } from '@/utils/aniflixFetcher';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

/**
 * GET /api/aniflix/new?limit=20&offset=0
 * Returns the most recently added Aniflix anime entries.
 * "Recently added" = entries near the end of ADATA (appended newest-last).
 */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get('limit') || '24', 10), 50);
  const offset = parseInt(searchParams.get('offset') || '0', 10);
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    const data = await getAniflixData({ forceRefresh: true });
    // ADATA is ordered oldest-first; reverse to get newest first
    const reversed = filterContentList([...data].reverse(), hideAdultContent);
    const slice = reversed.slice(offset, offset + limit);

    const items = slice.map((item) => ({
      aid: item.aid,
      name: item.name,
      jname: item.jname,
      poster: item.poster?.[0] || null,
      banner: item.banner?.[0] || null,
      trailer: item.trailer?.[0] || null,
      genre: item.genre?.slice(0, 3) || [],
      type: item.type,
      status: item.status,
      total_episodes: item.total_episodes,
      synopsis: item.synopsis,
      imdb_rating: item.imdb_rating,
    }));

    return NextResponse.json(
      { items, total: reversed.length, hasMore: offset + limit < reversed.length },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
        },
      }
    );
  } catch (err) {
    console.error('[/api/aniflix/new]', err);
    return NextResponse.json({ items: [], total: 0, hasMore: false }, { status: 500 });
  }
}
