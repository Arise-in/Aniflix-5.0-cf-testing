import { NextResponse } from 'next/server';
import { fetchMiruroRecent } from '@/lib/miruro';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { getAniflixData } from '@/utils/aniflixFetcher';
import { mapAniflixEntryToAniListMedia } from '@/lib/anilistFallback';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

function mapMiruroRecentToEpisodeItem(media) {
  if (!media) return null;

  let currentEpisode = 1;
  if (typeof media.releasedEpisode === 'number') {
    currentEpisode = media.releasedEpisode;
  } else if (media.nextAiringEpisode && typeof media.nextAiringEpisode.episode === 'number') {
    currentEpisode = Math.max(1, media.nextAiringEpisode.episode - 1);
  } else if (typeof media.episodes === 'number') {
    currentEpisode = media.episodes;
  }

  const poster = media.coverImage?.extraLarge || media.coverImage?.large || null;
  const bannerImage = media.bannerImage || poster;

  return {
    ...media,
    id: media.id,
    anilistId: media.id,
    title: {
      romaji: media.title?.romaji || '',
      english: media.title?.english || '',
      native: media.title?.native || '',
    },
    name: media.title?.english || media.title?.romaji || '',
    currentEpisode,
    episodes: { sub: currentEpisode, dub: 0 },
    coverImage: poster,
    poster,
    bannerImage,
    source: 'miruro',
    format: media.format,
    status: media.status,
    genres: media.genres || [],
    duration: media.duration,
    anilistExtra: media,
    airedAt: media.airingAt || null,
  };
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const pageParam = parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    const response = await fetchMiruroRecent(page, 30);
    const results = response?.results || [];

    let items = results.map(mapMiruroRecentToEpisodeItem).filter(Boolean);
    items = filterContentList(items, hideAdultContent);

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
    try {
      const data = await getAniflixData();
      // Reverse to get the newest added anime first (representing recently added/updated)
      const reversed = [...data].reverse();

      // Separate airing and non-airing to prioritize currently airing shows (recently updated)
      const airing = reversed.filter((item) => item.airing);
      const others = reversed.filter((item) => !item.airing);
      const sorted = [...airing, ...others];

      const filtered = filterContentList(sorted, hideAdultContent);

      const perPage = 30;
      const start = (page - 1) * perPage;
      const slice = filtered.slice(start, start + perPage);

      const mapped = slice.map((item) => {
        const media = mapAniflixEntryToAniListMedia(item, { includeRawAniflixData: false });
        if (!media) return null;

        const currentEpisode = media.episodes || 1;
        const poster = media.coverImage?.extraLarge || media.coverImage?.large || null;
        const bannerImage = media.bannerImage || poster;

        return {
          ...media,
          id: media.id,
          anilistId: media.id,
          title: {
            romaji: media.title?.romaji || '',
            english: media.title?.english || '',
            native: media.title?.native || '',
          },
          name: media.title?.english || media.title?.romaji || '',
          currentEpisode,
          episodes: { sub: currentEpisode, dub: 0 },
          coverImage: poster,
          poster,
          bannerImage,
          source: 'aniflix',
          format: media.format,
          status: media.status,
          genres: media.genres || [],
          duration: media.duration,
          anilistExtra: media,
          airedAt: null,
          fallbackUsed: true,
        };
      }).filter(Boolean);

      return NextResponse.json(
        { success: true, data: mapped, fallbackUsed: true },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0, must-revalidate',
          },
        }
      );
    } catch (fallbackErr) {
      console.error('[/api/recently-updated] Fallback failed:', fallbackErr);
      return NextResponse.json({ success: false, data: [] }, { status: 500 });
    }
  }
}