import { NextResponse } from "next/server";

import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import { HIDE_ADULT_CONTENT_COOKIE, isAdultContent } from "@/lib/contentFilter";
import { getAniflixData } from "@/utils/aniflixFetcher";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const MAX_LIMIT = 50;
const FILEMOON_PAGE_SIZE = 200;
const FILEMOON_LATEST_ENDPOINT = "https://api.byse.sx/file/list";
const EXCLUDED_FOLDER_IDS = new Set(["0", "224380"]);
const DESIDUB_API_BASE = (process.env.DESIDUB_API_BASE || process.env.NEXT_PUBLIC_DESIDUB_API_BASE || "https://desidub-api.pages.dev/api").replace(/\/+$/, "");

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

function cleanTitle(title) {
  if (!title) return "";
  return String(title)
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findAniflixMatch(item, aniflixData) {
  // 1. Try AniList ID
  if (item.anilist_id) {
    const match = aniflixData.find(a => a.anilist_id && String(a.anilist_id) === String(item.anilist_id));
    if (match) return match;
  }
  
  // 2. Try MAL ID (treat aid from desidub as MAL ID)
  if (item.aid) {
    const match = aniflixData.find(a => a.mal_id && String(a.mal_id) === String(item.aid));
    if (match) return match;
  }
  
  // 3. Try Name Matching
  if (item.name) {
    const cleanItemName = cleanTitle(item.name);
    const cleanItemJName = cleanTitle(item.jname);
    
    // exact clean match on name/jname
    let match = aniflixData.find(a => 
      (a.name && cleanTitle(a.name) === cleanItemName) ||
      (a.jname && cleanTitle(a.jname) === cleanItemName) ||
      (cleanItemJName && a.name && cleanTitle(a.name) === cleanItemJName) ||
      (cleanItemJName && a.jname && cleanTitle(a.jname) === cleanItemJName)
    );
    if (match) return match;
    
    // match in alternative titles (ranime, rname, sname)
    match = aniflixData.find(a => {
      const altNames = [
        ...(Array.isArray(a.ranime) ? a.ranime : []),
        ...(Array.isArray(a.rname) ? a.rname : []),
        ...(Array.isArray(a.sname) ? a.sname : [])
      ].map(cleanTitle);
      return altNames.includes(cleanItemName) || (cleanItemJName && altNames.includes(cleanItemJName));
    });
    if (match) return match;
  }
  return null;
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

  // Fetch Aniflix database
  const aniflixData = await getAniflixData({ forceRefresh: true });

  // Fetch from DesiDub
  const desidubUrl = `${DESIDUB_API_BASE}/home`;
  let desidubFiles = [];
  try {
    const desidubResponse = await fetchWithTimeout(
      desidubUrl,
      {
        method: "GET",
        headers: {
          "Accept": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 AniflixBot/1.0",
        },
      },
      7000,
      1
    );
    if (desidubResponse.ok) {
      const desidubData = await desidubResponse.json();
      desidubFiles = Array.isArray(desidubData?.data?.latestEpisode)
        ? desidubData.data.latestEpisode
        : [];
    }
  } catch (err) {
    console.error("[/api/aniflix/latest] DesiDub fetch failed:", err?.message || err);
  }

  const processedDesidubItems = desidubFiles
    .map((item) => {
      const match = findAniflixMatch(item, aniflixData);
      
      if (hideAdultContent && match && isAdultContent(match)) return null;

      return {
        fld_id: "desidub-" + (item.fld_id || item.id || Math.random()),
        last_updated: item.last_updated || new Date().toISOString(),
        ep: null, // tag as "New Episode"
        aid: match ? match.aid : null,
        anilist_id: match ? match.anilist_id : item.anilist_id,
        name: match ? match.name : item.name,
        jname: (match && match.jname) || item.jname || "",
        poster: pickFirst(match ? match.poster : item.poster),
        banner: pickFirst(match ? match.banner : item.banner),
        genre: Array.isArray(match?.genre) ? match.genre.slice(0, 3) : (Array.isArray(item.genre) ? item.genre.slice(0, 3) : []),
        pg_rating: (match && match.pg_rating) || item.pg_rating || "",
        type: (match && match.type) || item.type || "",
        status: (match && match.status) || item.status || "",
      };
    })
    .filter(Boolean)
    .filter(entry => entry.poster || entry.banner);

  /* ─── API KEY CHECK ─── */
  const apiKey = process.env.ANIFLIX_FILEMOON_API || "";
  if (!apiKey) {
    const localFallbackItems = buildFallbackItems(aniflixData, limit * 2, hideAdultContent);
    const merged = [...localFallbackItems, ...processedDesidubItems];
    merged.sort((a, b) => new Date(b.last_updated) - new Date(a.last_updated));

    const seen = new Set();
    const finalItems = [];
    for (const item of merged) {
      const keyAnilist = item.anilist_id ? `anilist-${item.anilist_id}` : null;
      const keyAid = item.aid ? `aid-${item.aid}` : null;
      const keyName = (item.anilist_id || item.aid) ? null : `name-${cleanTitle(item.name)}`;
      const isDuplicate = (keyAnilist && seen.has(keyAnilist)) || 
                          (keyAid && seen.has(keyAid)) || 
                          (keyName && seen.has(keyName));
      if (!isDuplicate) {
        if (keyAnilist) seen.add(keyAnilist);
        if (keyAid) seen.add(keyAid);
        if (keyName) seen.add(keyName);
        finalItems.push(item);
      }
    }

    return jsonResponse(finalItems.slice(0, limit), { "X-Aniflix-Cache": "FALLBACK-NO-KEY-HYBRID" });
  }

  try {
    /* ─── FETCH FROM FILEMOON ─── */
    const upstreamUrl = new URL(FILEMOON_LATEST_ENDPOINT);
    upstreamUrl.searchParams.set("key", apiKey);
    upstreamUrl.searchParams.set("page", "1");
    upstreamUrl.searchParams.set("per_page", String(FILEMOON_PAGE_SIZE));

    const upstreamResponse = await fetchWithTimeout(
      upstreamUrl.toString(),
      {
        method: "GET",
        headers: {
          "Accept": "application/json, text/plain, */*",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 AniflixBot/1.0",
        },
      },
      12000,
      2
    );

    const upstreamData = await upstreamResponse.json();
    const files = Array.isArray(upstreamData?.result?.files)
      ? upstreamData.result.files
      : [];

    let processedFilemoonItems = [];
    if (files.length) {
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

      processedFilemoonItems = [...latestByFolder.values()]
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
        .filter(entry => entry.poster || entry.banner);
    }

    const merged = [...processedFilemoonItems, ...processedDesidubItems];
    merged.sort((a, b) => new Date(b.last_updated) - new Date(a.last_updated));

    const seen = new Set();
    const finalItems = [];
    for (const item of merged) {
      const keyAnilist = item.anilist_id ? `anilist-${item.anilist_id}` : null;
      const keyAid = item.aid ? `aid-${item.aid}` : null;
      const keyName = (item.anilist_id || item.aid) ? null : `name-${cleanTitle(item.name)}`;
      const isDuplicate = (keyAnilist && seen.has(keyAnilist)) || 
                          (keyAid && seen.has(keyAid)) || 
                          (keyName && seen.has(keyName));
      if (!isDuplicate) {
        if (keyAnilist) seen.add(keyAnilist);
        if (keyAid) seen.add(keyAid);
        if (keyName) seen.add(keyName);
        finalItems.push(item);
      }
    }

    if (!finalItems.length) {
      const localFallbackItems = buildFallbackItems(aniflixData, limit, hideAdultContent);
      return jsonResponse(localFallbackItems, { "X-Aniflix-Cache": "FALLBACK-NO-MATCHES" });
    }

    return jsonResponse(finalItems.slice(0, limit), { "X-Aniflix-Cache": "BYPASS" });

  } catch (error) {
    console.error("[/api/aniflix/latest] Fetch error:", error?.message ?? error);

    /* ─── FALLBACK TO LOCAL DATA ─── */
    try {
      const localFallbackItems = buildFallbackItems(aniflixData, limit * 2, hideAdultContent);
      const merged = [...localFallbackItems, ...processedDesidubItems];
      merged.sort((a, b) => new Date(b.last_updated) - new Date(a.last_updated));

      const seen = new Set();
      const finalItems = [];
      for (const item of merged) {
        const keyAnilist = item.anilist_id ? `anilist-${item.anilist_id}` : null;
        const keyAid = item.aid ? `aid-${item.aid}` : null;
        const keyName = (item.anilist_id || item.aid) ? null : `name-${cleanTitle(item.name)}`;
        const isDuplicate = (keyAnilist && seen.has(keyAnilist)) || 
                            (keyAid && seen.has(keyAid)) || 
                            (keyName && seen.has(keyName));
        if (!isDuplicate) {
          if (keyAnilist) seen.add(keyAnilist);
          if (keyAid) seen.add(keyAid);
          if (keyName) seen.add(keyName);
          finalItems.push(item);
        }
      }

      return jsonResponse(finalItems.slice(0, limit), {
        "X-Aniflix-Cache": "FALLBACK-HYBRID-ERROR",
      });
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

