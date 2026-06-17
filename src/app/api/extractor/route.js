import { NextResponse } from "next/server";
import { ExtractorFactory } from "@/utils/extractors/ExtractorFactory";
import { buildProtectedMediaUrl, verifySignedPlaybackToken } from "@/lib/playbackTokens";
import { isAuthorizedRequest, blockedInspectionResponse } from "@/lib/apiSecurity";

export const runtime = "edge";
export const dynamic = "force-dynamic";

/**
 * Auto-detect server type from the URL string.
 */
function detectServer(url) {
  const lowercase = String(url || "").toLowerCase();
  if (lowercase.includes("flixcloud")) {
    return "aniflix";
  }
  if (lowercase.includes("vidmoly") || lowercase.includes("vmoly")) {
    return "vmoly";
  }
  if (
    lowercase.includes("megaplay") ||
    lowercase.includes("anikoto") ||
    lowercase.includes("megafolder") ||
    lowercase.includes("iron")
  ) {
    return "iron";
  }
  if (
    lowercase.includes("filemoon") ||
    lowercase.includes("igris") ||
    lowercase.includes("bysedikamoum") ||
    lowercase.includes("bysekoze")
  ) {
    return "filemoon";
  }
  if (lowercase.includes("cloudio") || lowercase.includes("tank")) {
    return "cloudio";
  }
  if (lowercase.includes("mirror")) {
    return "mirror";
  }
  return null;
}

/**
 * GET /api/extractor?url=...&server=...
 * Programmatically extracts stream links and subtitles from supported embed URLs.
 */
export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const url = searchParams.get("url");
  const serverParam = searchParams.get("server");
  const solution = searchParams.get("solution");
  const powToken = searchParams.get("pow_token");
  const apiDomain = searchParams.get("apiDomain");
  const fileCode = searchParams.get("fileCode");
  const fingerprintStr = searchParams.get("fingerprint");

  if (!url) {
    return NextResponse.json(
      { error: "Missing required 'url' parameter" },
      { status: 400 }
    );
  }

  // Handle HLSProxy URLs by decoding their signed playback tokens directly
  if (url.includes("/api/hlsproxy")) {
    try {
      const parsedUrl = new URL(url, req.url);
      const token = parsedUrl.searchParams.get("token");
      if (token) {
        const payload = await verifySignedPlaybackToken(token, "media");
        if (payload && payload.url) {
          const playlistReferer = payload.referer || null;
          const playlistCookie = payload.cookie || null;
          const proxiedStreamUrl = await buildProtectedMediaUrl(payload.url, playlistReferer, playlistCookie, payload.headers);
          return NextResponse.json(
            {
              success: true,
              server: serverParam || detectServer(payload.url) || "DecodedProxy",
              embedUrl: url,
              streamUrl: payload.url,
              proxiedStreamUrl: proxiedStreamUrl,
              isM3U8: payload.url.includes(".m3u8"),
              subtitles: [],
              headers: {
                ...(playlistReferer ? { Referer: playlistReferer } : {}),
                ...(playlistCookie ? { Cookie: playlistCookie } : {}),
              },
            },
            {
              headers: {
                "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              },
            }
          );
        }
      }
    } catch (err) {
      console.error("[api/extractor] Failed to decode HLSProxy URL:", err);
    }
  }

  // Detect server from URL or utilize provided override
  const resolvedServer = serverParam || detectServer(url);
  if (!resolvedServer) {
    return NextResponse.json(
      {
        error:
          "Could not auto-detect server for this URL. Please provide a supported URL or specify the 'server' parameter explicitly.",
        supportedServers: ["vmoly", "iron", "filemoon", "cloudio", "mirror"],
      },
      { status: 400 }
    );
  }

  let fingerprint = null;
  if (fingerprintStr) {
    try {
      fingerprint = JSON.parse(fingerprintStr);
    } catch (e) {}
  }

  try {
    const extractor = ExtractorFactory.getExtractor(resolvedServer);
    if (!extractor) {
      return NextResponse.json(
        { error: `No extractor found for server type: ${resolvedServer}` },
        { status: 400 }
      );
    }

    console.log(`[api/extractor] Extracting: ${url} using server: ${resolvedServer}`);
    const extracted = await extractor.extract(url, {
      solution: solution || undefined,
      pow_token: powToken || undefined,
      apiDomain: apiDomain || undefined,
      fileCode: fileCode || undefined,
      fingerprint: fingerprint || undefined,
      delegateCaptcha: true, // Always delegate solving on Edge API route to prevent CPU limits
    });

    if (!extracted) {
      return NextResponse.json(
        { error: "Failed to extract stream from the provided URL" },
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
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      });
    }

    if (!extracted.streamUrl) {
      return NextResponse.json(
        { error: extracted.errorMessage || "Failed to extract stream from the provided URL" },
        { status: 500 }
      );
    }

    const playlistReferer = extracted.headers?.Referer || extracted.headers?.referer || url || null;
    const playlistCookie = extracted.headers?.Cookie || extracted.headers?.cookie || null;
    
    // Build a protected stream URL using the app's media protection system
    const proxiedStreamUrl = await buildProtectedMediaUrl(
      extracted.streamUrl,
      playlistReferer,
      playlistCookie,
      extracted.headers,
    );

    // Build protected subtitle URLs
    const proxiedSubtitles = await Promise.all(
      (extracted.subtitles || []).map(async (s) => {
        const proxiedUrl = s.url
          ? await buildProtectedMediaUrl(s.url, playlistReferer, playlistCookie, extracted.headers)
          : null;
        return {
          url: proxiedUrl || s.url,
          rawUrl: s.url,
          lang: s.lang || s.label || "Unknown",
          label: s.lang || s.label || "Unknown",
        };
      })
    );

    return NextResponse.json(
      {
        success: true,
        server: extracted.serverName || resolvedServer,
        embedUrl: url,
        streamUrl: extracted.streamUrl,
        proxiedStreamUrl: proxiedStreamUrl,
        isM3U8: extracted.isM3U8 || false,
        subtitles: proxiedSubtitles,
        headers: extracted.headers || { Referer: playlistReferer },
        spritesheet: extracted.spritesheet || null,
        skipTimes: {
          intro: extracted.skipIntro || null,
          outro: extracted.skipOutro || null,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (error) {
    console.error(`[api/extractor] Extraction failed:`, error);
    return NextResponse.json(
      {
        error: "Extraction execution failed",
        message: error.message || String(error),
      },
      { status: 500 }
    );
  }
}
