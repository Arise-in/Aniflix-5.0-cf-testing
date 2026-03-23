import { NextResponse } from 'next/server';
import { getRecentEpisodesByPage } from '@/lib/getData';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { enrichRecentEpisodes } from '@/lib/recentEpisodesEnrichment';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const pageParam = parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    let items = await getRecentEpisodesByPage(page);
    if (!Array.isArray(items)) items = [];

    if (items.length > 0) {
      const resolveLimit = items.length;
      const extrasLimit = items.length;
      const anizipLimit = items.length;
      items = await enrichRecentEpisodes(items, {
        maxResolve: resolveLimit,
        maxExtras: extrasLimit,
        maxAnizip: anizipLimit,
      });
      items = filterContentList(items, hideAdultContent);
    }

    return NextResponse.json(
      { success: true, data: items },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (err) {
    console.error('[/api/recently-updated]', err);
    return NextResponse.json({ success: false, data: [] }, { status: 500 });
  }
}
