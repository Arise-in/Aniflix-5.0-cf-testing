/**
 * GET /api/aniflix/match?name=<animeName>
 * GET /api/aniflix/match?titles[]=<t1>&titles[]=<t2>
 *
 * Returns the best Aniflix record for a given name or list of title variants.
 * Used by client components to avoid fetching the large ADATA file directly
 * (especially important on mobile where large cross-origin fetches fail).
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { findAniflixMatch, findAniflixMatchByTitles } from '@/utils/aniflixFetcher';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const name = searchParams.get('name');
  const titlesParam = searchParams.getAll('titles[]');

  if (!name && !titlesParam.length) {
    return NextResponse.json({ error: 'Missing name or titles[]' }, { status: 400 });
  }

  // Cache for 6 hours on edge
  const headers = {
    'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400',
  };

  try {
    let match;
    if (titlesParam.length > 0) {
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
