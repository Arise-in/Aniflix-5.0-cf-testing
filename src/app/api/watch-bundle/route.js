import { NextResponse } from "next/server";
import { getWatchBundle } from "@/lib/watchBundle";
import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";

export const runtime = "edge";
export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!isAuthorizedRequest(request)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(request.url);
  const animeId = searchParams.get("id") || searchParams.get("animeId");
  const epNum = Number(searchParams.get("ep") || 1);
  const includePrefetch = searchParams.get("prefetch") !== "0";
  const includeAnimePahe = searchParams.get("animepahe") !== "0";

  if (!animeId) {
    return NextResponse.json(
      { ok: false, error: "Missing id" },
      { status: 400 },
    );
  }

  try {
    const bundle = await getWatchBundle({
      animeId,
      episodeNumber: Number.isFinite(epNum) ? epNum : 1,
      includePrefetch,
      includeAnimePahe,
    });

    return NextResponse.json(bundle, {
      status: bundle?.ok === false ? 404 : 200,
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "Internal error" },
      { status: 500 },
    );
  }
}
