import { NextResponse } from "next/server";

import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { verifySignedPlaybackToken } from "@/lib/playbackTokens";

export const runtime = "edge";
export const dynamic = "force-dynamic";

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

    if (/kwik\.[^/]+\/[ef]\//i.test(targetUrl)) {
      const resp = await fetch(targetUrl, {
        headers: {
          "Referer": "https://animepahe.pw/",
          "User-Agent": request.headers.get("user-agent") || "Mozilla/5.0",
        },
      });
      if (resp.ok) {
        let html = await resp.text();
        html = html.replace(/<head>/i, '<head><base href="https://kwik.cx/">');
        return new NextResponse(html, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "private, no-store",
          },
        });
      }
    }

    return NextResponse.redirect(targetUrl, {
      status: 307,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return new NextResponse("Frame proxy error", { status: 500 });
  }
}
