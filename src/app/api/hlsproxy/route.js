/**
 * GET /api/hlsproxy?url=<encoded-m3u8-url>
 *
 * Server-side proxy for playback media requests.
 * Supports HLS playlists/segments, subtitle tracks, and direct media files for
 * AnimePahe, Bellion / AnimeKai, and related CDN hosts. Rewrites relative/absolute
 * playlist URLs so all sub-requests also flow through this proxy, avoiding CORS
 * and hotlink-header issues in the inline player.
 */

import { NextResponse } from 'next/server';
import { blockedInspectionResponse, isAuthorizedRequest } from '@/lib/apiSecurity';
import { buildProtectedMediaUrl, verifySignedPlaybackToken } from '@/lib/playbackTokens';

export const runtime = 'edge';

async function buildProxyUrl(target, referer) {
  return buildProtectedMediaUrl(target, referer || null);
}

// Allow AnimePahe/Kwik CDNs used for direct MP4 and HLS playback.
function isAllowed(hostname) {
  if (/^vault-[\w]+\.uwucdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w]+\.owocdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w-]+\.kwik\.cx$/i.test(hostname)) return true;
  if (hostname === 'uwucdn.top' || hostname === 'owocdn.top') return true;
  if (hostname === 'kwik.cx') return true;
  if (hostname === 'bysedikamoum.com') return true;
  if (hostname === 'aniflix.rpmvip.com') return true;
  if (hostname === 'aniflix.rpmvip.com') return true;
  if (hostname === 'aniflix.rpmvid.com') return true;
  if (hostname === 'anime.rpmplay.me') return true;
  if (/^[\w-]+\.rpmvip\.com$/i.test(hostname)) return true;
  if (/^[\w-]+\.rpmvid\.com$/i.test(hostname)) return true;
  if (/^[\w-]+\.rpmplay\.me$/i.test(hostname)) return true;
  if (/^[\w-]+\.auroriontravel\.shop$/i.test(hostname)) return true;
  if (/^[\w-]+\.smartsolutions\.cyou$/i.test(hostname)) return true;
  if (/^185\.237\.10[67]\.\d+$/.test(hostname)) return true;
  if (/^203\.188\.166\.\d+$/.test(hostname)) return true;
  if (hostname === 'cloudi0.pages.dev') return true;
  if (hostname === 'megaup.cc' || hostname === 'megaup.nl') return true;
  if (/^[\w-]+\.megaup\.cc$/i.test(hostname)) return true;
  if (hostname === 'web24code.site') return true;
  if (/^[\w-]+\.web24code\.site$/i.test(hostname)) return true;
  if (hostname === 'net22lab.site') return true;
  if (/^[\w-]+\.net22lab\.site$/i.test(hostname)) return true;
  if (hostname === 'app28base.site') return true;
  if (/^[\w-]+\.app28base\.site$/i.test(hostname)) return true;
  if (hostname === 'tech20hub.site') return true;
  if (/^[\w-]+\.tech20hub\.site$/i.test(hostname)) return true;
  if (hostname === 'code29wave.site') return true;
  if (/^[\w-]+\.code29wave\.site$/i.test(hostname)) return true;
  if (/^[\w-]*\d[\w-]*\.site$/i.test(hostname)) return true;
  if (/^[\w-]+\.[\w-]*\d[\w-]*\.site$/i.test(hostname)) return true;
  
  // Vidmoly / Vmeas cloud CDN hosts
  if (/^[\w.-]+\.vmeas\.cloud$/i.test(hostname)) return true;
  if (/^[\w.-]+\.vidmoly\.(me|biz|to|com|net|org)$/i.test(hostname)) return true;
  
  // Megaplay / Buzz / Iron hosts
  if (hostname === 'megaplay.buzz') return true;
  if (/^[\w-]+\.megaplay\.buzz$/i.test(hostname)) return true;
  if (/streamzone/i.test(hostname)) return true;
  if (/lostproject\.club/i.test(hostname)) return true;
  
  // SprintCDN hosts (Igris edge nodes) - multiple CDN variants
  if (/^edge\d+-[\w-]+-sprintcdn\.[\w-]+\.com$/i.test(hostname)) return true;
  if (/^[\w.-]*sprintcdn[\w.-]*\.[a-z0-9-]+\.com$/i.test(hostname)) return true;
  if (/^[\w.-]+\.(r66nv9ed|owphbf24)\.com$/i.test(hostname)) return true;
  
  return false;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token');
  let targetUrl = searchParams.get('url');
  let embedUrl = searchParams.get('referer');

  if (token) {
    const payload = await verifySignedPlaybackToken(token, 'media');
    if (!payload?.url) {
      return blockedInspectionResponse();
    }
    targetUrl = payload.url;
    embedUrl = payload.referer || embedUrl;
  } else if (!isAuthorizedRequest(request)) {
    return blockedInspectionResponse();
  }

  if (!targetUrl) {
    return new NextResponse('Missing url param', { status: 400 });
  }

  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return new NextResponse('Invalid url', { status: 400 });
  }

  if (!isAllowed(parsed.hostname)) {
    console.warn('[hlsproxy] forbidden host:', parsed.hostname, 'target=', targetUrl);
    return new NextResponse('Forbidden host: ' + parsed.hostname, { status: 403 });
  }

  // Determine the best Referer to send:
  // 1. If caller passed ?referer=<kwik-embed-url>, use that
  // 2. Otherwise default to https://kwik.cx/
  const refererHeader = embedUrl || 'https://kwik.cx/';
  const originHeader = (() => {
    try { return new URL(refererHeader).origin; } catch { return 'https://kwik.cx'; }
  })();
  const rangeHeader = request.headers.get('range');

  try {
    const upstream = await fetch(targetUrl, {
      cache: 'no-store',
      headers: {
        'Accept': '*/*',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': refererHeader,
        'Origin': originHeader,
        ...(rangeHeader ? { 'Range': rangeHeader } : {}),
      },
    });

    if (!upstream.ok) {
      console.error(`[hlsproxy] Upstream error: HTTP ${upstream.status} for targetUrl=${targetUrl}`);
      return new NextResponse('Failed to load media stream', { status: upstream.status });
    }

    const contentType = upstream.headers.get('content-type') || '';

    // For m3u8 playlists — rewrite segment URLs so they also go through this proxy
    if (
      targetUrl.endsWith('.m3u8') ||
      contentType.includes('mpegurl') ||
      contentType.includes('m3u8')
    ) {
      const text = await upstream.text();
      const baseUrl = targetUrl.substring(0, targetUrl.lastIndexOf('/') + 1);

        const rewrittenLines = await Promise.all(
          text.split('\n').map(async (line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return line;

            // Absolute URL
            if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
              return buildProxyUrl(trimmed, refererHeader);
            }

            // Relative URL — resolve against base
            const absolute = new URL(trimmed, baseUrl).href;
            return buildProxyUrl(absolute, refererHeader);
          }),
        );
        const rewritten = rewrittenLines.join('\n');

      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, s-maxage=30',
        },
      });
    }

    const responseHeaders = new Headers();
    responseHeaders.set('Content-Type', contentType || 'application/octet-stream');
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    responseHeaders.set('Cache-Control', 'public, s-maxage=3600');

    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');

    if (contentLength) responseHeaders.set('Content-Length', contentLength);
    if (contentRange) responseHeaders.set('Content-Range', contentRange);
    if (acceptRanges) responseHeaders.set('Accept-Ranges', acceptRanges);

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error('[hlsproxy] error:', err);
    return new NextResponse('Proxy error', { status: 500 });
  }
}
