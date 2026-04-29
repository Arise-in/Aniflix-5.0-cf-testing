import { NextResponse } from "next/server";

import { AdvancedSearch, AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent } from "@/lib/contentFilter";
import { redis } from "@/lib/rediscache";
import { resolveAnilistIdFromSlug } from "@/lib/anilistResolver";

export const runtime = "edge";

const INFO_RETRY_DELAYS_MS = [0, 180, 420];
const SHORT_CACHE_TTL = 60 * 60 * 2;
const LONG_CACHE_TTL = 60 * 60 * 24 * 45;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveAnilistIdFromTitle(title) {
  if (!title) return null;
  try {
    const res = await AdvancedSearch(title);
    return res?.media?.[0]?.id ? String(res.media[0].id) : null;
  } catch {
    return null;
  }
}

async function resolveInfoId(rawId) {
  if (!rawId) return null;
  if (!Number.isNaN(Number(rawId))) return String(rawId);

  const resolvedFromSlug = await resolveAnilistIdFromSlug(rawId);
  if (resolvedFromSlug) return String(resolvedFromSlug);

  return resolveAnilistIdFromTitle(String(rawId).replace(/[-_]+/g, " "));
}

async function readCachedInfo(cacheKey, hideAdultContent) {
  if (!redis) return null;

  try {
    const cached = await redis.get(cacheKey);
    if (!cached) return null;

    const parsed = typeof cached === "string" ? JSON.parse(cached) : cached;
    if (!parsed || (hideAdultContent && isAdultContent(parsed))) {
      await redis.del(cacheKey).catch(() => {});
      return null;
    }

    return parsed;
  } catch {
    await redis.del(cacheKey).catch(() => {});
    return null;
  }
}

async function fetchInfo(finalId, hideAdultContent) {
  const cacheKey = `info:${finalId}`;
  const cached = await readCachedInfo(cacheKey, hideAdultContent);
  if (cached) return cached;

  let data = null;
  for (const delayMs of INFO_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await wait(delayMs);
    }

    try {
      data = await AnimeInfoAnilist(finalId);
    } catch {
      data = null;
    }

    if (data) break;
  }

  if (!data || (hideAdultContent && isAdultContent(data))) {
    return null;
  }

  if (redis) {
    const cacheTime = data?.nextAiringEpisode?.episode ? SHORT_CACHE_TTL : LONG_CACHE_TTL;
    await redis.set(cacheKey, JSON.stringify(data), "EX", cacheTime).catch(() => {});
  }

  return data;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawId = String(searchParams.get("id") || "").trim();

  if (!rawId) {
    return NextResponse.json(
      { ok: false, error: "Missing anime id" },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
        },
      },
    );
  }

  const hideAdultContent = request.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
  const resolvedId = await resolveInfoId(rawId);

  if (!resolvedId) {
    return NextResponse.json(
      { ok: false, data: null },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
        },
      },
    );
  }

  const data = await fetchInfo(resolvedId, hideAdultContent);
  if (!data) {
    return NextResponse.json(
      { ok: false, data: null, resolvedId },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
        },
      },
    );
  }

  return NextResponse.json(
    { ok: true, data, resolvedId },
    {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=7200",
      },
    },
  );
}
