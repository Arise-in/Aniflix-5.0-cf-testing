import { NextResponse } from "next/server";

import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { verifySignedPlaybackToken } from "@/lib/playbackTokens";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function buildEmbedReferer(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return `${parsed.origin}/`;
  } catch {
    return "https://aniflix.in/";
  }
}

function injectBaseTag(html, targetUrl) {
  if (!html || /<base\s/i.test(html)) return html;
  try {
    const parsed = new URL(targetUrl);
    return html.replace(/<head([^>]*)>/i, `<head$1><base href="${parsed.origin}/">`);
  } catch {
    return html;
  }
}

export async function GET(request) {
  if (!isAuthorizedRequest(request)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  const payload = await verifySignedPlaybackToken(token, "frame");

  if (!payload?.url) {
    return blockedInspectionResponse();
  }

  try {
    const targetUrl = payload.url;
    const upstream = await fetch(targetUrl, {
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Referer: buildEmbedReferer(targetUrl),
      },
    });

    if (!upstream.ok) {
      return new NextResponse("Unavailable", { status: upstream.status });
    }

    const contentType = upstream.headers.get("content-type") || "text/html; charset=utf-8";
    const rawHtml = await upstream.text();
    const html = injectBaseTag(rawHtml, targetUrl);

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse("Frame proxy error", { status: 500 });
  }
}
