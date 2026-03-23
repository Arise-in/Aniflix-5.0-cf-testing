import { NextResponse } from "next/server";

import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent } from "@/lib/contentFilter";
import { redis } from "@/lib/rediscache";
import { getAniflixData } from "@/utils/aniflixFetcher";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const CACHE_TTL = 60 * 3;
const MAX_LIMIT = 20;
const FILEMOON_PAGE_SIZE = 50;
const FILEMOON_LATEST_ENDPOINT = "https://api.byse.sx/file/list";
const EXCLUDED_FOLDER_IDS = new Set(["0", "224380"]);

/* ──────────────────────────────────────────────
   🔥 Edge-safe fetch with timeout + retry
   
   KEY FIX: On Cloudflare Pages edge runtime, AbortController
   timeouts sometimes don't fire correctly. We use Promise.race()
   with an explicit rejection timer as a fallback.
────────────────────────────────────────────── */
async function fetchWithTimeout(url, options = {}, timeout = 12000, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout after ${timeout}ms`)), timeout)
    );

    try {
      const fetchPromise = fetch(url, {
        ...options,
        signal: controller.signal,
        // Cloudflare Workers: explicitly avoid caching the upstream call
        cf: { cacheTtl: 0, cacheEverything: false },
      });

      const res = await Promise.race([fetchPromise, timeoutPromise]);

      if (!res.ok) throw new Error(`HTTP ${res.status} from upstream`);
      return res;

    } catch (err) {
      // Clean up the signal on failure
      try { controller.abort(); } catch {}

      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1))); // backoff
    }
  }
}

/* ────────────────────────────────────────────── */

function clampLimit(value) {
  const parsed = Number.parseInt(value || "10", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 10;
  return Math.min(parsed, MAX_LIMIT);
}

function pickFirst(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry || "").trim()).find(Boolean) || null;
  }
  if (typeof value === "string") {
    return value.split(",").map((entry) => String(entry || "").trim()).find(Boolean) || null;
  }
  return null;
}

function parseEpisode(title) {
  const parsed = Number.parseInt(String(title || "").trim(), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasFolderMatch(item, folderId) {
  const target = String(folderId || "").trim();
  if (!target) return false;

  const values = Array.isArray(item?.cid)
    ? item.cid
    : typeof item?.cid === "string"
      ? item.cid.split(",")
      : [];

  return values.some((entry) => String(entry || "").trim() === target);
}

function jsonResponse(items, headers = {}) {
  return NextResponse.json(
    { items, total: items.length },
    {
      headers: {
        "Cache-Control": "public, s-maxage=180, stale-while-revalidate=300",
        ...headers,
      },
    }
  );
}

/* ──────────────────────────────────────────────
   🚀 MAIN API HANDLER
────────────────────────────────────────────── */

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const limit = clampLimit(searchParams.get("limit"));
  const hideAdultContent = req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
  const cacheKey = `aniflix:latest-feed:v1:${limit}:${hideAdultContent ? "safe" : "all"}`;

  /* ─── CACHE HIT ─── */
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return jsonResponse(parsed, { "X-Aniflix-Cache": "HIT" });
        }
      }
    } catch (cacheErr) {
      console.warn("[/api/aniflix/latest] Redis read failed:", cacheErr?.message);
      // Non-fatal — proceed to fetch
    }
  }

  /* ─── API KEY CHECK ─── */
  const apiKey = process.env.ANIFLIX_FILEMOON_API || "";
  if (!apiKey) {
    return NextResponse.json(
      { items: [], total: 0, error: "Missing Filemoon API key" },
      { status: 500 }
    );
  }

  try {
    /* ─── FETCH FROM FILEMOON ─── */
    const upstreamUrl = new URL(FILEMOON_LATEST_ENDPOINT);
    upstreamUrl.searchParams.set("key", apiKey);
    upstreamUrl.searchParams.set("page", "1");
    upstreamUrl.searchParams.set("per_page", String(FILEMOON_PAGE_SIZE));

    // KEY FIX: Set explicit headers — some edge hosts reject requests
    // without a User-Agent or Accept header
    const upstreamResponse = await fetchWithTimeout(
      upstreamUrl.toString(),
      {
        method: "GET",
        headers: {
          "Accept": "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; AniflixBot/1.0)",
        },
      },
      12000, // increased to 12s for Cloudflare edge cold starts
      2
    );

    const upstreamData = await upstreamResponse.json();

    /* ─── DIAGNOSTIC: log what the upstream actually returned ─── */
    // Remove in production after confirming fix
    console.log(
      "[/api/aniflix/latest] upstream msg:", upstreamData?.msg,
      "files count:", upstreamData?.result?.files?.length ?? "N/A"
    );

    const files = Array.isArray(upstreamData?.result?.files)
      ? upstreamData.result.files
      : [];

    if (!files.length) {
      return jsonResponse([]);
    }

    /* ─── PROCESS FILES ─── */
    const latestByFolder = new Map();

    for (const file of files) {
      const folderId = String(file?.fld_id ?? "").trim();
      if (!folderId || EXCLUDED_FOLDER_IDS.has(folderId)) continue;

      const uploadedAt = String(file?.uploaded || "");
      const current = latestByFolder.get(folderId);

      if (!current || new Date(uploadedAt) > new Date(current.uploaded)) {
        latestByFolder.set(folderId, {
          fld_id: folderId,
          uploaded: uploadedAt,
          ep: parseEpisode(file?.title),
        });
      }
    }

    /* ─── MERGE WITH ANIFLIX DATA ─── */
    const aniflixData = await getAniflixData();

    const items = [...latestByFolder.values()]
      .sort((a, b) => new Date(b.uploaded) - new Date(a.uploaded))
      .map((entry) => {
        const match = aniflixData.find((anime) =>
          hasFolderMatch(anime, entry.fld_id)
        );

        if (!match?.name) return null;
        if (hideAdultContent && isAdultContent(match)) return null;

        return {
          fld_id: entry.fld_id,
          last_updated: entry.uploaded,
          ep: entry.ep,
          aid: match.aid,
          anilist_id: match.anilist_id,
          name: match.name,
          jname: match.jname || "",
          poster: pickFirst(match.poster),
          banner: pickFirst(match.banner),
          genre: Array.isArray(match.genre) ? match.genre.slice(0, 3) : [],
          pg_rating: match.pg_rating || "",
          type: match.type || "",
          status: match.status || "",
        };
      })
      .filter(Boolean)
      .slice(0, limit);

    /* ─── CACHE STORE ─── */
    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(items), "EX", CACHE_TTL);
      } catch (cacheWriteErr) {
        console.warn("[/api/aniflix/latest] Redis write failed:", cacheWriteErr?.message);
      }
    }

    return jsonResponse(items, { "X-Aniflix-Cache": "MISS" });

  } catch (error) {
    console.error("[/api/aniflix/latest] Fetch error:", error?.message ?? error);

    /* 🔁 FALLBACK TO STALE CACHE */
    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          return jsonResponse(JSON.parse(cached), { "X-Aniflix-Cache": "STALE" });
        }
      } catch {}
    }

    return NextResponse.json(
      {
        items: [],
        total: 0,
        error: "Upstream timeout or failure",
        detail: error?.message ?? "Unknown error",  // <-- added for easier debugging
      },
      { status: 500 }
    );
  }
}
