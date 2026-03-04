import { NextResponse } from 'next/server';
import { getRecentEpisodesByPage } from '@/lib/getData';
import { enrichRecentEpisodes } from '@/lib/recentEpisodesEnrichment';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const headers = { 'Cache-Control': 'no-store, max-age=0' };

    try {
      const data = await getRecentEpisodesByPage(page);
      // Reduce enrichment limits for Cloudflare compatibility
      const enrichedData = await enrichRecentEpisodes(data, {
        maxResolve: 15, // Stay well under the 50 subrequest limit
        maxExtras: 15,
        maxAnizip: 15,
      });
      return NextResponse.json({ success: true, data: enrichedData, page }, { headers });
    } catch {
    return NextResponse.json({ success: false, data: [], page }, { status: 500, headers });
  }
}
