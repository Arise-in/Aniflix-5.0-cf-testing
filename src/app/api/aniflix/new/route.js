import { NextResponse } from 'next/server';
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

  try {
    const data = await getAniflixData();
    // ADATA is ordered oldest-first; reverse to get newest first
    const reversed = [...data].reverse();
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
      { items, total: data.length, hasMore: offset + limit < data.length },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
        },
      }
    );
  } catch (err) {
    console.error('[/api/aniflix/new]', err);
    return NextResponse.json({ items: [], total: 0, hasMore: false }, { status: 500 });
  }
}
