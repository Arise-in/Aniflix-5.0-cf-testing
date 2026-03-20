import { NextResponse } from "next/server";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function normalizeSkipEntry(entry) {
  if (!entry?.interval) return null;
  const skipType = String(entry.skipType || "").toLowerCase();
  const text =
    skipType === "op"
      ? "Opening"
      : skipType === "ed"
        ? "Ending"
        : skipType.toUpperCase();

  return {
    startTime: Number(entry.interval.startTime) || 0,
    endTime: Number(entry.interval.endTime) || 0,
    text,
    skipType,
  };
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const malId = Number.parseInt(searchParams.get("malId") || "", 10);
  const episode = Number.parseInt(searchParams.get("episode") || "", 10);

  if (!Number.isFinite(malId) || !Number.isFinite(episode)) {
    return NextResponse.json({ found: false, results: [] }, { status: 400 });
  }

  const endpoint = `https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types=op&types=ed&episodeLength=0`;

  try {
    const response = await fetch(endpoint, {
      headers: {
        accept: "application/json",
      },
      next: { revalidate: 60 * 60 * 6 },
    });

    if (!response.ok) {
      return NextResponse.json({ found: false, results: [] }, { status: response.status });
    }

    const payload = await response.json();
    const results = Array.isArray(payload?.results)
      ? payload.results.map(normalizeSkipEntry).filter(Boolean)
      : [];

    return NextResponse.json(
      {
        found: payload?.found === true && results.length > 0,
        results,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600",
        },
      },
    );
  } catch {
    return NextResponse.json({ found: false, results: [] }, { status: 200 });
  }
}
