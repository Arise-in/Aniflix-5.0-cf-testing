/**
 * GET /api/aniflix/info?aid=<number>
 *
 * Returns a single Aniflix record by its internal `aid` key.
 * Used by the watch page (edge runtime) to fetch aniflix-only anime data
 * without importing the Node-based aniflixFetcher directly.
 *
 * Response: { anime: <record> | null }
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent } from '@/lib/contentFilter';
import { getAniflixDataById } from '@/utils/aniflixFetcher';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const aidParam = searchParams.get('aid');

  if (!aidParam || isNaN(aidParam)) {
    return NextResponse.json({ error: 'Missing or invalid aid parameter' }, { status: 400 });
  }

  const aid = parseInt(aidParam, 10);
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    const anime = await getAniflixDataById(aid);
    if (!anime) {
      return NextResponse.json({ anime: null }, { status: 404 });
    }
    if (hideAdultContent && isAdultContent(anime)) {
      return NextResponse.json({ anime: null }, { status: 404 });
    }
    return NextResponse.json(
      { anime },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400' },
      }
    );
  } catch (err) {
    console.error('[/api/aniflix/info]', err);
    return NextResponse.json({ error: 'Internal error', anime: null }, { status: 500 });
  }
}
