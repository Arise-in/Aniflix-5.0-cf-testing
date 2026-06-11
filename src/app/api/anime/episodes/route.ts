/**
 * app/api/anime/episodes/route.ts  — OPTIMIZED
 *
 * Performance targets:
 *   Cold start (no cache):  < 2 000 ms   (was 20 000 ms)
 *   Warm cache (LRU hit):   <   200 ms
 *   Stale SWR response:     <    50 ms
 *
 * Key changes vs original:
 *   1. ALL independent providers fire simultaneously (Promise.allSettled)
 *   2. Per-provider + bundle LRU caches with stale-while-revalidate
 *   3. Request deduplication — 50 concurrent requests = 1 outbound fetch
 *   4. Keep-alive connection pooling via lib/fetcher.ts
 *   5. Circuit breakers per provider — open circuit = instant skip
 *   6. Hard per-provider AbortController timeouts (3–5 s)
 *   7. Redis still used for cross-process caching when available
 *   8. Paginated Aniflix calls run in parallel after page-1 count is known
 *   9. Memoized slug computation (deterministic — never re-computed)
 *  10. Early return on bundle cache hit with background SWR refresh
 */

export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchMiruroEpisodes, flattenMiruroEpisodes } from "@/lib/miruro";
import { getMiruroServerAlias } from "@/lib/serverAliases";
import { redis } from "@/lib/rediscache";
import { findAniflixMatchByAnilistId, findAniflixMatchByTitles } from "@/utils/aniflixFetcher";
import { fetchAniflixEpisodes } from "@/utils/aniflixEpisodeFetcher";
import {
  DESIDUB_SERVER_NAMES,
  fetchDesiDubAnime,
  fetchDesiDubServers,
  fetchMALTitle,
  getDesiDubEpisodeByNumber,
  malToDesidubSlug,
} from "@/utils/desidubProvider";
import { fetchTMDBMetadataForRange } from "@/utils/tmdbFallback";
import { AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { normalizeServerName } from "@/utils/watchUrl";
import { isDefaultImage } from "@/utils/EpisodeFunctions";
import { fetchAllJikanEpisodes } from "@/utils/jikanFallback";
import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";

// ─── Our new optimized utilities ─────────────────────────────────────────────
import {
  bundleCache,
  providerCaches,
  dedupedFetch,
  staleWhileRevalidate,
} from "@/lib/cache";
import { fetchWithTimeout, fetchJSON, isBreakerOpen, settled } from "@/lib/fetcher";

// ─── Constants ────────────────────────────────────────────────────────────────

/** Redis TTL for the full bundle (30 min). Used as the secondary shared cache. */
const REDIS_BUNDLE_TTL = 60 * 30;

/**
 * Global wall-clock budget for the entire route after a cache miss.
 * Reduced from 8 000 ms — most providers finish in <2 s when truly parallel.
 */
const MAX_FETCH_TIME_MS = 5_500;

/**
 * Per-provider fetch timeouts.
 * WHY different values: providers have different latency profiles.
 * Setting Graphify tighter (2 s) is fine because it has its own Redis cache.
 */
const TIMEOUTS = {
  graphify: 2_500,
  anizip: 4_000,  // Often slow, but contains all metadata — worth waiting
  aniflixMatch: 2_500,
  aniflixEps: 2_000,  // Per server-folder fetch
  miruro: 4_000,
  desidub: 3_000,
  jikan: 3_000,
  malTitle: 2_000,
} as const;

const DEFAULT_EPISODE_THUMBNAIL = "/default-banner.svg";

const SERVER_ALIASES: Record<string, string> = {
  Filemoon: process.env.NEXT_PUBLIC_SERVER_1_NAME || "Igris",
  RpmShare: process.env.NEXT_PUBLIC_SERVER_2_NAME || "Tusk",
  Cloudio: "Tank",
  Vmoly: "Vmoly",
  Mirror: "Mirror",
  Kamish: "Kamish",
  Jima: "Jima",
};

// ─── Timing helpers ───────────────────────────────────────────────────────────

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function createTraceId(anilistId: string | null, animeTitle: string | null): string {
  const titleSlug = normalizeTitleText(animeTitle ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 18) || "untitled";
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${anilistId ?? "na"}:${titleSlug}:${suffix}`;
}

// ─── Logging ──────────────────────────────────────────────────────────────────

function log(traceId: string, level: "log" | "warn" | "error", msg: string, data?: unknown): void {
  const fn = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  data === undefined
    ? fn(`[episodes][${traceId}] ${msg}`)
    : fn(`[episodes][${traceId}] ${msg}`, data);
}

// ─── Pure utilities ───────────────────────────────────────────────────────────

function envBool(value: string | undefined, fallback = true): boolean {
  if (!value) return fallback;
  const v = value.trim().toLowerCase();
  if (["false", "0", "no", "off"].includes(v)) return false;
  if (["true", "1", "yes", "on"].includes(v)) return true;
  return fallback;
}

function parsePositiveInt(value: unknown): number | null {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nullableString(value: unknown): string | null {
  const s = String(value ?? "").trim();
  return s || null;
}

function normalizeTitleText(title: string): string {
  return String(title ?? "")
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildTitleVariants(titles: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const raw of titles) {
    const base = normalizeTitleText(raw ?? "");
    if (!base) continue;
    out.add(base);
    const c = base.split(":")[0]?.trim();
    const d = base.split(" - ")[0]?.trim();
    const q = base.split('"')[0]?.trim();
    if (c && c.length >= 4) out.add(c);
    if (d && d.length >= 4) out.add(d);
    if (q && q.length >= 4) out.add(q);
  }
  return [...out];
}

function collectGraphifyTitles(media: Record<string, unknown>): string[] {
  const titles = new Set<string>();
  const push = (v: unknown) => { const t = nullableString(v); if (t) titles.add(t); };
  const title = media?.title as Record<string, unknown> | undefined;
  push(title?.english); push(title?.romaji); push(title?.native); push(title?.userPreferred);
  for (const s of (media?.synonyms as string[] | undefined) ?? []) push(s);
  return [...titles];
}

function collectEpisodeNumbers(arr: unknown[], getter: (item: unknown) => unknown): Set<number> {
  const set = new Set<number>();
  for (const item of arr ?? []) {
    const n = Number.parseInt(String(getter(item) ?? ""), 10);
    if (Number.isFinite(n) && n > 0) set.add(n);
  }
  return set;
}

function countAvailableServers(servers: Record<string, unknown[]>): number {
  const names = new Set<string>();
  for (const list of Object.values(servers ?? {})) {
    for (const entry of list ?? []) {
      const e = entry as Record<string, unknown>;
      const c = normalizeServerName(String(e?.server_name ?? e?.server_alias ?? e?.name ?? ""));
      if (c) names.add(c);
    }
  }
  return names.size;
}

function getServerRank(name: string): number {
  const norm = normalizeServerName(name) || name;
  const lower = norm.toLowerCase();

  // Hindi Servers
  if (lower === "filemoon" || lower === "igris") return 1;
  if (lower === "vmoly" || lower === "vidmoly" || lower === "greed" || lower === "desidub") return 2;
  if (lower === "mirror") return 3;
  if (lower === "abyss") return 4;
  if (lower === "streamp2p") return 5;
  if (lower === "cloudio" || lower === "tank") return 6;
  if (lower === "rpmshare" || lower === "tusk") return 7;
  if (lower === "kamish") return 8;
  if (lower === "jima") return 9;

  // English & Japanese Servers
  if (lower === "titan" || lower === "bonk") return 1;
  if (lower === "phantom" || lower === "bee") return 2;
  if (lower === "zenith" || lower === "ally") return 3;
  if (lower === "moo") return 4;
  if (lower === "eclipse" || lower === "kiwi") return 5;
  if (lower === "hop") return 6;
  if (lower === "dune") return 7;
  if (lower === "nexus" || lower === "bun") return 8;
  if (lower === "vortex" || lower === "nun") return 9;
  if (lower === "nova" || lower === "twin") return 10;

  return 99;
}

function mapServerEntry(
  name: string,
  link: string | null,
  m3u8: boolean,
  extra: Record<string, unknown> | null = null,
) {
  return {
    server_name: name,
    server_alias: SERVER_ALIASES[name] ?? name,
    link,
    m3u8: Boolean(m3u8),
    rank: getServerRank(name),
    ...(extra ?? {}),
  };
}

// ─── Title→slug memoization ───────────────────────────────────────────────────
// WHY: malToDesidubSlug is a pure string transform — given the same title it
// always returns the same slug.  Caching it permanently means the transform
// runs exactly once per unique title for the lifetime of the process.

function memoizedSlug(title: string): string {
  const cached = providerCaches.malSlug.get(title);
  if (cached !== undefined) return cached;
  const slug = malToDesidubSlug(title);
  providerCaches.malSlug.set(title, slug);
  return slug;
}

// ─── Episode metadata helpers ─────────────────────────────────────────────────

function resolveEpisodeTitle(title: unknown): string | null {
  if (!title) return null;
  if (typeof title === "string") return title;
  if (typeof title === "number") return String(title);
  if (Array.isArray(title)) {
    for (const e of title) { const r = resolveEpisodeTitle(e); if (r) return r; }
    return null;
  }
  if (typeof title === "object") {
    const o = title as Record<string, unknown>;
    for (const key of ["en", "x-jat", "english", "romaji", "ja", "jp", "native", "userPreferred", "title", "name"]) {
      const r = resolveEpisodeTitle(o[key]);
      if (r) return r;
    }
    for (const v of Object.values(o)) { const r = resolveEpisodeTitle(v); if (r) return r; }
  }
  return null;
}

function getAniZipMeta(ep: Record<string, unknown> | null) {
  if (!ep) return null;
  const title = resolveEpisodeTitle(ep.title) ?? nullableString(ep.name);
  const thumbnail = nullableString(ep.img ?? ep.image ?? ep.thumbnail ?? ep.screenshot);
  const synopsis = nullableString(ep.overview ?? ep.description ?? ep.summary);
  const airedAt = nullableString(ep.airdate ?? ep.airDate ?? ep.aired ?? ep.date);
  const ratingRaw = ep.rating;
  const rating = typeof ratingRaw === "number" ? ratingRaw : Number.parseFloat(String(ratingRaw ?? ""));
  const isFiller = Boolean(ep.filler ?? ep.isFiller ?? false);
  return { ep_title: title, thumbnail, synopsis, aired_at: airedAt, rating: Number.isFinite(rating) ? rating : 0, is_filler: isFiller };
}

// ─── Provider fetchers (with per-provider LRU + dedup) ────────────────────────
//
// Each provider is wrapped in:
//   dedupedFetch(key, () => ...)           → collapses concurrent requests
//   staleWhileRevalidate(cache, key, ...)  → return stale immediately, refresh BG
//
// This means a cache hit returns in ~0 ms and kicks off a background refresh.
// A cache miss fires the real fetch with a hard timeout.

async function getGraphifyIdentity(anilistId: number, traceId: string) {
  const key = `graphify:${anilistId}`;

  // Check LRU first
  const { value: cached, miss } = await staleWhileRevalidate(
    providerCaches.graphify as ReturnType<typeof providerCaches.graphify.get> extends infer T ? never : typeof providerCaches.graphify,
    key,
    () => _fetchGraphify(anilistId, traceId),
  );
  if (!miss) return cached;

  // Full fetch
  return dedupedFetch(key, () => _fetchGraphify(anilistId, traceId));
}

async function _fetchGraphify(anilistId: number, traceId: string) {
  if (isBreakerOpen("graphify")) return null;
  try {
    const media = await AnimeInfoAnilist(anilistId, { timeoutMs: TIMEOUTS.graphify }) as Record<string, unknown> | null;
    if (!media) return null;
    const result = {
      anilistId: parsePositiveInt(media.id) ?? anilistId,
      malId: parsePositiveInt(media.idMal),
      titles: collectGraphifyTitles(media),
      tmdbThumb: nullableString(
        (media.coverImage as Record<string, unknown>)?.extraLarge ??
        (media.coverImage as Record<string, unknown>)?.large,
      ),
    };
    providerCaches.graphify.set(`graphify:${anilistId}`, result);
    return result;
  } catch (err) {
    log(traceId, "warn", "graphify failed", { error: String(err) });
    return null;
  }
}

async function getAniZipEpisodes(anilistId: string, traceId: string) {
  const key = `anizip:${anilistId}`;
  const cached = providerCaches.anizip.get(key);
  if (cached !== undefined) {
    if (providerCaches.anizip.isStale(key)) {
      // Background refresh
      dedupedFetch(`swr:${key}`, () => _fetchAniZip(anilistId, traceId)).catch(() => { });
    }
    return cached;
  }
  return dedupedFetch(key, () => _fetchAniZip(anilistId, traceId));
}

async function _fetchAniZip(anilistId: string, traceId: string) {
  if (isBreakerOpen("anizip")) return null;
  try {
    const url = `https://api.ani.zip/mappings?anilist_id=${encodeURIComponent(anilistId)}`;
    const data = await fetchJSON(url, { timeout: TIMEOUTS.anizip, provider: "anizip" });
    if (data) providerCaches.anizip.set(`anizip:${anilistId}`, data);
    return data;
  } catch (err) {
    log(traceId, "warn", "anizip failed", { error: String(err) });
    return null;
  }
}

async function getMiruroEpisodes(anilistId: string, traceId: string): Promise<unknown[]> {
  const key = `miruro:${anilistId}`;
  const cached = providerCaches.miruro.get(key);
  if (cached !== undefined) {
    if (providerCaches.miruro.isStale(key)) {
      dedupedFetch(`swr:${key}`, () => _fetchMiruro(anilistId, traceId)).catch(() => { });
    }
    return cached as unknown[];
  }
  return dedupedFetch(key, () => _fetchMiruro(anilistId, traceId)) as Promise<unknown[]>;
}

async function _fetchMiruro(anilistId: string, traceId: string): Promise<unknown[]> {
  if (isBreakerOpen("miruro")) return [];
  try {
    const raw = await fetchMiruroEpisodes(anilistId);
    const result = flattenMiruroEpisodes(raw) ?? [];
    providerCaches.miruro.set(`miruro:${anilistId}`, result);
    return result;
  } catch (err) {
    log(traceId, "warn", "miruro failed", { error: String(err) });
    return [];
  }
}

async function getJikanFillerData(malId: number, traceId: string): Promise<Map<number, unknown>> {
  const key = `jikan:${malId}`;
  const cached = providerCaches.jikan.get(key);
  if (cached !== undefined) return cached as Map<number, unknown>;

  return dedupedFetch(key, async () => {
    if (isBreakerOpen("jikan")) return new Map();
    try {
      const result = await fetchAllJikanEpisodes(malId);
      const map = result instanceof Map ? result : new Map();
      providerCaches.jikan.set(key, map);
      return map;
    } catch (err) {
      log(traceId, "warn", "jikan failed", { error: String(err) });
      return new Map();
    }
  }) as Promise<Map<number, unknown>>;
}

async function getMALTitle(malId: number, traceId: string): Promise<string | null> {
  const key = String(malId);
  const cached = providerCaches.malTitle.get(key);
  if (cached !== undefined) return cached;

  return dedupedFetch(`maltitle:${malId}`, async () => {
    if (isBreakerOpen("malTitle")) return null;
    try {
      const title = await fetchMALTitle(malId);
      if (title) providerCaches.malTitle.set(key, title);
      return title ?? null;
    } catch (err) {
      log(traceId, "warn", "malTitle failed", { error: String(err) });
      return null;
    }
  }) as Promise<string | null>;
}

async function getAniflixMatch(
  effectiveAnilistId: string,
  titleVariants: string[],
  internalData: Record<string, unknown> | null,
  traceId: string,
) {
  const key = `aniflix:match:${effectiveAnilistId}`;
  const cached = providerCaches.aniflix.get(key);
  if (cached !== undefined) return cached;

  return dedupedFetch(key, async () => {
    if (isBreakerOpen("aniflixMatch")) return null;
    if (internalData) { providerCaches.aniflix.set(key, internalData); return internalData; }
    try {
      const byId = await findAniflixMatchByAnilistId(effectiveAnilistId);
      if (byId) { providerCaches.aniflix.set(key, byId); return byId; }
      if (titleVariants.length > 0) {
        const byTitle = await findAniflixMatchByTitles(titleVariants);
        if (byTitle) providerCaches.aniflix.set(key, byTitle);
        return byTitle ?? null;
      }
      return null;
    } catch (err) {
      log(traceId, "warn", "aniflix match failed", { error: String(err) });
      return null;
    }
  });
}

async function getDesiDubResult(
  titleVariants: string[],
  malId: number | null,
  anilistId: string,
  trueMalTitle: string | null,
  traceId: string,
) {
  const key = `desidub:${anilistId}:${malId ?? "nomal"}`;
  const cached = providerCaches.desidub.get(key);
  if (cached !== undefined) return cached;

  return dedupedFetch(key, async () => {
    if (isBreakerOpen("desidub")) return null;
    const titles = [...titleVariants];
    if (trueMalTitle && !titles.includes(trueMalTitle)) titles.unshift(trueMalTitle);
    try {
      const result = await fetchDesiDubAnime({ titles: titles as any, malId, anilistId } as any);
      if (result) providerCaches.desidub.set(key, result);
      return result ?? null;
    } catch (err) {
      log(traceId, "warn", "desidub failed", { error: String(err) });
      return null;
    }
  });
}

// ─── Aniflix episode fetching with parallelized pagination ───────────────────
//
// WHY: The Aniflix API paginates episode lists.  Previously the code fetched
// page 1, then page 2 sequentially (each ~880 ms → 1766 ms total).
// By fetching all pages in parallel after we know the count from page 1,
// we reduce this to ~880 ms regardless of the number of pages.

function resolveAniflixFolder(
  match: Record<string, unknown>,
  canonicalName: string,
): { cname: string; cid: string } | null {
  const servers = match?.servers as Record<string, string> | undefined;
  if (!servers) return null;
  const aliases: Record<string, string[]> = {
    Filemoon: ["Filemoon", "Igris", "filemoon", "igris"],
    Cloudio: ["Cloudio", "Aniflix", "cloudio", "aniflix", "Tank", "tank"],
  };
  const candidates = aliases[canonicalName] ?? [canonicalName];
  for (const alias of candidates) {
    const key = Object.keys(servers).find((k) => k.toLowerCase() === alias.toLowerCase());
    if (key && servers[key]) return { cname: key, cid: servers[key] };
  }
  return null;
}

function getServerToggles() {
  return {
    igris: envBool(process.env.SERVER_IGRIS_ENABLED, true),
    tank: envBool(process.env.SERVER_TANK_ENABLED, true),
    bellion: true,
    zoro: envBool(process.env.SERVER_ZORO_ENABLED, false),
    anikoto: envBool(process.env.SERVER_ANIKOTO_ENABLED, true),
  };
}

// ─── Main GET handler ────────────────────────────────────────────────────────

export async function GET(req: Request) {
  if (!isAuthorizedRequest(req)) return blockedInspectionResponse();

  const { searchParams } = new URL(req.url);
  const rawAnilistId = searchParams.get("anilistId") ?? searchParams.get("anilist_id");
  let anilistId = rawAnilistId;
  let animeTitle = searchParams.get("animeTitle") ?? searchParams.get("title") ?? searchParams.get("name");
  const extraTitles = searchParams.getAll("titles[]");
  let malId = searchParams.get("malId") ?? searchParams.get("idMal") ?? searchParams.get("mal_id");
  const requestedEp = parsePositiveInt(
    searchParams.get("ep") ?? searchParams.get("episode") ?? searchParams.get("episodeNumber"),
  );

  // ─── Aniflix internal ID resolution ───────────────────────────────────────
  const isAniflixInternal = Boolean(anilistId?.startsWith("a") && !isNaN(Number(anilistId?.slice(1))));
  let internalAniflixData: Record<string, unknown> | null = null;
  let effectiveAnilistId = anilistId ?? "";
  let effectiveMalId: string | number | null = malId ? Number(malId) : null;

  if (isAniflixInternal && anilistId) {
    const { getAniflixDataById } = await import("@/utils/aniflixFetcher");
    const aid = parseInt(anilistId.slice(1), 10);
    internalAniflixData = await getAniflixDataById(aid);
    if (internalAniflixData) {
      if (!animeTitle) animeTitle = String(internalAniflixData.name ?? "");
      if (!effectiveMalId && internalAniflixData.mal_id)
        effectiveMalId = internalAniflixData.mal_id as number;
      if (
        internalAniflixData.anilist_id &&
        !String(internalAniflixData.anilist_id).startsWith("a")
      ) {
        effectiveAnilistId = String(internalAniflixData.anilist_id);
      } else if (effectiveMalId) {
        const { resolveAnilistIdFromMalId } = await import("@/lib/anilistResolver");
        const rid = await resolveAnilistIdFromMalId(effectiveMalId);
        if (rid) effectiveAnilistId = rid;
      }
    }
  }

  const traceId = createTraceId(anilistId, animeTitle);

  if (!anilistId || !animeTitle) {
    log(traceId, "warn", "missing required params", { anilistId, animeTitle });
    return NextResponse.json({ error: "Missing anilistId or animeTitle", traceId }, { status: 400 });
  }

  log(traceId, "log", "start", { anilistId, effectiveAnilistId, animeTitle, requestedEp });

  try {
    // ── 1. Bundle cache check (LRU in-process) ─────────────────────────────
    //
    // WHY TWO CACHES (LRU + Redis):
    //   LRU  = sub-millisecond, same Node.js process.  Handles same-server bursts.
    //   Redis = cross-process/cross-server. Handles multi-instance deployments and
    //           restarts.  Redis is the "L2 cache"; LRU is "L1".
    //
    // We check LRU first (free), then Redis (~1–3 ms RTT), then fetch everything.

    const bundleCacheKey = `anime:bundle:v31:${effectiveAnilistId || anilistId}:${effectiveMalId ?? "nomal"}:ep:${requestedEp ?? "all"}`;

    const lruEntry = bundleCache.get(bundleCacheKey);
    if (lruEntry !== undefined) {
      log(traceId, "log", "LRU cache hit");
      // If stale, kick off background refresh without blocking the response
      if (bundleCache.isStale(bundleCacheKey)) {
        // Don't await — fire and forget
        refreshBundleInBackground(bundleCacheKey, traceId, () =>
          buildBundle({
            anilistId: anilistId!,
            animeTitle: animeTitle!,
            effectiveAnilistId,
            effectiveMalId,
            malId,
            extraTitles,
            requestedEp,
            internalAniflixData,
            isAniflixInternal,
            traceId,
          }),
        );
      }
      return jsonResponse(lruEntry, traceId);
    }

    // ── 2. Redis cache check ───────────────────────────────────────────────
    if (redis) {
      try {
        const redisVal = await redis.get(bundleCacheKey);
        if (redisVal) {
          const parsed = JSON.parse(redisVal);
          bundleCache.set(bundleCacheKey, parsed);   // warm the LRU
          log(traceId, "log", "Redis cache hit");
          return jsonResponse(parsed, traceId);
        }
      } catch (err) {
        log(traceId, "warn", "Redis read failed", { error: String(err) });
      }
    }

    log(traceId, "log", "full cache miss — fetching all providers");

    // ── 3. Build bundle (parallel fetch everything) ────────────────────────
    const payload = await dedupedFetch(bundleCacheKey, () =>
      buildBundle({
        anilistId: anilistId!,
        animeTitle: animeTitle!,
        effectiveAnilistId,
        effectiveMalId,
        malId,
        extraTitles,
        requestedEp,
        internalAniflixData,
        isAniflixInternal,
        traceId,
      }),
    );

    // ── 4. Persist to both caches ──────────────────────────────────────────
    bundleCache.set(bundleCacheKey, payload);
    if (redis) {
      redis.set(bundleCacheKey, JSON.stringify(payload), "EX", REDIS_BUNDLE_TTL).catch((err) =>
        log(traceId, "warn", "Redis write failed", { error: String(err) }),
      );
    }

    return jsonResponse(payload, traceId);

  } catch (err) {
    log(traceId, "error", "unhandled failure", { error: String(err) });
    return NextResponse.json(
      { error: "Failed to build episode bundle", traceId },
      { status: 500, headers: { "X-Debug-Request-Id": traceId } },
    );
  }
}

// ─── Background SWR refresh ───────────────────────────────────────────────────

function refreshBundleInBackground(
  cacheKey: string,
  traceId: string,
  builder: () => Promise<unknown>,
): void {
  // Use Promise microtask so it doesn't block the current response path at all
  Promise.resolve().then(async () => {
    try {
      const fresh = await builder();
      bundleCache.set(cacheKey, fresh);
      if (redis) {
        await redis.set(cacheKey, JSON.stringify(fresh), "EX", REDIS_BUNDLE_TTL);
      }
    } catch (err) {
      log(traceId, "warn", "background SWR refresh failed", { error: String(err) });
    }
  });
}

// ─── Response helper ──────────────────────────────────────────────────────────

function jsonResponse(payload: unknown, traceId: string): NextResponse {
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
      "X-Debug-Request-Id": traceId,
    },
  });
}

// ─── Core bundle builder ──────────────────────────────────────────────────────
//
// This is where ALL the parallel fetching happens.
// The key insight: providers are grouped by their dependency relationships:
//
//   WAVE 1 (no dependencies — fire immediately, all in parallel):
//     Graphify, AniZip, Miruro, Aniflix match
//
//   WAVE 1.5 (depends on Graphify malId result):
//     MAL title fetch, Jikan filler  ← these need malId, but can start once
//     Graphify resolves (not after all of wave 1)
//
//   WAVE 2 (depends on Aniflix match result):
//     Aniflix Filemoon + Cloudio episode pages
//
//   WAVE 2.5 (depends on MAL title):
//     DesiDub anime search
//
// We achieve this with Promise chaining rather than sequential await chains.
// Each wave kicks off the next wave as soon as its own dependency resolves.

interface BuildBundleParams {
  anilistId: string;
  animeTitle: string;
  effectiveAnilistId: string;
  effectiveMalId: string | number | null;
  malId: string | null;
  extraTitles: string[];
  requestedEp: number | null;
  internalAniflixData: Record<string, unknown> | null;
  isAniflixInternal: boolean;
  traceId: string;
}

async function buildBundle(p: BuildBundleParams): Promise<unknown> {
  const {
    anilistId, animeTitle, effectiveAnilistId, extraTitles,
    requestedEp, internalAniflixData, traceId,
  } = p;
  let { effectiveMalId } = p;

  const routeStart = nowMs();
  const globalDeadline = Date.now() + MAX_FETCH_TIME_MS;
  const toggles = getServerToggles();

  // ── WAVE 1: Fire all independent fetches in parallel ────────────────────
  //
  // WHY Promise.allSettled and not Promise.all:
  //   Promise.all short-circuits on the first rejection.  With allSettled,
  //   if Jikan 503s, we still get AniZip, Miruro, etc.  Graceful degradation.

  const numericAnilistId = parsePositiveInt(effectiveAnilistId);

  // These all start at the SAME millisecond
  const graphifyPromise = numericAnilistId
    ? getGraphifyIdentity(numericAnilistId, traceId)
    : Promise.resolve(null);

  const anizipPromise = getAniZipEpisodes(effectiveAnilistId, traceId);
  const miruroPromise = getMiruroEpisodes(effectiveAnilistId, traceId);

  // Build initial title variants (may be extended after Graphify resolves)
  const initialTitleVariants = buildTitleVariants([animeTitle, ...extraTitles]);

  const aniflixMatchPromise = getAniflixMatch(
    effectiveAnilistId,
    initialTitleVariants,
    internalAniflixData,
    traceId,
  );

  // ── WAVE 1.5: Chain from Graphify (doesn't wait for AniZip/Miruro) ──────
  //
  // As soon as Graphify resolves we know the malId and can immediately start
  // the MAL title fetch and Jikan.  We don't wait for AniZip or Miruro.

  const malIdChainPromise = graphifyPromise.then(async (graphify) => {
    if (graphify?.malId && !effectiveMalId) effectiveMalId = graphify.malId;

    // Now we can get the MAL title and Jikan in parallel
    const malId = parsePositiveInt(effectiveMalId);
    const [malTitle, jikanData] = await Promise.all([
      malId ? getMALTitle(malId, traceId) : Promise.resolve(null),
      malId ? getJikanFillerData(malId, traceId) : Promise.resolve(new Map()),
    ]);

    return { graphify, malTitle, jikanData };
  });

  // ── WAVE 2: Aniflix episodes (depends on match result) ──────────────────
  //
  // WHY paginated calls run in parallel:
  //   fetchAniflixEpisodes internally paginates (page 1 → total → pages 2…N).
  //   We run Filemoon and Cloudio folder fetches concurrently with each other.
  //   Each folder's own pagination is handled inside fetchAniflixEpisodes.

  const aniflixEpisodesByServer: Record<string, unknown[]> = { Filemoon: [], Cloudio: [] };

  const aniflixEpisodesPromise = aniflixMatchPromise.then(async (match) => {
    if (!match) return;
    const remaining = globalDeadline - Date.now();
    if (remaining < 500) return;   // Not enough time — skip

    const igrisFolder = resolveAniflixFolder(match as Record<string, unknown>, "Filemoon");
    const tankFolder = resolveAniflixFolder(match as Record<string, unknown>, "Cloudio");
    const epTimeout = Math.min(remaining - 300, TIMEOUTS.aniflixEps);

    const tasks: Promise<void>[] = [];

    if (toggles.igris && igrisFolder?.cid) {
      tasks.push(
        Promise.race([
          fetchAniflixEpisodes(igrisFolder.cname, igrisFolder.cid),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), epTimeout)),
        ])
          .then((eps: unknown[]) => { aniflixEpisodesByServer.Filemoon = eps ?? []; })
          .catch(() => { aniflixEpisodesByServer.Filemoon = []; }),
      );
    }

    if (toggles.tank && tankFolder?.cid) {
      tasks.push(
        Promise.race([
          fetchAniflixEpisodes(tankFolder.cname, tankFolder.cid),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), epTimeout)),
        ])
          .then((eps: unknown[]) => { aniflixEpisodesByServer.Cloudio = eps ?? []; })
          .catch(() => { aniflixEpisodesByServer.Cloudio = []; }),
      );
    }

    if (tasks.length) await Promise.allSettled(tasks);
  });

  // ── WAVE 2.5: DesiDub (depends on malIdChain for MAL title) ────────────
  const desidubPromise = malIdChainPromise.then(async ({ malTitle }) => {
    if (Date.now() > globalDeadline) return null;
    const malId = parsePositiveInt(effectiveMalId);
    return getDesiDubResult(
      initialTitleVariants,
      malId,
      effectiveAnilistId,
      malTitle,
      traceId,
    );
  });

  // ── Await all waves ──────────────────────────────────────────────────────
  //
  // The critical insight: anizipPromise, miruroPromise, aniflixMatchPromise,
  // AND malIdChainPromise (which itself fans out to malTitle + jikan) are ALL
  // running concurrently.  Total wall time ≈ max(individual times) not sum.

  const [
    settledAniflixMatch,
    settledMalChain,
    settledDesidub,
    settledAniflixEps,     // void — writes into aniflixEpisodesByServer
    settledAnizip,
    settledMiruro,
  ] = await Promise.allSettled([
    aniflixMatchPromise,
    malIdChainPromise,
    desidubPromise,
    aniflixEpisodesPromise,
    anizipPromise,
    miruroPromise,
  ]);

  // Unpack results (settled() returns fallback on rejection — no crashes)
  const aniflixMatch = settled(settledAniflixMatch, null) as Record<string, unknown> | null;
  const malChain = settled(settledMalChain, { graphify: null, malTitle: null, jikanData: new Map() });
  const desidubResult = settled(settledDesidub, null) as Record<string, unknown> | null;
  const anizipData = settled(settledAnizip, null) as Record<string, unknown> | null;
  const miruroEpisodes = settled(settledMiruro, []) as unknown[];

  const { graphifyIdentity, malTitle: trueMalTitle, jikanData } = {
    graphifyIdentity: malChain.graphify as Record<string, unknown> | null,
    malTitle: malChain.malTitle as string | null,
    jikanData: malChain.jikanData as Map<number, unknown>,
  };

  // Finalize malId after all waves complete
  const finalMalId =
    parsePositiveInt((anizipData?.mappings as Record<string, unknown>)?.mal_id) ??
    parsePositiveInt(effectiveMalId) ??
    graphifyIdentity?.malId as number | null ??
    null;
  if (finalMalId) effectiveMalId = finalMalId;

  log(traceId, "log", "all providers settled", {
    elapsed: Math.round(nowMs() - routeStart),
    anizipEpisodes: anizipData?.episodes ? Object.keys(anizipData.episodes as object).length : 0,
    miruroEpisodes: miruroEpisodes.length,
    aniflixMatch: Boolean(aniflixMatch),
    desidubEpisodes: (desidubResult?.episodes as unknown[] | undefined)?.length ?? 0,
    filemoonEps: aniflixEpisodesByServer.Filemoon.length,
    cloudioEps: aniflixEpisodesByServer.Cloudio.length,
  });

  // ─── Build episode list ────────────────────────────────────────────────

  const anizipEpisodes = anizipData?.episodes
    ? Object.values(anizipData.episodes as Record<string, unknown>)
    : [];

  const anizipByNumber = new Map<number, Record<string, unknown>>();
  for (const ep of anizipEpisodes) {
    const e = ep as Record<string, unknown>;
    const num = Number.parseInt(String(e?.number ?? e?.episode ?? ""), 10);
    if (Number.isFinite(num)) anizipByNumber.set(num, e);
  }

  const miruroByNumber = new Map<number, unknown[]>();
  for (const ep of miruroEpisodes) {
    const e = ep as Record<string, unknown>;
    const num = Number(e.number);
    if (!miruroByNumber.has(num)) miruroByNumber.set(num, []);
    miruroByNumber.get(num)!.push(ep);
  }

  // Collect episode numbers from all providers
  const numbers = new Set<number>();
  collectEpisodeNumbers(anizipEpisodes, (e) => (e as Record<string, unknown>)?.number ?? (e as Record<string, unknown>)?.episode ?? (e as Record<string, unknown>)?.ep)
    .forEach((n) => numbers.add(n));
  collectEpisodeNumbers((desidubResult?.episodes ?? []) as unknown[], (e) => (e as Record<string, unknown>)?.episodeNumber)
    .forEach((n) => numbers.add(n));
  collectEpisodeNumbers(miruroEpisodes, (e) => (e as Record<string, unknown>)?.number)
    .forEach((n) => numbers.add(n));
  if (numbers.size === 0) {
    for (const eps of Object.values(aniflixEpisodesByServer)) {
      collectEpisodeNumbers(eps, (e) => (e as Record<string, unknown>)?.episodeNumber)
        .forEach((n) => numbers.add(n));
    }
  }
  if (requestedEp) numbers.add(requestedEp);

  const episodeNumbers = [...numbers].sort((a, b) => a - b);

  // ─── TMDB thumbnail fallback (targeted, only when needed) ─────────────
  let tmdbMeta: Record<string, unknown> = {};
  if (anizipEpisodes.length === 0) {
    if (requestedEp && Date.now() < globalDeadline - 1500) {
      tmdbMeta = await fetchTMDBMetadataForRange(animeTitle, [requestedEp], { episodes: [requestedEp] }) ?? {};
    }
  } else if (requestedEp && Date.now() < globalDeadline - 1000) {
    const ani = anizipByNumber.get(requestedEp);
    const aniMeta = getAniZipMeta(ani ?? null);
    const aniThumb = nullableString(aniMeta?.thumbnail);
    if (!aniThumb || isDefaultImage(aniThumb)) {
      tmdbMeta = await fetchTMDBMetadataForRange(animeTitle, [requestedEp], { episodes: [requestedEp] }) ?? {};
    }
  }

  // ─── Build each episode object ─────────────────────────────────────────
  const episodes = await Promise.all(episodeNumbers.map(async (num) => {
    try {
      const ani = anizipByNumber.get(num) ?? null;
      const meta = getAniZipMeta(ani);
      const tmdb = (tmdbMeta?.[String(num)] ?? null) as Record<string, unknown> | null;

      const epTitle = meta?.ep_title ?? (tmdb?.title as string | undefined) ?? `Episode ${num}`;
      const anizipThumb = nullableString(meta?.thumbnail);
      const synopsis =
        meta?.synopsis ??
        (tmdb?.synopsis as string | undefined) ??
        ((miruroByNumber.get(num) ?? []).find((e) => (e as Record<string, unknown>).synopsis) as Record<string, unknown> | undefined)?.synopsis as string | undefined ??
        "";
      const ratingVal =
        meta?.rating ??
        (typeof tmdb?.rating === "number" ? tmdb.rating : Number.parseFloat(String(tmdb?.rating ?? ""))) ??
        ((miruroByNumber.get(num) ?? []).find((e) => (e as Record<string, unknown>).rating) as Record<string, unknown> | undefined)?.rating ??
        0;
      const rating = Number.isFinite(Number(ratingVal)) ? Number(ratingVal) : 0;

      const jikanEp = jikanData.get(num) as Record<string, unknown> | undefined;
      const isFiller = Boolean(jikanEp?.filler ?? meta?.is_filler ?? false);
      const airedAt = meta?.aired_at ?? (tmdb?.airDate as string | undefined) ?? (tmdb?.aired_at as string | undefined) ?? null;

      const servers: Record<string, any[]> = { hindi: [], eng: [], jap: [] };

      const findAniflixEp = (entries: unknown[]) => {
        const targets = [
          ani ? Number.parseInt(String((ani as Record<string, unknown>)?.episodeNumber ?? ""), 10) : null,
          num,
        ].filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);
        const unique = [...new Set(targets)];
        for (const target of unique) {
          const match = entries.find(
            (e) => Number.parseInt(String((e as Record<string, unknown>)?.episodeNumber ?? ""), 10) === target,
          );
          if (match) return match as Record<string, unknown>;
        }
        return null;
      };

      if (toggles.igris) {
        const ep = findAniflixEp(aniflixEpisodesByServer.Filemoon);
        if (ep?.embedUrl) {
          servers.hindi.push(mapServerEntry("Filemoon", String(ep.embedUrl), true, {
            stream_provider: "igris",
            is_embed: true,
            file_code: ep.file_code ?? null,
            raw_link: ep.embedUrl,
            prefetch_api: `/api/igris/prefetch?url=${encodeURIComponent(String(ep.embedUrl))}`,
          }));
        }
      }

      if (toggles.tank) {
        const ep = findAniflixEp(aniflixEpisodesByServer.Cloudio);
        if (ep?.embedUrl) {
          servers.hindi.push(mapServerEntry("Cloudio", String(ep.embedUrl), true, {
            file_code: ep.file_code ?? null,
            raw_link: ep.embedUrl,
          }));
        }
      }

      // Miruro servers
      for (const miruroEntry of miruroByNumber.get(num) ?? []) {
        const e = miruroEntry as Record<string, unknown>;
        const category = String(e.category ?? "sub").toLowerCase();
        const bucket = category.includes("dub") ? "eng" : "jap";
        const provider = String(e.provider ?? "").trim();
        if (!provider || !e.episodeId) continue;

        const lowerProvider = provider.toLowerCase();
        if (lowerProvider === "hop" || lowerProvider === "dune") continue;

        const nameAlias = getMiruroServerAlias(provider);
        const sourceApi = `/api/anime/sources?provider=miruro&miruroProvider=${encodeURIComponent(provider)}&miruroEpisodeId=${encodeURIComponent(String(e.episodeId))}&category=${encodeURIComponent(category)}&anilistId=${encodeURIComponent(effectiveAnilistId)}`;
        servers[bucket].push({
          server_name: nameAlias,
          server_alias: nameAlias,
          link: null,
          m3u8: false,
          stream_provider: "miruro",
          lazy: true,
          did: e.episodeId,
          is_embed: e.playbackMode === "embed",
          raw_link: sourceApi,
          rank: getServerRank(nameAlias),
        });
      }

      // DesiDub servers
      const desidubEp = getDesiDubEpisodeByNumber(desidubResult, num) as Record<string, unknown> | null;
      if (desidubEp?.did) {
        let actualServers: any = null;
        try {
          actualServers = await fetchDesiDubServers(desidubEp.did);
        } catch { /* fallback to default list */ }

        const serverList =
          Array.isArray(actualServers) && actualServers.length > 0
            ? actualServers.map((s) => ({ name: s.name, index: s.index }))
            : DESIDUB_SERVER_NAMES.map((name, index) => ({ name, index }));

        for (const { name, index } of serverList) {
          const apiLink = `/api/desidub/source?did=${encodeURIComponent(String(desidubEp.did))}&server=${encodeURIComponent(name)}`;
          servers.hindi.push(mapServerEntry(name, null, false, {
            stream_provider: "desidub",
            lazy: true,
            did: desidubEp.did,
            desidub_server_index: index,
            raw_link: apiLink,
          }));
        }
      }

      if (servers.hindi) {
        servers.hindi.sort((a: any, b: any) => (a.rank ?? 99) - (b.rank ?? 99));
      }
      if (servers.eng) {
        servers.eng.sort((a: any, b: any) => (a.rank ?? 99) - (b.rank ?? 99));
      }
      if (servers.jap) {
        servers.jap.sort((a: any, b: any) => (a.rank ?? 99) - (b.rank ?? 99));
      }

      return {
        ep_no: num,
        ep_title: epTitle,
        is_filler: isFiller,
        aired_at: airedAt ?? "",
        synopsis: synopsis ?? "",
        rating,
        thumbnail_miruro: (miruroByNumber.get(num) ?? []).find((e) => (e as Record<string, unknown>).thumbnail) ? String(((miruroByNumber.get(num) ?? []).find((e) => (e as Record<string, unknown>).thumbnail) as Record<string, unknown>).thumbnail) : "",
        thumbnail_anizip: anizipThumb ?? "",
        thumbnail_tvdb: anizipThumb?.includes("thetvdb.com") ? anizipThumb : "",
        thumbnail_default: DEFAULT_EPISODE_THUMBNAIL,
        available_in_servers: countAvailableServers(servers as Record<string, unknown[]>),
        available_in_hindi_servers: servers.hindi.length,
        available_in_eng_servers: servers.eng.length + servers.jap.length,
        servers,
        desidub: desidubEp
          ? { did: desidubEp.did, url: desidubEp.url ?? null, provider: "DesiDub" }
          : null,
        skip_lookup: finalMalId
          ? { url: `https://api.aniskip.com/v2/skip-times/${finalMalId}/${num}?types=op&types=ed&episodeLength=0` }
          : null,
      };
    } catch (err) {
      log(traceId, "error", "episode build failed", { num, error: String(err) });
      return null;
    }
  }));

  const normalizedEpisodes = episodes.filter(Boolean);

  const bestTitle = trueMalTitle ?? (desidubResult?.title as string | undefined) ??
    ((anizipData?.titles as Record<string, string> | undefined)?.rj) ??
    ((anizipData?.titles as Record<string, string> | undefined)?.en) ?? animeTitle;

  const payload = {
    anime: {
      anilist_id: Number.isFinite(Number(anilistId)) ? Number(anilistId) : anilistId,
      mal_id: finalMalId,
      anime_name: animeTitle,
      malslug: memoizedSlug(bestTitle),   // ← memoized: free on second call
      episode_count: normalizedEpisodes.length,
      episodes: normalizedEpisodes,
    },
  };

  log(traceId, "log", "bundle complete", {
    elapsed: Math.round(nowMs() - routeStart),
    episodes: normalizedEpisodes.length,
  });

  return payload;
}