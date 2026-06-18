import { NextResponse } from "next/server";

import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { HIDE_ADULT_CONTENT_COOKIE } from "@/lib/contentFilter";
import { getLatestAniflixDataShared } from "@/utils/latestAniflixHelper";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function jsonResponse(items, headers = {}) {
  return NextResponse.json(
    { items, total: items.length },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0, must-revalidate",
        ...headers,
      },
    }
  );
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const limit = Number.parseInt(searchParams.get("limit") || "30", 10);
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";

  try {
    const items = await getLatestAniflixDataShared({ limit, hideAdultContent });
    return jsonResponse(items, { "X-Aniflix-Cache": "SHARED-HELPER" });
  } catch (error) {
    console.error("[/api/aniflix/latest] Error in shared helper:", error);
    return NextResponse.json(
      {
        items: [],
        total: 0,
        error: "Failed to fetch latest",
        detail: error?.message ?? "Unknown error",
      },
      { status: 500 }
    );
  }
}
