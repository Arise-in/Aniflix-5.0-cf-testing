/**
 * GET /api/hlsproxy?url=<encoded-m3u8-url>
 *
 * Server-side proxy for AnimePahe media requests.
 * Supports HLS playlists/segments and direct MP4 files from
 * kwik.cx / uwucdn.top / owocdn.top style CDNs. Rewrites relative/absolute segment URLs
 * so all sub-requests also flow through this proxy, avoiding CORS issues.
 */

import { NextResponse } from 'next/server';

export const runtime = 'edge';

function buildProxyUrl(target, referer) {
  const encoded = encodeURIComponent(target);
  const externalProxy = process.env.NEXT_PUBLIC_PROXY_URI?.trim();

  if (externalProxy) {
    // External proxy base already includes ?url= suffix per wrangler.toml config
    const base = `${externalProxy}${encoded}`;
    return referer ? `${base}&referer=${encodeURIComponent(referer)}` : base;
  }

  const base = `/api/hlsproxy?url=${encoded}`;
  return referer ? `${base}&referer=${encodeURIComponent(referer)}` : base;
}

// Allow AnimePahe/Kwik CDNs used for direct MP4 and HLS playback.
function isAllowed(hostname) {
  if (/^vault-[\w]+\.uwucdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w]+\.owocdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w-]+\.kwik\.cx$/i.test(hostname)) return true;
  if (hostname === 'uwucdn.top' || hostname === 'owocdn.top') return true;
  if (hostname === 'kwik.cx') return true;
  return false;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');
  // Optional: caller can pass the embed page URL (e.g. https://kwik.cx/e/HuhxhD13kZai)
  // so we use it as the Referer. Falls back to https://kwik.cx/
  const embedUrl = searchParams.get('referer');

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
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': refererHeader,
        'Origin': originHeader,
        ...(rangeHeader ? { 'Range': rangeHeader } : {}),
      },
    });

    if (!upstream.ok) {
      return new NextResponse(`Upstream error: ${upstream.status}`, { status: upstream.status });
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

        const rewritten = text
          .split('\n')
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return line;

            // Absolute URL
              if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
                return buildProxyUrl(trimmed, refererHeader);
              }

              // Relative URL — resolve against base
              const absolute = new URL(trimmed, baseUrl).href;
              return buildProxyUrl(absolute, refererHeader);
          })
          .join('\n');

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
