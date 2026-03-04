/**
 * GET /api/aniflix/match?name=<animeName>
 * GET /api/aniflix/match?titles[]=<t1>&titles[]=<t2>
 * GET /api/aniflix/match?anilistId=<id>
 *
 * Returns the best Aniflix record for a given name, list of title variants, or AniList ID.
 * Used by client components to avoid fetching the large ADATA file directly
 * (especially important on mobile where large cross-origin fetches fail).
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { findAniflixMatch, findAniflixMatchByTitles, findAniflixMatchByAnilistId } from '@/utils/aniflixFetcher';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const name = searchParams.get('name');
  const titlesParam = searchParams.getAll('titles[]');
  const anilistId = searchParams.get('anilistId');

  if (!name && !titlesParam.length && !anilistId) {
    return NextResponse.json({ error: 'Missing name, titles[], or anilistId' }, { status: 400 });
  }

  // Cache for 6 hours on edge
  const headers = {
    'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400',
  };

  try {
    let match;
    if (anilistId) {
      match = await findAniflixMatchByAnilistId(anilistId);
    } else if (titlesParam.length > 0) {
      match = await findAniflixMatchByTitles(titlesParam);
    } else {
      match = await findAniflixMatch(name);
    }
    return NextResponse.json({ match: match || null }, { status: 200, headers });
  } catch (err) {
    console.error('[/api/aniflix/match]', err);
    return NextResponse.json({ error: 'Internal error', match: null }, { status: 500 });
  }
}
