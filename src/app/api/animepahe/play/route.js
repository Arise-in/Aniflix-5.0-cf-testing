import { NextResponse } from 'next/server';
import { fetchPaheEpisodeData } from '@/lib/pahe';
import { inferAnimePaheIsDub } from '@/utils/animePaheFetcher';
import { buildProtectedMediaUrl } from '@/lib/playbackTokens';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const animeSession = searchParams.get('animeSession') || searchParams.get('animepaheanimesession');
  const episodeSession = searchParams.get('episodeSession') || searchParams.get('animepaheepisodesession');
  const type = searchParams.get('type') || 'sub'; // sub or dub

  if (!animeSession || !episodeSession) {
    return NextResponse.json({ success: false, error: 'Missing animeSession or episodeSession parameters.' }, { status: 400 });
  }

  try {
    console.log(`[/api/animepahe/play] Resolving streams for animeSession=${animeSession}, episodeSession=${episodeSession}, type=${type}`);
    const data = await fetchPaheEpisodeData(animeSession, episodeSession);

    if (!data || (!data.sources?.length && !data.downloads?.length)) {
      return NextResponse.json({ success: false, error: 'No stream sources found for this episode.' }, { status: 404 });
    }

    const wantsDub = type === 'dub';

    // Map and determine if dub or sub
    const sources = (data.sources || []).map((source) => {
      const isDub = typeof source.isDub === 'boolean' ? source.isDub : inferAnimePaheIsDub(source);
      return {
        ...source,
        isDub,
      };
    });

    const downloads = (data.downloads || []).map((download) => {
      const isDub = typeof download.isDub === 'boolean' ? download.isDub : inferAnimePaheIsDub(download);
      return {
        ...download,
        isDub,
      };
    });

    // Group sources
    const dubSources = sources.filter(s => s.isDub === true);
    const subSources = sources.filter(s => s.isDub !== true);

    const dubDownloads = downloads.filter(d => d.isDub === true && d.isPlayable);
    const subDownloads = downloads.filter(d => d.isDub !== true && d.isPlayable);

    // Merge direct playables from both sources and downloads
    const playables = [];
    const targetSources = wantsDub ? dubSources : subSources;
    const fallbackSources = wantsDub ? subSources : dubSources;

    const targetDownloads = wantsDub ? dubDownloads : subDownloads;
    const fallbackDownloads = wantsDub ? subDownloads : dubDownloads;

    // Helper to add playable URLs
    const addPlayables = async (srcList) => {
      for (const item of srcList) {
        const url = item.streamUrl || item.url || item.mp4 || item.download || null;
        if (url && !url.includes('kwik.cx') && !url.includes('pahe.win') /* allow owocdn and uwucdn by removing them from this block */) {
          const proxiedUrl = await buildProtectedMediaUrl(url);
          playables.push({
            url: proxiedUrl,
            resolution: item.resolution || '720',
            isDub: item.isDub,
            fanSub: item.fanSub || item.fansub || null,
            isM3U8: item.isM3U8 || /\.m3u8/i.test(url),
          });
        }
      }
    };

    await addPlayables(targetSources);
    await addPlayables(targetDownloads);

    // If no playables for target language, try fallback
    if (playables.length === 0) {
      await addPlayables(fallbackSources);
      await addPlayables(fallbackDownloads);
    }

    // Sort by resolution descending
    playables.sort((a, b) => (parseInt(b.resolution) || 0) - (parseInt(a.resolution) || 0));

    if (playables.length === 0) {
      return NextResponse.json({ success: false, error: 'No direct playable MP4 streams resolved.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      animeTitle: data.anime_title || null,
      episode: data.episode || null,
      bestSource: playables[0].url,
      resolution: playables[0].resolution,
      isM3U8: playables[0].isM3U8,
      sources: playables,
    }, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200',
      }
    });

  } catch (err) {
    console.error('[/api/animepahe/play] Error resolving episode playables:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
