import { NextResponse } from "next/server";

import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent } from "@/lib/contentFilter";
import { getAniflixData } from "@/utils/aniflixFetcher";

export const runtime = "edge";
export const dynamic = "force-dynamic";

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
        next: { revalidate: 0 },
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
    return value.map((entry) => String(entry || "").trim()).find(e => e && e !== "N/A" && e !== "N/A, N/A") || null;
  }
  if (typeof value === "string") {
    return value.split(",").map((entry) => String(entry || "").trim()).find(e => e && e !== "N/A" && e !== "N/A, N/A") || null;
  }
  return null;
}

function parseEpisode(title) {
  const text = String(title || "").trim();
  if (!text) return null;

  let match = text.match(/^(\d{1,4})\s*[-–]/);
  if (match) return Number.parseInt(match[1], 10);

  match = text.match(/\bEP\s*(\d{1,4})\b/i);
  if (match) return Number.parseInt(match[1], 10);

  match = text.match(/S\d+E(\d+)/i);
  if (match) return Number.parseInt(match[1], 10);

  match = text.match(/(?:^|\D)(\d{1,4})(?:\D|$)/);
  return match ? Number.parseInt(match[1], 10) : null;
}

function parseEpisodeFallback(value) {
  const parsed = Number.parseInt(String(value || "").trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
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
        "Cache-Control": "no-store, max-age=0, must-revalidate",
        ...headers,
      },
    }
  );
}

async function fallbackLatestResponse(limit, hideAdultContent, cacheLabel) {
  const fallbackData = await getAniflixData();
  return jsonResponse(buildFallbackItems(fallbackData, limit, hideAdultContent), {
    "X-Aniflix-Cache": cacheLabel,
  });
}

function buildFallbackItems(aniflixData, limit, hideAdultContent) {
  const validData = (aniflixData || []).filter((entry) => {
    if (hideAdultContent && isAdultContent(entry)) return false;
    const poster = pickFirst(entry.poster);
    const banner = pickFirst(entry.banner);
    return poster || banner;
  });

  return validData
    .sort((a, b) => (Number(b.aid) || 0) - (Number(a.aid) || 0))
    .slice(0, limit)
    .map((match) => ({
      fld_id: Array.isArray(match.cid) ? match.cid[0] : (match.cid ? match.cid.split(",")[0] : ""),
      last_updated: new Date().toISOString(),
      ep: parseEpisodeFallback(match.total_episodes),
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
    }));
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

  /* ─── API KEY CHECK ─── */
  const apiKey = process.env.ANIFLIX_FILEMOON_API || "";
  if (!apiKey) {
    try {
      return await fallbackLatestResponse(limit, hideAdultContent, "FALLBACK-NO-KEY");
    } catch {
      return NextResponse.json(
        { items: [], total: 0, error: "Missing Filemoon API key" },
        { status: 500 }
      );
    }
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
          "Accept": "application/json, text/plain, */*",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 AniflixBot/1.0",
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
      return await fallbackLatestResponse(limit, hideAdultContent, "FALLBACK-EMPTY-UPSTREAM");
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
    const aniflixData = await getAniflixData({ forceRefresh: true });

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
      .filter(entry => entry.poster || entry.banner)
      .slice(0, limit);

    if (!items.length) {
      return await fallbackLatestResponse(limit, hideAdultContent, "FALLBACK-NO-MATCHES");
    }

    return jsonResponse(items, { "X-Aniflix-Cache": "BYPASS" });

  } catch (error) {
    console.error("[/api/aniflix/latest] Fetch error:", error?.message ?? error);

    /* ─── FALLBACK TO LOCAL DATA ─── */
    try {
      return await fallbackLatestResponse(limit, hideAdultContent, "FALLBACK");
    } catch (fallbackError) {
      console.error("[/api/aniflix/latest] Fallback also failed:", fallbackError);
      return NextResponse.json(
        {
          items: [],
          total: 0,
          error: "Upstream timeout and fallback failed",
          detail: error?.message ?? "Unknown error",
        },
        { status: 500 }
      );
    }
  }
}
