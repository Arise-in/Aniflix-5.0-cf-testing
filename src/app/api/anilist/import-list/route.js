import { NextResponse } from 'next/server';
import { fetchAnilistJson } from '@/lib/anilistFetch';
import { filterContentList, HIDE_ADULT_CONTENT_COOKIE } from '@/lib/contentFilter';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const IMPORTABLE_STATUSES = new Map([
  ['planned', 'PLANNING'],
  ['watching', 'CURRENT'],
  ['paused', 'PAUSED'],
  ['dropped', 'DROPPED'],
  ['completed', 'COMPLETED'],
  ['rewatching', 'REPEATING'],
]);

const ANILIST_IMPORT_QUERY = `
query ($username: String!) {
  MediaListCollection(userName: $username, type: ANIME, sort: UPDATED_TIME_DESC) {
    user {
      id
      name
    }
    lists {
      name
      status
      entries {
        id
        mediaId
        status
        score
        progress
        repeat
        notes
        startedAt {
          year
          month
          day
        }
        completedAt {
          year
          month
          day
        }
        media {
          id
          isAdult
          status
          format
          episodes
          genres
          title {
            english
            romaji
            userPreferred
          }
          coverImage {
            extraLarge
            large
          }
          bannerImage
        }
      }
    }
  }
}
`;

function toAppDate(date) {
  const year = Number(date?.year);
  const month = Number(date?.month);
  const day = Number(date?.day);
  if (!year || !month || !day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toSourceListKey(value, fallback) {
  const normalized = String(value || fallback || 'library')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || String(fallback || 'library').toLowerCase();
}

function getStatusKey(entryStatus) {
  return Array.from(IMPORTABLE_STATUSES.entries()).find(([, anilistStatus]) => anilistStatus === entryStatus)?.[0] || null;
}

function normalizeEntries(lists = []) {
  return lists.flatMap((list) => {
    const entries = Array.isArray(list?.entries) ? list.entries : [];
    return entries.map((entry) => ({
      sourceListKey: toSourceListKey(list?.name, entry?.status),
      sourceListLabel: String(list?.name || getStatusKey(entry?.status) || 'Library').trim(),
      animeId: String(entry?.mediaId || entry?.media?.id || ''),
      status: getStatusKey(entry?.status),
      progress: Number(entry?.progress) || 0,
      score: Number(entry?.score) || 0,
      repeat: Number(entry?.repeat) || 0,
      notes: entry?.notes || null,
      startDate: toAppDate(entry?.startedAt),
      finishDate: toAppDate(entry?.completedAt),
      title: entry?.media?.title?.english || entry?.media?.title?.romaji || entry?.media?.title?.userPreferred || null,
      coverImage: entry?.media?.coverImage?.extraLarge || entry?.media?.coverImage?.large || null,
      bannerImage: entry?.media?.bannerImage || null,
      genres: Array.isArray(entry?.media?.genres) ? entry.media.genres : [],
      format: entry?.media?.format || null,
      episodes: Number(entry?.media?.episodes) || null,
      isAdult: Boolean(entry?.media?.isAdult),
      media: entry?.media || null,
    }));
  });
}

export async function POST(req) {
  try {
    const body = await req.json();
    const username = String(body?.username || '').trim();
    const requestedStatuses = Array.isArray(body?.statuses) ? body.statuses : [];
    const normalizedStatuses = [...new Set(
      requestedStatuses
        .map((status) => String(status || '').trim().toLowerCase())
        .filter((status) => IMPORTABLE_STATUSES.has(status))
    )];

    if (!username) {
      return NextResponse.json({ error: 'Missing AniList username' }, { status: 400 });
    }

    if (normalizedStatuses.length === 0) {
      return NextResponse.json({ error: 'No import statuses selected' }, { status: 400 });
    }

    const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';
    const json = await fetchAnilistJson({
      query: ANILIST_IMPORT_QUERY,
      variables: {
        username,
      },
      cacheKey: `anilist:import:${encodeURIComponent(username.toLowerCase())}:${normalizedStatuses.sort().join('|')}`,
      ttlSeconds: 60 * 15,
      revalidateSeconds: 60 * 15,
    });

    const collection = json?.data?.MediaListCollection;
    const allEntries = normalizeEntries(collection?.lists || []).filter((entry) => normalizedStatuses.includes(entry.status));
    const filteredEntries = filterContentList(allEntries, hideAdultContent).map(({ media, ...entry }) => entry);

    return NextResponse.json({
      success: true,
      user: collection?.user || null,
      entries: filteredEntries,
      total: filteredEntries.length,
      hiddenCount: Math.max(0, allEntries.length - filteredEntries.length),
    });
  } catch (error) {
    console.error('[/api/anilist/import-list]', error);
    return NextResponse.json({ error: 'Failed to import AniList library' }, { status: 500 });
  }
}
