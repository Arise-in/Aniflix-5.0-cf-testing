import { NextResponse } from 'next/server';
import { getAnimetsuRecentEpisodes } from '@/lib/animetsu';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const pageParam = parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    let items = await getAnimetsuRecentEpisodes(page);
    if (!Array.isArray(items)) items = [];

    if (items.length > 0) {
      items = filterContentList(items, hideAdultContent);
    }

    return NextResponse.json(
      { success: true, data: items },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
        },
      }
    );
  } catch (err) {
    console.error('[/api/recently-updated]', err);
    return NextResponse.json({ success: false, data: [] }, { status: 500 });
  }
}
