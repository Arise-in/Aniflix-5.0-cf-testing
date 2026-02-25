/**
 * GET /api/animepahe/prefetch?titles[]=...&ep=<episodeNumber>&anilistId=<id>
 *
 * Finds the AnimePahe match and resolves the m3u8 source + download URL.
 * The returned `src` is already routed through /api/hlsproxy so it works
 * in the browser without CORS issues.
 */

import { NextResponse } from 'next/server';
import { findAnimePaheMatch, getAnimePaheEpisodeSession, getAnimePaheSources } from '@/utils/animePaheFetcher';

export const runtime = 'edge';

function proxyM3u8(rawUrl, embedUrl) {
  if (!rawUrl) return null;

  const encodedUrl = encodeURIComponent(rawUrl);
  const refParam = embedUrl ? `&referer=${encodeURIComponent(embedUrl)}` : '';
  const externalProxy = process.env.NEXT_PUBLIC_PROXY_URI?.trim();

  if (externalProxy) {
    return `${externalProxy}${encodedUrl}${refParam}`;
  }

  return `/api/hlsproxy?url=${encodedUrl}${refParam}`;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const titlesParam = searchParams.getAll('titles[]');
  const epNum = parseInt(searchParams.get('ep') || '1', 10);
  const anilistId = searchParams.get('anilistId') ? parseInt(searchParams.get('anilistId'), 10) : null;

  if (!titlesParam.length) {
    return NextResponse.json({ error: 'Missing titles[]' }, { status: 400 });
  }

  console.log(`[/api/animepahe/prefetch] titles=${titlesParam.join(', ')} ep=${epNum} anilistId=${anilistId}`);

  // Step 1: Find match (pass anilistId for optional confirmation)
  let match = null;
  try {
    match = await findAnimePaheMatch(titlesParam, anilistId);
  } catch (e) {
    console.error('[animepahe/prefetch] match error:', e.message);
  }

  if (!match) {
    console.log(`[/api/animepahe/prefetch] No match for: ${titlesParam.join(', ')}`);
    return NextResponse.json({ match: null, available: false, src: null, downloadUrl: null }, { status: 200 });
  }

  console.log(`[/api/animepahe/prefetch] Match: "${match.title}" session=${match.session}`);

  // Step 2: Get episode session
  let episodeSession = null;
  try {
    const epResult = await getAnimePaheEpisodeSession(match.session, epNum);
    episodeSession = epResult?.episodeSession || null;
  } catch (e) {
    console.error('[animepahe/prefetch] episode session error:', e.message);
  }

  if (!episodeSession) {
    console.log(`[/api/animepahe/prefetch] Episode ${epNum} not found in "${match.title}"`);
    return NextResponse.json({
      match: { session: match.session, title: match.title, animeId: match.animeId },
      available: false,
      src: null,
      downloadUrl: null,
      episodeSession: null,
    }, { status: 200 });
  }

    // Step 3: Get sources
    let sources = null;
    try {
      sources = await getAnimePaheSources(match.session, episodeSession);
    } catch (e) {
      console.error('[animepahe/prefetch] sources error:', e.message);
    }

    if (!sources?.src) {
      return NextResponse.json({
        match: { session: match.session, title: match.title, animeId: match.animeId },
        available: false,
        src: null,
        downloadUrl: null,
        episodeSession,
      }, { status: 200 });
    }

    // Step 4 (optional): Validate anilist_id from play API matches requested anilistId
    if (anilistId && sources.anilistId && sources.anilistId !== anilistId) {
      console.warn(`[animepahe/prefetch] anilist_id mismatch: API returned ${sources.anilistId}, expected ${anilistId} for "${match.title}"`);
      // Only reject if score was weak — the match title was good so trust title, just warn
      // (we still serve it; a mismatch on a strong title match is usually a DB discrepancy)
    }

    // Proxy the default m3u8 URL so browser can play it without CORS issues
    const proxiedSrc = proxyM3u8(sources.src, sources.embed);

    // Proxy all sources (so caller can switch quality without extra round-trips)
    const proxiedAllSources = (sources.allSources || []).map(s => ({
      ...s,
      proxiedUrl: proxyM3u8(s.url, s.embed),
    }));

    console.log(`[/api/animepahe/prefetch] ✓ "${match.title}" ep${epNum} isDub=${sources.isDub} sources=${proxiedAllSources.length} → proxied`);

    return NextResponse.json({
      match: { session: match.session, title: match.title, animeId: match.animeId },
      available: true,
      src: proxiedSrc,
      embed: sources.embed,
      isM3U8: sources.isM3U8,
      downloadUrl: sources.downloadUrl,
      resolution: sources.resolution,
      isDub: sources.isDub,
      allSources: proxiedAllSources,
      downloads: sources.downloads || [],
      anilistId: sources.anilistId || null,
      episodeSession,
    }, {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
    });
}
