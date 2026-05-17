import { NextResponse } from 'next/server';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { getAniflixData } from '@/utils/aniflixFetcher';

export const runtime = 'edge';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 40;

function toList(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map((item) => String(item).trim());
  if (!value) return [];
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function toNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function firstOrNull(value) {
  const pick = (input) => {
    const text = String(input || '').trim();
    if (!text || text.toLowerCase() === 'n/a' || text.toLowerCase() === 'null') {
      return null;
    }

    if (text.includes(',')) {
      const [first] = text.split(',').map((item) => item.trim()).filter(Boolean);
      return first || null;
    }

    return text;
  };

  if (Array.isArray(value)) {
    return value.map(pick).find(Boolean) || null;
  }

  return pick(value);
}

function normalizeKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function producerMatch(record, filterProducer) {
  const producers = toList(record?.producers).map((producer) => producer.toLowerCase());
  if (!filterProducer) return producers.includes('aniflix');
  const needle = filterProducer.toLowerCase();
  return producers.some((producer) => producer.includes(needle));
}

function studioMatch(record, filterStudio) {
  const needle = normalizeKey(filterStudio);
  if (!needle) return false;

  const studioValues = toList(record?.studio);
  if (studioValues.length === 0 && record?.studio) {
    studioValues.push(String(record.studio));
  }

  // Also check cname just in case
  if (record?.cname && normalizeKey(record.cname) === needle) {
    return true;
  }

  return studioValues.some((studio) => normalizeKey(studio) === needle);
}

function cidMatch(record, filterCid) {
  if (!filterCid) return false;
  return String(record?.cid || '').trim() === String(filterCid).trim();
}

function releaseTimestamp(record) {
  const dateCandidates = [record?.release_date, record?.releaseDate, record?.aired, record?.year];
  for (const candidate of dateCandidates) {
    if (!candidate) continue;
    const parsed = Date.parse(String(candidate));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Number(record?.aid || 0);
}

function mapRecord(record) {
  return {
    aid: record?.aid ?? null,
    name: record?.name || 'Untitled',
    jname: record?.jname || '',
    poster: firstOrNull(record?.poster),
    banner: firstOrNull(record?.banner),
    trailer: firstOrNull(record?.trailer),
    genre: toList(record?.genre),
    producers: toList(record?.producers),
    type: record?.type || '',
    status: record?.status || '',
    total_episodes: toNumber(record?.total_episodes) || 0,
    synopsis: record?.synopsis || '',
    imdb_rating: toNumber(record?.imdb_rating),
    imdb_votes: toNumber(record?.imdb_votes),
    studio: record?.studio || '',
    anilist_id: record?.anilist_id || null,
    cid: record?.cid || null,
    cname: record?.cname || null,
  };
}

/**
 * GET /api/exclusives?limit=20&offset=0&filter=producers:Aniflix&sort=imdb_rating
 */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || `${DEFAULT_LIMIT}`, 10), 1), MAX_LIMIT);
  const offset = Math.max(parseInt(searchParams.get('offset') || '0', 10), 0);
  const filterRaw = searchParams.get('filter') || 'producers:Aniflix';
  const studioParam = searchParams.get('studio') || '';
  const cidParam = searchParams.get('cid') || '';
  const sort = (searchParams.get('sort') || 'imdb_rating').toLowerCase();
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  let producerFilter = 'aniflix';
  let studioFilter = studioParam.trim();
  if (filterRaw.toLowerCase().startsWith('producers:')) {
    producerFilter = filterRaw.slice('producers:'.length).trim() || 'aniflix';
  } else if (filterRaw.toLowerCase().startsWith('studio:')) {
    studioFilter = filterRaw.slice('studio:'.length).trim() || studioFilter;
  } else if (filterRaw.toLowerCase().startsWith('cid:')) {
    // optional filter support
  }

  try {
    const data = await getAniflixData();
    const exclusives = filterContentList(data.filter((record) => {
      if (cidParam && cidMatch(record, cidParam)) return true;
      if (studioFilter && studioMatch(record, studioFilter)) return true;
      if (!cidParam && !studioFilter) return producerMatch(record, producerFilter);
      return false;
    }), hideAdultContent);

    exclusives.sort((a, b) => {
      if (sort === 'release_date') {
        return releaseTimestamp(b) - releaseTimestamp(a);
      }
      if (sort === 'aid') {
        return Number(b?.aid || 0) - Number(a?.aid || 0);
      }

      const scoreA = toNumber(a?.imdb_rating) ?? -1;
      const scoreB = toNumber(b?.imdb_rating) ?? -1;
      if (scoreA !== scoreB) return scoreB - scoreA;
      return Number(b?.aid || 0) - Number(a?.aid || 0);
    });

    const page = exclusives.slice(offset, offset + limit).map(mapRecord);
    const hasMore = offset + page.length < exclusives.length;

    return NextResponse.json(
      {
        items: page,
        total: exclusives.length,
        offset,
        limit,
        hasMore,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=120, s-maxage=1800, stale-while-revalidate=3600',
        },
      }
    );
  } catch (error) {
    console.error('[/api/exclusives]', error);
    return NextResponse.json(
      {
        items: [],
        total: 0,
        offset,
        limit,
        hasMore: false,
      },
      { status: 500 }
    );
  }
}
