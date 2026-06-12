/**
 * GET /api/igris/prefetch?url=<embedUrl>
 *
 * Extracts Igris stream data (m3u8 sources, subtitles, spritesheet, skip times).
 * The returned `src` is already routed through /api/hlsproxy so it works
 * in the browser without CORS issues.
 */

import { NextResponse } from 'next/server';
import { IgrisExtractor } from '@/utils/extractors/servers/Igris';
import { blockedInspectionResponse, isAuthorizedRequest } from '@/lib/apiSecurity';
import { buildProtectedMediaUrl } from '@/lib/playbackTokens';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const embedUrl = searchParams.get('url');
  const solution = searchParams.get('solution');
  const powToken = searchParams.get('pow_token');
  const apiDomain = searchParams.get('apiDomain');
  const fileCode = searchParams.get('fileCode');
  const fingerprintStr = searchParams.get('fingerprint');

  if (!embedUrl) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  let fingerprint = null;
  if (fingerprintStr) {
    try {
      fingerprint = JSON.parse(fingerprintStr);
    } catch (e) {}
  }

  try {
    const extractor = new IgrisExtractor();
    const extracted = await extractor.extract(embedUrl, {
      solution: solution || undefined,
      pow_token: powToken || undefined,
      apiDomain: apiDomain || undefined,
      fileCode: fileCode || undefined,
      fingerprint: fingerprint || undefined,
      delegateCaptcha: true, // Delegate POW solving to browser to bypass worker CPU limits
    });

    if (!extracted) {
      return NextResponse.json(
        { error: 'Failed to extract stream from Igris' },
        { status: 500 }
      );
    }

    // Capture captcha delegation trigger
    if (extracted.status === 'CAPTCHA_REQUIRED') {
      return NextResponse.json({
        success: false,
        captchaRequired: true,
        pow_nonce: extracted.pow_nonce,
        pow_difficulty: extracted.pow_difficulty,
        pow_token: extracted.pow_token,
        apiDomain: extracted.apiDomain,
        fileCode: extracted.fileCode,
        fingerprint: extracted.fingerprint,
      }, {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' },
      });
    }

    if (!extracted.streamUrl) {
      return NextResponse.json(
        { error: extracted.errorMessage || 'Failed to extract stream from Igris' },
        { status: 500 }
      );
    }

    // Build protected stream URL
    const referer = extracted.headers?.Referer || embedUrl;
    const cookie = extracted.headers?.Cookie || extracted.headers?.cookie || null;
    const proxiedStreamUrl = await buildProtectedMediaUrl(extracted.streamUrl, referer, cookie, extracted.headers);

    // Build protected subtitle URLs
    const proxiedSubtitles = await Promise.all(
      (extracted.subtitles || []).map(async (s) => ({
        url: s.url ? await buildProtectedMediaUrl(s.url, referer, cookie, extracted.headers) : null,
        lang: s.lang || s.label || 'Unknown',
        label: s.lang || s.label || 'Unknown',
      }))
    );

    return NextResponse.json(
      {
        success: true,
        server: 'Igris',
        embedUrl,
        streamUrl: extracted.streamUrl,
        proxiedStreamUrl,
        isM3U8: extracted.isM3U8 !== false,
        subtitles: proxiedSubtitles,
        headers: extracted.headers || { Referer: referer },
        spritesheet: extracted.spritesheet || null,
        skipTimes: {
          intro: extracted.skipIntro || null,
          outro: extracted.skipOutro || null,
        },
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' },
      }
    );
  } catch (error) {
    console.error('[igris/prefetch] Extraction failed:', error);
    return NextResponse.json(
      {
        error: 'Extraction failed',
        message: error.message || String(error),
      },
      { status: 500 }
    );
  }
}
