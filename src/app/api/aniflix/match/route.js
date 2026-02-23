/**
 * GET /api/aniflix/match?id=<anilistId>&name=<animeName>
 *
 * Returns the Aniflix record for a given AniList ID or name.
 * Used by the client to avoid re-fetching the full dataset.
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { findAniflixMatch } from '@/utils/aniflixFetcher';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const anilistId = searchParams.get('id');
  const name = searchParams.get('name');

  if (!anilistId && !name) {
    return NextResponse.json({ error: 'Missing id or name' }, { status: 400 });
  }

  try {
    const match = await findAniflixMatch(name, anilistId ? parseInt(anilistId, 10) : null);
    if (!match) {
      return NextResponse.json({ match: null }, { status: 200 });
    }
    return NextResponse.json({ match }, { status: 200 });
  } catch (err) {
    console.error('[/api/aniflix/match]', err);
    return NextResponse.json({ error: 'Internal error', match: null }, { status: 500 });
  }
}
