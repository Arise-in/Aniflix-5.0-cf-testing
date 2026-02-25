/**
 * GET /api/hlsproxy?url=<encoded-m3u8-url>
 *
 * Server-side proxy for HLS m3u8 playlists and .ts segments from AnimePahe
 * (uwucdn.top / vault-*.uwucdn.top). Rewrites relative/absolute segment URLs
 * so all sub-requests also flow through this proxy, avoiding CORS issues.
 */

import { NextResponse } from 'next/server';

export const runtime = 'edge';

// Allow any vault-*.uwucdn.top or vault-*.owocdn.top subdomain (AnimePahe CDNs)
function isAllowed(hostname) {
  if (/^vault-[\w]+\.uwucdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w]+\.owocdn\.top$/.test(hostname)) return true;
  if (hostname === 'uwucdn.top' || hostname === 'owocdn.top') return true;
  return false;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');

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

  try {
    const upstream = await fetch(targetUrl, {
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://kwik.cx/',
        'Origin': 'https://kwik.cx',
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
            return `/api/hlsproxy?url=${encodeURIComponent(trimmed)}`;
          }

          // Relative URL — resolve against base
          const absolute = new URL(trimmed, baseUrl).href;
          return `/api/hlsproxy?url=${encodeURIComponent(absolute)}`;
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

    // For .ts segments and other binary content — stream through
    const buffer = await upstream.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType || 'video/mp2t',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, s-maxage=3600',
      },
    });
  } catch (err) {
    console.error('[hlsproxy] error:', err);
    return new NextResponse('Proxy error', { status: 500 });
  }
}
