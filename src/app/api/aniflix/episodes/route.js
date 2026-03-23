/**
 * GET /api/aniflix/episodes?cname=Filemoon&cid=134625
 *
 * Edge-compatible API route to fetch Aniflix episode list for a given server + folder.
 * Returns: { episodes: [ { episodeNumber, title, file_code, thumbnail, embedUrl } ] }
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { fetchAniflixEpisodes } from '@/utils/aniflixEpisodeFetcher';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const cname = searchParams.get('cname');
  const cid = searchParams.get('cid');

  if (!cname || !cid) {
    return NextResponse.json({ error: 'Missing cname or cid' }, { status: 400 });
  }

  try {
    const episodes = await fetchAniflixEpisodes(cname, cid);
    return NextResponse.json({ episodes }, { status: 200 });
  } catch (err) {
    console.error('[/api/aniflix/episodes]', err);
    return NextResponse.json({ error: 'Failed to fetch episodes', episodes: [] }, { status: 500 });
  }
}
