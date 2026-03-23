import { NextResponse } from 'next/server';
import { TopUpcomingAnilist } from '@/lib/Anilistfunctions';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { searchParams } = new URL(request.url);

  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const perPageRaw = Number(searchParams.get('perPage') || 50);
  const perPage = Math.min(50, Math.max(10, perPageRaw));

  try {
    const data = await TopUpcomingAnilist({ page, perPage });
    return NextResponse.json(
      { success: true, data, page, perPage },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
        },
      }
    );
  } catch {
    return NextResponse.json({ success: false, data: [], page, perPage }, { status: 500 });
  }
}
