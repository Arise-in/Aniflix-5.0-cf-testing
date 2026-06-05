import { NextResponse } from 'next/server';
import { fetchMiruroSources, collectMiruroPlayableEntries } from '@/lib/miruro';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const PROVIDERS = ['kiwi', 'bee', 'bonk', 'bun', 'ally', 'nun', 'twin'];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const ep = searchParams.get('ep');

  if (!id || !ep) {
    return NextResponse.json({ error: 'Missing id or ep' }, { status: 400 });
  }

  try {
    const numericAnilistId = Number.parseInt(id, 10);
    const episodeId = `${numericAnilistId}?ep=${ep}`;

    // Try providers concurrently and return the first valid source
    const promises = PROVIDERS.map(async (provider) => {
      const data = await fetchMiruroSources({
        episodeId,
        provider,
        anilistId: numericAnilistId,
      });

      const entries = collectMiruroPlayableEntries(data);
      const playable = entries.find(e => e.playbackMode === 'hls' || e.playbackMode === 'mp4');

      if (playable && playable.url) {
        return { url: playable.url, type: playable.playbackMode, provider };
      }
      throw new Error('No playable source found');
    });

    const fastest = await Promise.any(promises);

    return NextResponse.json(fastest);
  } catch (error) {
    return NextResponse.json({ error: 'Failed to resolve instant source' }, { status: 500 });
  }
}
