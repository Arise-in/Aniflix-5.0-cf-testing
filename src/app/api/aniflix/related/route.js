/**
 * GET /api/aniflix/related?aid=<number>
 *
 * Returns related (rname) and similar (sname) anime for a given aniflix anime.
 * Resolves the name strings from ranime/sanime into full ADATA records.
 *
 * Response:
 * {
 *   related: [{ aid, name, jname, poster, type, status, total_episodes, anilist_id }],
 *   similar: [{ aid, name, jname, poster, type, status, total_episodes, anilist_id }],
 * }
 */
export const runtime = 'edge';
import { NextResponse } from 'next/server';
import { HIDE_ADULT_CONTENT_COOKIE, filterContentList } from '@/lib/contentFilter';
import { getAniflixData, getAniflixDataById } from '@/utils/aniflixFetcher';

function miniRecord(item) {
  if (!item) return null;
  return {
    aid: item.aid,
    name: item.name,
    jname: item.jname || '',
    poster: item.poster?.[0] || null,
    type: item.type || '',
    status: item.status || '',
    total_episodes: item.total_episodes || 0,
    anilist_id: item.anilist_id || null,
    mal_id: item.mal_id || null,
    kitsu_id: item.kitsu_id || null,
    imdb_rating: item.imdb_rating || null,
  };
}

function takeUniqueByAid(items, limit = 30) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const aid = item?.aid;
    if (!aid) continue;
    const key = String(aid);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

/** Find best match for a name in the dataset (exact first, then case-insensitive) */
function findByName(allData, name) {
  if (!name) return null;
  const lower = name.toLowerCase().trim();
  // Exact match first
  let found = allData.find(x => x._nameLower === lower || x._jnameLower === lower);
  if (found) return found;
  // Substring match fallback (short names)
  found = allData.find(x => x._nameLower.includes(lower) || lower.includes(x._nameLower));
  return found || null;
}

function resolveEntries(allData, entries) {
  const results = [];
  for (const entry of entries || []) {
    if (!entry) continue;
    if (typeof entry === 'number') {
      const found = allData.find((x) => Number(x?.aid) === entry);
      if (found) results.push(found);
      continue;
    }
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      const asNumber = Number(trimmed);
      if (Number.isFinite(asNumber) && String(asNumber) === trimmed) {
        const found = allData.find((x) => Number(x?.aid) === asNumber);
        if (found) results.push(found);
        continue;
      }
      const found = findByName(allData, trimmed);
      if (found) results.push(found);
      continue;
    }
    if (typeof entry === 'object') {
      const aid = Number(entry?.aid);
      if (Number.isFinite(aid) && aid > 0) {
        const found = allData.find((x) => Number(x?.aid) === aid);
        if (found) results.push(found);
        continue;
      }
      const name = entry?.name || entry?.title;
      const found = name ? findByName(allData, String(name)) : null;
      if (found) results.push(found);
    }
  }
  return results;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const aidParam = searchParams.get('aid');

  if (!aidParam || isNaN(aidParam)) {
    return NextResponse.json({ error: 'Missing or invalid aid' }, { status: 400 });
  }

  const aid = parseInt(aidParam, 10);
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === '1';

  try {
    const [anime, allData] = await Promise.all([
      getAniflixDataById(aid),
      getAniflixData(),
    ]);

    if (!anime) {
      return NextResponse.json({ related: [], similar: [] }, { status: 404 });
    }

    // rname = related anime names array
    const relatedNames = anime.rname || anime.ranime || [];
    // sname = similar anime names array
    const similarNames = anime.sname || anime.sanime || [];

    const resolvedRelated = resolveEntries(allData, relatedNames)
      .filter(Boolean)
      .filter((x) => x.aid !== aid);
    const resolvedSimilar = resolveEntries(allData, similarNames)
      .filter(Boolean)
      .filter((x) => x.aid !== aid);

    const related = takeUniqueByAid(
      filterContentList(resolvedRelated, hideAdultContent).map((item) => miniRecord(item)),
      30,
    );
    const similar = takeUniqueByAid(
      filterContentList(resolvedSimilar, hideAdultContent).map((item) => miniRecord(item)),
      30,
    );

    return NextResponse.json(
      { related, similar },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200' },
      }
    );
  } catch (err) {
    console.error('[/api/aniflix/related]', err);
    return NextResponse.json({ related: [], similar: [] }, { status: 500 });
  }
}
