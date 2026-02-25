/**
 * GET /api/anikai/prefetch?titles[]=...&ep=<episodeNumber>&anilistId=<id>
 *
 * Finds the AnimePahe match and resolves the m3u8 source + download URL.
 * The returned `src` is already routed through /api/hlsproxy so it works
 * in the browser without CORS issues.
 */

import { NextResponse } from 'next/server';
import { findAnimePaheMatch, getAnimePaheEpisodeSession, getAnimePaheSources } from '@/utils/animePaheFetcher';

export const runtime = 'edge';

function proxyM3u8(rawUrl) {
  if (!rawUrl) return null;
  return `/api/hlsproxy?url=${encodeURIComponent(rawUrl)}`;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const titlesParam = searchParams.getAll('titles[]');
  const epNum = parseInt(searchParams.get('ep') || '1', 10);
  const anilistId = searchParams.get('anilistId') ? parseInt(searchParams.get('anilistId'), 10) : null;

  if (!titlesParam.length) {
    return NextResponse.json({ error: 'Missing titles[]' }, { status: 400 });
  }

  console.log(`[/api/anikai/prefetch] titles=${titlesParam.join(', ')} ep=${epNum} anilistId=${anilistId}`);

  // Step 1: Find match (pass anilistId for optional confirmation)
  let match = null;
  try {
    match = await findAnimePaheMatch(titlesParam, anilistId);
  } catch (e) {
    console.error('[anikai/prefetch] match error:', e.message);
  }

  if (!match) {
    console.log(`[/api/anikai/prefetch] No match for: ${titlesParam.join(', ')}`);
    return NextResponse.json({ match: null, available: false, src: null, downloadUrl: null }, { status: 200 });
  }

  console.log(`[/api/anikai/prefetch] Match: "${match.title}" session=${match.session}`);

  // Step 2: Get episode session
  let episodeSession = null;
  try {
    const epResult = await getAnimePaheEpisodeSession(match.session, epNum);
    episodeSession = epResult?.episodeSession || null;
  } catch (e) {
    console.error('[anikai/prefetch] episode session error:', e.message);
  }

  if (!episodeSession) {
    console.log(`[/api/anikai/prefetch] Episode ${epNum} not found in "${match.title}"`);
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
    console.error('[anikai/prefetch] sources error:', e.message);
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

  // Proxy the m3u8 URL so browser can play it without CORS issues
  const proxiedSrc = proxyM3u8(sources.src);

  console.log(`[/api/anikai/prefetch] ✓ "${match.title}" ep${epNum} isDub=${sources.isDub} → proxied`);

  return NextResponse.json({
    match: { session: match.session, title: match.title, animeId: match.animeId },
    available: true,
    src: proxiedSrc,
    isM3U8: sources.isM3U8,
    downloadUrl: sources.downloadUrl,
    resolution: sources.resolution,
    isDub: sources.isDub,
    episodeSession,
  }, {
    status: 200,
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
