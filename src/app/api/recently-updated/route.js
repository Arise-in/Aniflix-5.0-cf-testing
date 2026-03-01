import { NextResponse } from 'next/server';
import { getRecentEpisodesByPage } from '@/lib/getData';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const headers = { 'Cache-Control': 'no-store, max-age=0' };

  try {
    const data = await getRecentEpisodesByPage(page);
    return NextResponse.json({ success: true, data, page }, { headers });
  } catch {
    return NextResponse.json({ success: false, data: [], page }, { status: 500, headers });
  }
}
