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

async function buildProxyUrl(target, referer, headers) {
  return buildProtectedMediaUrl(target, referer || null, null, headers || null);
}

// Allow AnimePahe/Kwik CDNs used for direct MP4 and HLS playback.
function isAllowed(hostname) {
  if (/^vault-[\w]+\.uwucdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w]+\.owocdn\.top$/.test(hostname)) return true;
  if (/^vault-[\w-]+\.kwik\.cx$/i.test(hostname)) return true;
  if (hostname === 'uwucdn.top' || hostname === 'owocdn.top') return true;
  if (hostname === 'kwik.cx') return true;
  if (hostname === 'pahe.win') return true;
  if (hostname === 'bysedikamoum.com') return true;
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
  if (/vmeas/i.test(hostname)) return true;
  if (/vmwesa/i.test(hostname)) return true;
  if (/vidmoly/i.test(hostname)) return true;
  
  // Igris / Filemoon hosts
  if (/filemoon|smashystream/i.test(hostname)) return true;
  if (/\.buzz$/i.test(hostname)) return true;
  if (/orbitra/i.test(hostname)) return true;
  if (/\.click$/i.test(hostname)) return true;
  if (/streamzone/i.test(hostname)) return true;
  if (/lostproject\.club/i.test(hostname)) return true;
  
  // SprintCDN hosts (Igris edge nodes) - multiple CDN variants
  if (/sprintcdn/i.test(hostname)) return true;
  if (/r66nv9ed/i.test(hostname)) return true;
  if (/owphbf24/i.test(hostname)) return true;
  
  // Miruro proxy-backed CDN hosts
  if (/(?:fast4speed\.rsvp|vibeplayer\.site|cimovix\.(?:store|xyz)|workers\.dev|animegg\.org|bysekoze\.com|mp4upload\.com|otakuhg\.site|otakuvid\.online|ibyteimg\.com|byteimg\.com|mewcdn\.online|vidcache\.net|anidb\.app)$/i.test(hostname)) return true;
  
  return false;
}

async function fetchWithFallback(targetUrl, requestHeaders, originHeader) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 6000); // 6 seconds timeout for direct fetch

  try {
    let upstream = await fetch(targetUrl, {
      cache: 'no-store',
      headers: requestHeaders,
      signal: controller.signal,
    });
    clearTimeout(id);

    if (!upstream.ok && originHeader && (upstream.status === 403 || upstream.status === 404)) {
      const retryHeaders = { ...requestHeaders };
      delete retryHeaders.Origin;
      const retryController = new AbortController();
      const retryId = setTimeout(() => retryController.abort(), 6000);
      try {
        const retried = await fetch(targetUrl, {
          cache: 'no-store',
          headers: retryHeaders,
          signal: retryController.signal,
        });
        clearTimeout(retryId);
        upstream = retried;
      } catch (err) {
        clearTimeout(retryId);
        console.warn(`[hlsproxy] Direct retry failed for ${targetUrl}:`, err.message || err);
      }
    }

    // Only short-circuit on OK. For 404/403, fall through to proxy — the URL
    // may be hotlink-blocked or the CDN may reject direct server IPs while
    // allowing the worker proxy's exit nodes.
    if (upstream.ok) {
      return upstream;
    }
    // Store the status so we can log it if the proxy also fails
    const directStatus = upstream.status;
    console.warn(`[hlsproxy] Direct fetch returned HTTP ${directStatus} for ${targetUrl}, trying proxy fallback`);
  } catch (err) {
    clearTimeout(id);
    console.warn(`[hlsproxy] Direct fetch failed for ${targetUrl}:`, err.message || err);
  }

  // Fallback to worker proxy — handles hotlink blocks, geo-restrictions, and
  // expired CDN tokens that the origin server returns a 404 for.
  const workerProxy = process.env.NEXT_PUBLIC_PROXY_URI || 'https://m3u8.arise22k.workers.dev/api/v1/streamingProxy?url=';
  const proxyTarget = `${workerProxy}${encodeURIComponent(targetUrl)}`;
  console.log(`[hlsproxy] Attempting fallback proxy fetch for target: ${targetUrl}`);

  const proxyController = new AbortController();
  const proxyTimeoutId = setTimeout(() => proxyController.abort(), 12000);
  try {
    const upstream = await fetch(proxyTarget, {
      cache: 'no-store',
      headers: {
        ...requestHeaders,
      },
      signal: proxyController.signal,
    });
    clearTimeout(proxyTimeoutId);
    return upstream;
  } catch (err) {
    clearTimeout(proxyTimeoutId);
    console.error(`[hlsproxy] Fallback proxy fetch failed for ${targetUrl}:`, err.message || err);
    throw err;
  }
}

function parseRange(rangeHeader, totalLength) {
  if (!rangeHeader) return null;
  const match = rangeHeader.match(/bytes=(\d*)-(\d*)/i);
  if (!match) return null;

  const startStr = match[1];
  const endStr = match[2];

  let start = startStr ? parseInt(startStr, 10) : 0;
  let end = endStr ? parseInt(endStr, 10) : totalLength - 1;

  if (startStr === '' && endStr !== '') {
    const bytes = parseInt(endStr, 10);
    start = totalLength - bytes;
    end = totalLength - 1;
  }

  if (start < 0) start = 0;
  if (end >= totalLength) end = totalLength - 1;
  if (start > end) return null;

  return { start, end };
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token');
  let targetUrl = searchParams.get('url');
  let embedUrl = searchParams.get('referer');

  const payload = token ? await verifySignedPlaybackToken(token, 'media') : null;
  const payloadHeaders = payload?.headers || {};

  if (token) {
    if (!payload?.url) {
      return blockedInspectionResponse();
    }
    targetUrl = payload.url;
    embedUrl = payload.referer || payloadHeaders?.Referer || payloadHeaders?.referer || embedUrl;
    var cookieHeader = payload.cookie || null;
  } else if (!isAuthorizedRequest(request)) {
    return blockedInspectionResponse();
  }

  if (!targetUrl) {
    return new NextResponse('Missing url param', { status: 400 });
  }
  const hlsProxyStartedAt = Date.now();

  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return new NextResponse('Invalid url', { status: 400 });
  }

  // Vmoly/Vmeas CDN blocks datacenter edge nodes, but allows direct client requests with CORS enabled.
  // We return a 307 redirect with CORS headers so the browser plays/loads the stream directly.
  if (/vmeas|vidmoly|vmwesa/i.test(parsed.hostname)) {
    return NextResponse.redirect(targetUrl, {
      status: 307,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': '*',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  }

  // Determine the best Referer to send:
  // 1. If caller passed ?referer=<kwik-embed-url>, use that
  // 2. Otherwise default to https://kwik.cx/
  const refererHeader = payloadHeaders?.Referer || payloadHeaders?.referer || embedUrl || 'https://kwik.cx/';

  const isMegaplaySession = false;

  const hasValidToken = Boolean(payload);

  if (!hasValidToken && !isAllowed(parsed.hostname) && !isMegaplaySession) {
    console.warn('[hlsproxy] forbidden host:', parsed.hostname, 'target=', targetUrl);
    return new NextResponse('Forbidden host: ' + parsed.hostname, { status: 403 });
  }

  const originHeader = (() => {
    try { return new URL(refererHeader).origin; } catch { return 'https://kwik.cx'; }
  })();
  const rangeHeader = request.headers.get('range');
  const clientUserAgent = request.headers.get('user-agent') || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  const requestHeaders = {
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
    'User-Agent': clientUserAgent,
    'Referer': refererHeader,
    ...(originHeader ? { 'Origin': originHeader } : {}),
    ...(rangeHeader ? { 'Range': rangeHeader } : {}),
    ...(cookieHeader ? { 'Cookie': cookieHeader } : {}),
    ...payloadHeaders,
  };

  try {
    let upstream = await fetchWithFallback(targetUrl, requestHeaders, originHeader);

    if (!upstream.ok) {
      console.error(`[hlsproxy] Upstream error: HTTP ${upstream.status} for targetUrl=${targetUrl}`);
      return new NextResponse('Failed to load media stream', { status: upstream.status });
    }

    const contentType = upstream.headers.get('content-type') || '';
    console.log({
      stage: 'hlsproxy-response',
      provider: token ? 'animepahe' : 'direct',
      mediaUrl: targetUrl,
      proxyResponse: {
        status: upstream.status,
        contentType,
        contentLength: upstream.headers.get('content-length'),
        contentRange: upstream.headers.get('content-range'),
        elapsedMs: Date.now() - hlsProxyStartedAt,
      },
    });

    // For m3u8 playlists — rewrite segment URLs so they also go through this proxy
    if (
      targetUrl.endsWith('.m3u8') ||
      contentType.includes('mpegurl') ||
      contentType.includes('m3u8')
    ) {
      const text = await upstream.text();
      let baseUrl = targetUrl.substring(0, targetUrl.lastIndexOf('/') + 1);
      const commaIndex = targetUrl.indexOf('/,');
      if (commaIndex !== -1) {
        baseUrl = targetUrl.substring(0, commaIndex + 1);
      }

        const rewrittenLines = await Promise.all(
          text.split('\n').map(async (line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;

            if (trimmed.startsWith('#')) {
              // Parse URI attribute on tag lines, e.g. #EXT-X-MEDIA:...,URI="index.m3u8"
              const uriMatch = trimmed.match(/URI="([^"]+)"/i);
              if (uriMatch && uriMatch[1]) {
                const rawUri = uriMatch[1];
                let absoluteUri = rawUri;
                if (!rawUri.startsWith('http://') && !rawUri.startsWith('https://')) {
                  absoluteUri = new URL(rawUri, baseUrl).href;
                }
                const proxiedUri = await buildProxyUrl(absoluteUri, refererHeader, payloadHeaders);
                return trimmed.replace(/URI="([^"]+)"/i, `URI="${proxiedUri}"`);
              }
              return line;
            }

            // Absolute URL
            if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
              return await buildProxyUrl(trimmed, refererHeader, payloadHeaders);
            }

            // Relative URL — resolve against base
            const absolute = new URL(trimmed, baseUrl).href;
            return await buildProxyUrl(absolute, refererHeader, payloadHeaders);
          }),
        );
        const rewritten = rewrittenLines.join('\n');

      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      });
    }

    let resolvedContentType = contentType || 'application/octet-stream';
    if (resolvedContentType.startsWith('image/') && (targetUrl.includes('segment') || targetUrl.includes('stream') || /\.png|\.jpg|\.jpeg/i.test(targetUrl))) {
      resolvedContentType = 'video/mp2t';
    }

    let bodyData = upstream.body;
    let resolvedStatus = upstream.status;
    const responseHeaders = new Headers();
    responseHeaders.set('Content-Type', resolvedContentType);
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');

    if (upstream.status === 200 && rangeHeader) {
      const arrayBuffer = await upstream.arrayBuffer();
      const totalLength = arrayBuffer.byteLength;
      const range = parseRange(rangeHeader, totalLength);

      if (range) {
        bodyData = arrayBuffer.slice(range.start, range.end + 1);
        resolvedStatus = 206;
        responseHeaders.set('Content-Length', String(bodyData.byteLength));
        responseHeaders.set('Content-Range', `bytes ${range.start}-${range.end}/${totalLength}`);
        responseHeaders.set('Accept-Ranges', 'bytes');
        responseHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      } else {
        resolvedStatus = 416;
        responseHeaders.set('Content-Range', `bytes */${totalLength}`);
        bodyData = null;
        responseHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
    } else {
      responseHeaders.set('Cache-Control', 'public, s-maxage=3600');
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');

      if (contentLength) responseHeaders.set('Content-Length', contentLength);
      if (contentRange) responseHeaders.set('Content-Range', contentRange);
      // Always advertise that range requests are supported so HLS.js can
      // request byte ranges for encrypted segments efficiently.
      responseHeaders.set('Accept-Ranges', 'bytes');
    }

    return new Response(bodyData, {
      status: resolvedStatus,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error('[hlsproxy] error:', err);
    return new NextResponse('Proxy error', { status: 500 });
  }
}
