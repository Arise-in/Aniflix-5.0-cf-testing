/**
 * GET /api/aniflix/search?q=<query>
 *
 * Returns Aniflix-only anime entries (anilist_id=null) that match the query.
 * Used by Search.js to blend aniflix-only results with AniList results.
 *
 * Results are filtered to anilist_id=null items only, so there are no duplicates
 * with AniList results in the search UI.
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { getAniflixData } from '@/utils/aniflixFetcher';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  if (!q || q.length < 2) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }

  try {
    const data = await getAniflixData();

    // We now return all matching items (not just anilist_id === null exclusives),
    // because Search.js uses this full list to map AniList results to their Aniflix IDs (for the Hindi badge, etc).
    // Search.js handles deduplication natively.
    const results = filterContentList(data
      .filter(item =>
        item._nameLower.includes(q) ||
        item._jnameLower.includes(q)
      )
      .slice(0, 10), hideAdultContent)
      .map(item => ({
        aid: item.aid,
        name: item.name,
        jname: item.jname,
        poster: item.poster?.[0] || null,
        type: item.type,
        status: item.status,
        total_episodes: item.total_episodes,
        imdb_rating: item.imdb_rating,
        anilist_id: item.anilist_id,
      }));

    return NextResponse.json(
      { results },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      }
    );
  } catch (err) {
    console.error('[/api/aniflix/search]', err);
    return NextResponse.json({ results: [] }, { status: 500 });
  }
}
