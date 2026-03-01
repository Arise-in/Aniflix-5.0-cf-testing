import { NextResponse } from 'next/server';
import { findAniflixMatchByName, fetchAniflixEpisodes } from '@/utils/aniflixFetcher';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const animeName = searchParams.get('name');
  const epNo = searchParams.get('ep');

  if (!animeName) {
    return NextResponse.json({ error: 'Anime name is required' }, { status: 400 });
  }

  try {
    const animeMatch = await findAniflixMatchByName(animeName);

    if (!animeMatch) {
      return NextResponse.json({
        available: false,
        animeFound: false,
        level: 'anime',
        reason: 'Anime not found in Hindi index'
      });
    }

    // If episode number is provided, check episode-level availability
    if (epNo) {
      const episodeNumber = parseInt(epNo, 10);
      let isEpisodeAvailable = false;

      // Check all available servers for this anime
      const servers = animeMatch.cname || [];
      for (const server of servers) {
        const folderId = animeMatch.servers?.[server];
        if (!folderId) continue;

        const episodes = await fetchAniflixEpisodes(server, folderId);
        const ep = episodes.find(e => e.episodeNumber === episodeNumber);
        
        if (ep) {
          isEpisodeAvailable = true;
          break;
        }
      }

      return NextResponse.json({
        available: isEpisodeAvailable,
        animeFound: true,
        episodeFound: isEpisodeAvailable,
        level: 'episode',
        animeData: animeMatch
      });
    }

    // Just anime-level check
    return NextResponse.json({
      available: true,
      animeFound: true,
      level: 'anime',
      animeData: animeMatch
    });

  } catch (error) {
    console.error('[Hindi Detect API] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
