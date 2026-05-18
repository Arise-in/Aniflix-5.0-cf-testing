import { NextResponse } from 'next/server';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');
  const referer = searchParams.get('referer');

  if (!targetUrl) {
    return new NextResponse('Missing URL parameter', { status: 400 });
  }

  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36',
    };
    if (referer) {
      headers['Referer'] = referer;
      headers['Origin'] = new URL(referer).origin;
    }

    const response = await fetch(targetUrl, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      return new NextResponse(`Proxy fetch failed: ${response.status} ${response.statusText}`, { status: response.status });
    }

    let body = await response.text();
    const contentType = response.headers.get('content-type') || 'application/vnd.apple.mpegurl';

    // Rewrite relative paths for .ts or nested .m3u8 files in the manifest
    if (contentType.includes('mpegurl') || contentType.includes('x-mpegurl') || targetUrl.includes('.m3u8')) {
      const baseUrl = new URL(targetUrl);
      const basePath = baseUrl.href.substring(0, baseUrl.href.lastIndexOf('/') + 1);

      body = body.replace(/^(?!https?:\/\/)(.*)$/gm, (match, p1) => {
        if (!p1.trim() || p1.startsWith('#')) return match; // skip empty lines or comments
        // If absolute path from root
        if (p1.startsWith('/')) {
          return baseUrl.origin + p1;
        }
        // If relative path
        return basePath + p1;
      });
    }

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Content-Type': contentType,
      },
    });
  } catch (error) {
    console.error('[HLS Proxy Error]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
