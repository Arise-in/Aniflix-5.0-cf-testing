import { NextResponse } from "next/server";

import { filterObjectCollections, HIDE_ADULT_CONTENT_COOKIE } from "@/lib/contentFilter";
import { getHomeSectionPayload } from "@/lib/homePageData";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const ALLOWED_SECTIONS = new Set([
  "popular",
  "top-rated",
  "upcoming",
  "movies",
  "genres",
  "bento",
]);

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const name = String(searchParams.get("name") || "").trim().toLowerCase();
  const hideAdultContent = request.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";

  if (!ALLOWED_SECTIONS.has(name)) {
    return NextResponse.json(
      { success: false, message: "Unknown home section" },
      { status: 400 },
    );
  }

  try {
    const data = filterObjectCollections(
      await getHomeSectionPayload(name),
      hideAdultContent,
      ["popular", "top100", "seasonal", "upcoming", "movies", "genres"]
    );
    return NextResponse.json(
      { success: true, name, data },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      },
    );
  } catch (error) {
    console.error("[/api/home/section]", name, error);
    return NextResponse.json(
      { success: false, name, data: {} },
      { status: 500 },
    );
  }
}
