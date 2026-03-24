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
    return NextResponse.redirect(targetUrl, {
      status: 307,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse("Frame proxy error", { status: 500 });
  }
}
