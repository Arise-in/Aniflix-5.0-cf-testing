import { NextResponse } from "next/server";
import { redis } from "@/lib/rediscache";

export const runtime = "edge";

const VIEW_LOCK_TTL_SECONDS = 60 * 60 * 8;
const HAS_REDIS = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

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

function buildViewCountKey(animeId) {
  return `anime:stats:v4:views:${animeId}`;
}

function buildLikeCountKey(animeId) {
  return `anime:stats:v4:likes:${animeId}`;
}

function buildEpisodeCountKey(animeId, epNum) {
  return `anime:stats:v4:episode:${animeId}:${epNum}`;
}

function buildViewerLockKey(animeId, epNum, ip, uid, viewerId) {
  const dateStr = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
  const viewerScope = uid
    ? `user:${uid}:ip:${ip}`
    : viewerId
      ? `anon:${viewerId}:ip:${ip}`
      : `anon:${ip}`;
  return `anime:stats:v4:viewlock:${animeId}:${epNum}:${viewerScope}:${dateStr}`;
}

function buildUserLikeKey(animeId, identifier) {
  // identifier can be 'uid' or 'anon:viewerId'
  return `anime:stats:v4:user-like:${animeId}:${identifier}`;
}

async function publishAnimeStats(payload) {
  const apiKey = process.env.ABLY_API_KEY_ROOT;
  if (!apiKey) return;

  try {
    const [appId, appSecret] = apiKey.split(":");
    const authHeader = btoa(`${appId}:${appSecret}`);
    const channel = `anime:stats:${payload.animeId}`;

    await fetch(`https://rest.ably.io/channels/${channel}/messages`, {
      method: "POST",
      headers: {
        "Authorization": `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "stats.update",
        data: {
          animeId: payload.animeId,
          views: payload.views,
          likes: payload.likes,
          collections: payload.collections,
          source: payload.source || "update",
        },
      }),
    });
  } catch (err) {
    console.error("Ably publish error:", err);
  }
}

async function getStoredViews(animeId, fallbackViews = 0) {
  if (!redis) return fallbackViews;
  const stored = parsePositiveInteger(await redis.get(buildViewCountKey(animeId)), 0);
  return Math.max(stored, fallbackViews);
}

async function getStoredLikes(animeId, fallbackLikes = 0) {
  if (!redis) return fallbackLikes;
  const stored = parsePositiveInteger(await redis.get(buildLikeCountKey(animeId)), 0);
  return Math.max(stored, fallbackLikes);
}

async function ensureBaseCounter(key, fallbackValue = 0) {
  if (!redis || fallbackValue <= 0) return;
  const current = parsePositiveInteger(await redis.get(key), 0);
  if (current < fallbackValue) {
    await redis.set(key, String(fallbackValue));
  }
}

async function getPayloadStats({ animeId, fallbackViews = 0, fallbackLikes = 0, fallbackCollections = 0, uid = null, viewerId = null }) {
  const userIdentifier = uid || (viewerId ? `anon:${viewerId}` : null);
  const userLikeKey = userIdentifier ? buildUserLikeKey(animeId, userIdentifier) : null;

  const [views, likes, likedFlag] = await Promise.all([
    getStoredViews(animeId, fallbackViews),
    getStoredLikes(animeId, fallbackLikes),
    userLikeKey && redis ? redis.get(userLikeKey) : Promise.resolve(null),
  ]);

  return {
    animeId,
    views,
    likes,
    collections: parsePositiveInteger(fallbackCollections, 0),
    liked: likedFlag === "1",
  };
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const animeId = normalizeAnimeId(searchParams.get("animeId"));
  const fallbackViews = parsePositiveInteger(searchParams.get("fallbackViews"), 0);
  const fallbackLikes = parsePositiveInteger(searchParams.get("fallbackLikes"), 0);
  const fallbackCollections = parsePositiveInteger(searchParams.get("fallbackCollections"), 0);
  const uid = searchParams.get("uid")?.trim() || null;
  const viewerId = searchParams.get("viewerId")?.trim() || null;

  if (!animeId) {
    return NextResponse.json({ error: "Missing animeId" }, { status: 400 });
  }

  const payload = await getPayloadStats({
    animeId,
    fallbackViews,
    fallbackLikes,
    fallbackCollections,
    uid,
    viewerId,
  });

  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const action = String(body?.action || "view").trim().toLowerCase();
  const animeId = normalizeAnimeId(body?.animeId);
  const epNum = parsePositiveInteger(body?.epNum, 0);
  const fallbackViews = parsePositiveInteger(body?.fallbackViews, 0);
  const fallbackLikes = parsePositiveInteger(body?.fallbackLikes, 0);
  const fallbackCollections = parsePositiveInteger(body?.fallbackCollections, 0);
  const uid = typeof body?.uid === "string" && body.uid.trim() ? body.uid.trim() : null;
  const viewerId = typeof body?.viewerId === "string" && body.viewerId.trim() ? body.viewerId.trim() : null;

  if (!animeId) {
    return NextResponse.json({ error: "Missing animeId" }, { status: 400 });
  }

  if (!HAS_REDIS) {
    return NextResponse.json(
      {
        animeId,
        counted: false,
        views: fallbackViews,
        likes: fallbackLikes,
        collections: fallbackCollections,
        liked: false,
        reason: "redis_unavailable",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (action === "toggle_like") {
    const userIdentifier = uid || (viewerId ? `anon:${viewerId}` : null);
    if (!userIdentifier) {
      return NextResponse.json({ error: "Missing identifier (uid or viewerId)" }, { status: 400 });
    }

    const likeKey = buildUserLikeKey(animeId, userIdentifier);
    const likeCountKey = buildLikeCountKey(animeId);
    await ensureBaseCounter(likeCountKey, fallbackLikes);

    const existing = await redis.get(likeKey);
    let likes = await getStoredLikes(animeId, fallbackLikes);
    let liked = false;

    if (existing === "1") {
      await redis.del(likeKey);
      likes = Math.max(0, likes - 1);
      liked = false;
    } else {
      await redis.set(likeKey, "1");
      likes += 1;
      liked = true;
    }

    await redis.set(likeCountKey, String(likes));

    const finalViews = await getStoredViews(animeId, fallbackViews);
    const statsPayload = {
      animeId,
      liked,
      likes,
      views: finalViews,
      collections: fallbackCollections,
    };

    // Publish to Ably
    void publishAnimeStats({ ...statsPayload, source: "like" });

    return NextResponse.json(statsPayload, { headers: { "Cache-Control": "no-store" } });
  }

  const safeEpNum = epNum > 0 ? epNum : 0;
  const ip = getClientIp(request);
  const lockKey = buildViewerLockKey(animeId, safeEpNum, ip, uid, viewerId);
  const viewCountKey = buildViewCountKey(animeId);

  await ensureBaseCounter(viewCountKey, fallbackViews);
  await ensureBaseCounter(buildLikeCountKey(animeId), fallbackLikes);

  const lockResult = await redis.set(lockKey, "1", "NX", "EX", VIEW_LOCK_TTL_SECONDS);
  if (lockResult !== "OK") {
    return NextResponse.json(
      {
        ...(await getPayloadStats({
          animeId,
          fallbackViews,
          fallbackLikes,
          fallbackCollections,
          uid,
        })),
        counted: false,
        reason: "locked",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const views = parsePositiveInteger(
    await redis.incr(viewCountKey),
    fallbackViews > 0 ? fallbackViews + 1 : 1,
  );

  if (safeEpNum > 0) {
    await redis.incr(buildEpisodeCountKey(animeId, safeEpNum));
  }

  const finalPayload = await getPayloadStats({
    animeId,
    fallbackViews: views,
    fallbackLikes,
    fallbackCollections,
    uid,
    viewerId,
  });

  // Publish to Ably
  void publishAnimeStats({ ...finalPayload, source: "view" });

  return NextResponse.json(
    {
      ...finalPayload,
      counted: true,
      views,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
