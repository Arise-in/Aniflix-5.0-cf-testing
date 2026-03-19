import { NextResponse } from "next/server";
import { redis } from "@/lib/rediscache";

export const runtime = "edge";

const VIEW_LOCK_TTL_SECONDS = 60 * 60 * 8;

function parsePositiveInteger(value, fallback = 0) {
  const num = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function normalizeAnimeId(value) {
  return String(value || "").trim();
}

function getClientIp(request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }

  const directIp =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-client-ip") ||
    "";

  if (directIp) return directIp.trim();

  const userAgent = request.headers.get("user-agent") || "unknown";
  return `unknown:${userAgent.slice(0, 80)}`;
}

function buildCountKey(animeId) {
  return `anime:stats:v2:views:${animeId}`;
}

function buildEpisodeCountKey(animeId, epNum) {
  return `anime:stats:v2:episode:${animeId}:${epNum}`;
}

function buildViewerLockKey(animeId, ip, uid) {
  const viewerScope = uid ? `user:${uid}:ip:${ip}` : `anon:${ip}`;
  return `anime:stats:v2:viewlock:${animeId}:${viewerScope}`;
}

async function getStoredViews(animeId, fallbackViews = 0) {
  if (!redis) return fallbackViews;
  const stored = parsePositiveInteger(await redis.get(buildCountKey(animeId)), 0);
  return Math.max(stored, fallbackViews);
}

async function ensureBaseViews(animeId, fallbackViews = 0) {
  if (!redis || fallbackViews <= 0) return;
  const key = buildCountKey(animeId);
  const current = parsePositiveInteger(await redis.get(key), 0);
  if (current < fallbackViews) {
    await redis.set(key, String(fallbackViews));
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const animeId = normalizeAnimeId(searchParams.get("animeId"));
  const fallbackViews = parsePositiveInteger(searchParams.get("fallbackViews"), 0);

  if (!animeId) {
    return NextResponse.json({ error: "Missing animeId" }, { status: 400 });
  }

  const views = await getStoredViews(animeId, fallbackViews);
  return NextResponse.json(
    { animeId, views },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const animeId = normalizeAnimeId(body?.animeId);
  const epNum = parsePositiveInteger(body?.epNum, 0);
  const fallbackViews = parsePositiveInteger(body?.fallbackViews, 0);
  const uid = typeof body?.uid === "string" && body.uid.trim() ? body.uid.trim() : null;

  if (!animeId) {
    return NextResponse.json({ error: "Missing animeId" }, { status: 400 });
  }

  if (!redis) {
    return NextResponse.json(
      { animeId, counted: false, views: fallbackViews, reason: "redis_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ip = getClientIp(request);
  const lockKey = buildViewerLockKey(animeId, ip, uid);
  const countKey = buildCountKey(animeId);

  await ensureBaseViews(animeId, fallbackViews);

  const lockResult = await redis.set(lockKey, "1", "NX", "EX", VIEW_LOCK_TTL_SECONDS);
  if (lockResult !== "OK") {
    const views = await getStoredViews(animeId, fallbackViews);
    return NextResponse.json(
      { animeId, counted: false, views, reason: "locked" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const views = parsePositiveInteger(
    await redis.incr(countKey),
    fallbackViews > 0 ? fallbackViews + 1 : 1,
  );

  if (epNum > 0) {
    await redis.incr(buildEpisodeCountKey(animeId, epNum));
  }

  return NextResponse.json(
    { animeId, counted: true, views },
    { headers: { "Cache-Control": "no-store" } },
  );
}
