import { NextResponse } from "next/server";

import { AdvancedSearch } from "@/lib/Anilistfunctions";
import { getFallbackSearchPage } from "@/lib/anilistFallback";
import { HIDE_ADULT_CONTENT_COOKIE } from "@/lib/contentFilter";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function parseOptionalInt(value) {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function parseGenreFilters(raw) {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const searchvalue = String(searchParams.get("q") || "").trim();
  const selectedYear = parseOptionalInt(searchParams.get("year"));
  const seasonvalue = searchParams.get("season") || null;
  const formatvalue = searchParams.get("format") || null;
  const sortbyvalue = searchParams.get("sort") || null;
  const currentPage = Math.max(1, Number(searchParams.get("page") || 1));
  const genrevalue = parseGenreFilters(searchParams.get("genres"));
  const hideAdultContent = request.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";

  try {
    const data = await AdvancedSearch(
      searchvalue,
      selectedYear,
      seasonvalue,
      formatvalue,
      genrevalue,
      sortbyvalue,
      currentPage,
    );

    if (Array.isArray(data?.media) && data.media.length > 0) {
      const usedFallback = data?._fallbackSource === "aniflix";
      return NextResponse.json(
        { ok: true, ...data, fallbackUsed: usedFallback, source: usedFallback ? "aniflix" : "anilist" },
        {
          headers: {
            "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800",
          },
        },
      );
    }

    const fallback = await getFallbackSearchPage({
      searchvalue,
      selectedYear,
      seasonvalue,
      formatvalue,
      genrevalue,
      sortbyvalue,
      currentPage,
      hideAdultContent,
    });

    return NextResponse.json(
      { ok: true, ...fallback, fallbackUsed: true, source: "aniflix" },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  } catch (error) {
    console.error("[/api/anime/search]", error);

    const fallback = await getFallbackSearchPage({
      searchvalue,
      selectedYear,
      seasonvalue,
      formatvalue,
      genrevalue,
      sortbyvalue,
      currentPage,
      hideAdultContent,
    });

    return NextResponse.json(
      { ok: fallback.media.length > 0, ...fallback, fallbackUsed: true, source: "aniflix" },
      {
        status: fallback.media.length > 0 ? 200 : 500,
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  }
}
