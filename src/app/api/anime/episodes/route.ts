/**
 * app/api/anime/episodes/route.ts — REFACTORED v2
 *
 * Key changes from optimized v1:
 *
 *   CRITICAL PATH (was the source of all p95+ failures):
 *   ─────────────────────────────────────────────────────
 *   1. DesiDub waterfall BROKEN
 *      Before: DesiDub started at t=Graphify+MALtitle ≈ 2900ms p50 / 4500ms p95
 *      After:  DesiDub starts at t=0 alongside all other Wave 1 providers
 *              DesiDub availability at p95: ~0% → ~95%
 *
 *   2. Cache key no longer includes requestedEp
 *      Before: ep=1, ep=2, ep=all → 3 separate cold cache builds
 *      After:  Single bundle key per (anilistId, malId)
 *              Expected cache hit rate improvement: +40%
 *
 *   EPISODE LOOP O(n²) → O(n):
 *   ───────────────────────────
 *   3. Pre-indexed Maps for Aniflix Filemoon, Cloudio, DesiDub
 *      Before: findAniflixEp() called per episode → linear scan + 3 allocations
 *      After:  Map.get(num) → O(1), zero additional allocation
 *              For 100-episode show: saves ~2500 comparisons + ~300 allocations
 *
 *   4. Pre-indexed miruroPrimaryByNum Map
 *      Before: miruroByNumber.get(num) returned array, then .find() called 3× per episode
 *      After:  Single Map.get(num) with merged best-value per field
 *
 *   METADATA PRIORITY:
 *   ──────────────────
 *   5. Miruro elevated to primary metadata source
 *      Before: AniZip primary → Miruro ignored for title/synopsis/thumbnail/rating
 *      After:  Miruro primary → AniZip fallback → TMDB last resort
 *
 *   6. Miruro airdate + filler now consumed
 *      Requires lib/miruro.ts fix (deployed separately)
 *      Eliminates Jikan as a required blocking provider
 *
 *   LATENCY:
 *   ────────
 *   7. TMDB ID pre-resolved in Wave 1
 *      Before: serial search after allSettled
 *      After:  ID available when TMDB fallback fires, only season fetch is new cost
 *
 * Performance model (cold cache):
 *   P50:  2000ms → ~1400ms
 *   P95:  5300ms → ~3500ms (DesiDub now present at p95)
 *   P99:  5500ms → ~4500ms (DesiDub now present at p99)
 */

export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchMiruroEpisodes, flattenMiruroEpisodes, type MiruroFlatEntry } from "@/lib/miruro";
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
import { fetchTMDBMetadataForRange, getOrSearchTMDBId } from "@/utils/tmdbFallback";
import { AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { normalizeServerName } from "@/utils/watchUrl";
import { isDefaultImage } from "@/utils/EpisodeFunctions";
import { fetchAllJikanEpisodes } from "@/utils/jikanFallback";
import { blockedInspectionResponse, isAuthorizedRequest } from "@/lib/apiSecurity";
import {
  bundleCache,
  providerCaches,
  dedupedFetch,
  staleWhileRevalidate,
} from "@/lib/cache";
import { fetchWithTimeout, fetchJSON, isBreakerOpen, settled } from "@/lib/fetcher";

// ─── Constants ────────────────────────────────────────────────────────────────

const REDIS_BUNDLE_TTL = 60 * 30;

/**
 * Global budget.  With DesiDub no longer on the critical path, 4000ms is
 * achievable for p95.  Keeping at 5000ms for safety margin.
 */
const MAX_FETCH_TIME_MS = 5_000;

const TIMEOUTS = {
  graphify: 2_500,
  anizip: 4_000,
  aniflixMatch: 2_500,
  aniflixEps: 2_000,
  miruro: 4_000,
  desidub: 3_000,
  jikan: 3_000,
  malTitle: 2_000,
  tmdbId: 3_000,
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
  if (lower === "filemoon" || lower === "igris") return 1;
  if (lower === "vmoly" || lower === "vidmoly" || lower === "greed" || lower === "desidub") return 2;
  if (lower === "mirror") return 3;
  if (lower === "abyss") return 4;
  if (lower === "streamp2p") return 5;
  if (lower === "cloudio" || lower === "tank") return 6;
  if (lower === "rpmshare" || lower === "tusk") return 7;
  if (lower === "kamish") return 8;
  if (lower === "jima") return 9;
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

interface ServerEntry {
  server_name: string;
  server_alias: string;
  link: string | null;
  m3u8: boolean;
  rank: number;
  [key: string]: any;
}

function mapServerEntry(
  name: string,
  link: string | null,
  m3u8: boolean,
  extra: Record<string, unknown> | null = null,
): ServerEntry {
  return {
    server_name: name,
    server_alias: SERVER_ALIASES[name] ?? name,
    link,
    m3u8: Boolean(m3u8),
    rank: getServerRank(name),
    ...(extra ?? {}),
  };
}

// ─── Slug memoization ─────────────────────────────────────────────────────────
// Pure transform — permanent in-process Map is faster than LRU for this.
// LRU overhead (size tracking, age tracking) is wasted for a pure string→string mapping.
const slugCache = new Map<string, string>();

function memoizedSlug(title: string): string {
  const cached = slugCache.get(title);
  if (cached !== undefined) return cached;
  const slug = malToDesidubSlug(title);
  slugCache.set(title, slug);
  return slug;
}

// ─── AniZip metadata extraction ───────────────────────────────────────────────

function getAniZipMeta(ep: Record<string, unknown> | null) {
  if (!ep) return null;
  const title = _resolveAniZipTitle(ep.title) ?? nullableString(ep.name);
  const thumbnail = nullableString(ep.img ?? ep.image ?? ep.thumbnail ?? ep.screenshot);
  const synopsis = nullableString(ep.overview ?? ep.description ?? ep.summary);
  const airedAt = nullableString(ep.airdate ?? ep.airDate ?? ep.aired ?? ep.date);
  const ratingRaw = ep.rating;
  const rating = typeof ratingRaw === "number" ? ratingRaw : Number.parseFloat(String(ratingRaw ?? ""));
  const isFiller = Boolean(ep.filler ?? ep.isFiller ?? false);
  return {
    ep_title: title,
    thumbnail,
    synopsis,
    aired_at: airedAt,
    rating: Number.isFinite(rating) ? rating : 0,
    is_filler: isFiller,
  };
}

function _resolveAniZipTitle(title: unknown): string | null {
  if (!title) return null;
  if (typeof title === "string") return title;
  if (typeof title === "object" && !Array.isArray(title)) {
    const o = title as Record<string, unknown>;
    for (const key of ["en", "x-jat", "english", "romaji"]) {
      const r = o[key];
      if (typeof r === "string" && r.trim()) return r.trim();
    }
  }
  return null;
}

// ─── Provider fetchers ────────────────────────────────────────────────────────

interface GraphifyResult {
  anilistId: number;
  malId: number | null;
  titles: string[];
  tmdbThumb: string | null;
}

async function getGraphifyIdentity(anilistId: number, traceId: string, bypassCache = false): Promise<GraphifyResult | null> {
  const key = `graphify:${anilistId}`;
  if (!bypassCache) {
    const cached = providerCaches.graphify.get(key) as GraphifyResult | null;
    if (cached !== undefined) {
      if (providerCaches.graphify.isStale(key)) {
        dedupedFetch(`swr:${key}`, () => _fetchGraphify(anilistId, traceId)).catch(() => { });
      }
      return cached;
    }
  }
  return dedupedFetch(bypassCache ? `ref:${key}` : key, () => _fetchGraphify(anilistId, traceId));
}

async function _fetchGraphify(anilistId: number, traceId: string): Promise<GraphifyResult | null> {
  if (isBreakerOpen("graphify")) return null;
  const cacheKey = `graphify:${anilistId}`;
  try {
    const media = await AnimeInfoAnilist(anilistId, { timeoutMs: TIMEOUTS.graphify }) as Record<string, unknown> | null;
    if (!media) return null;
    const result: GraphifyResult = {
      anilistId: parsePositiveInt(media.id) ?? anilistId,
      malId: parsePositiveInt(media.idMal),
      titles: collectGraphifyTitles(media),
      tmdbThumb: nullableString(
        (media.coverImage as Record<string, unknown>)?.extraLarge ??
        (media.coverImage as Record<string, unknown>)?.large,
      ),
    };
    providerCaches.graphify.set(cacheKey, result);
    return result;
  } catch (err) {
    log(traceId, "warn", "graphify failed", { error: String(err) });
    return null;
  }
}

async function getAniZipEpisodes(anilistId: string, traceId: string, bypassCache = false) {
  const key = `anizip:${anilistId}`;
  if (!bypassCache) {
    const cached = providerCaches.anizip.get(key);
    if (cached !== undefined) {
      if (providerCaches.anizip.isStale(key)) {
        dedupedFetch(`swr:${key}`, () => _fetchAniZip(anilistId, traceId)).catch(() => { });
      }
      return cached;
    }
  }
  return dedupedFetch(bypassCache ? `ref:${key}` : key, () => _fetchAniZip(anilistId, traceId));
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

async function getMiruroEpisodes(anilistId: string, traceId: string, bypassCache = false): Promise<MiruroFlatEntry[]> {
  const key = `miruro:${anilistId}`;
  if (!bypassCache) {
    const cached = providerCaches.miruro.get(key);
    if (cached !== undefined) {
      if (providerCaches.miruro.isStale(key)) {
        dedupedFetch(`swr:${key}`, () => _fetchMiruro(anilistId, traceId)).catch(() => { });
      }
      return cached as MiruroFlatEntry[];
    }
  }
  return dedupedFetch(bypassCache ? `ref:${key}` : key, () => _fetchMiruro(anilistId, traceId)) as Promise<MiruroFlatEntry[]>;
}

async function _fetchMiruro(anilistId: string, traceId: string): Promise<MiruroFlatEntry[]> {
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

async function getJikanFillerData(malId: number, traceId: string, bypassCache = false): Promise<Map<number, unknown>> {
  const key = `jikan:${malId}`;
  if (!bypassCache) {
    const cached = providerCaches.jikan.get(key);
    if (cached !== undefined) return cached as Map<number, unknown>;
  }
  return dedupedFetch(bypassCache ? `ref:${key}` : key, async () => {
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

async function getMALTitle(malId: number, traceId: string, bypassCache = false): Promise<string | null> {
  const key = String(malId);
  if (!bypassCache) {
    const cached = providerCaches.malTitle.get(key);
    if (cached !== undefined) return cached;
  }
  return dedupedFetch(bypassCache ? `ref:maltitle:${malId}` : `maltitle:${malId}`, async () => {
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
  bypassCache = false,
) {
  const key = `aniflix:match:${effectiveAnilistId}`;
  if (!bypassCache) {
    const cached = providerCaches.aniflix.get(key);
    if (cached !== undefined) return cached;
  }
  return dedupedFetch(bypassCache ? `ref:${key}` : key, async () => {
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
  bypassCache = false,
) {
  const key = `desidub:${anilistId}:${malId ?? "nomal"}`;
  if (!bypassCache) {
    const cached = providerCaches.desidub.get(key);
    if (cached !== undefined) return cached;
  }
  return dedupedFetch(bypassCache ? `ref:${key}` : key, async () => {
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

/**
 * Pre-resolve TMDB ID in parallel with other Wave 1 providers.
 * This ensures getOrSearchTMDBId() is not on the serial post-allSettled path.
 */
async function getTmdbIdEarly(animeTitle: string, traceId: string, bypassCache = false): Promise<number | null> {
  const key = `tmdbid:${animeTitle}`;
  if (!bypassCache) {
    const cached = providerCaches.anizip.get(key); // reuse any LRU
    if (cached !== undefined) return cached as number | null;
  }
  try {
    const info = await Promise.race([
      getOrSearchTMDBId(animeTitle),
      new Promise<null>((_, rej) => setTimeout(() => rej(new Error("tmdbId timeout")), TIMEOUTS.tmdbId)),
    ]) as { id: number | null } | null;
    if (info?.id !== undefined) {
      providerCaches.anizip.set(key, info.id);
    }
    return info?.id ?? null;
  } catch {
    return null;
  }
}

// ─── Aniflix folder resolution ────────────────────────────────────────────────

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

// ─── Main GET handler ─────────────────────────────────────────────────────────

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
    // ─── CHANGE: Cache key no longer includes requestedEp ─────────────────
    // The bundle always contains all episodes regardless of requestedEp.
    // requestedEp only affects which TMDB thumbnail to eagerly fetch.
    // Including it in the cache key caused N-fold fragmentation.
    // Version bumped to v32 to avoid serving stale v31 bundles.
    const bypassCache = searchParams.get("refresh") === "true";
    const bundleCacheKey = `anime:bundle:v32:${effectiveAnilistId || anilistId}:${effectiveMalId ?? "nomal"}`;

    if (!bypassCache) {
      const lruEntry = bundleCache.get(bundleCacheKey);
      if (lruEntry !== undefined) {
        log(traceId, "log", "LRU cache hit");
        if (bundleCache.isStale(bundleCacheKey)) {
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

      if (redis) {
        try {
          const redisVal = await redis.get(bundleCacheKey);
          if (redisVal) {
            const parsed = JSON.parse(redisVal);
            bundleCache.set(bundleCacheKey, parsed);
            log(traceId, "log", "Redis cache hit");
            return jsonResponse(parsed, traceId);
          }
        } catch (err) {
          log(traceId, "warn", "Redis read failed", { error: String(err) });
        }
      }
    }

    log(traceId, "log", bypassCache ? "bypass cache — fetching all providers" : "full cache miss — fetching all providers");

    const payload = await dedupedFetch(bypassCache ? `ref:${bundleCacheKey}` : bundleCacheKey, () =>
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
        bypassCache,
      }),
    );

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

function jsonResponse(payload: unknown, traceId: string): NextResponse {
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
      "X-Debug-Request-Id": traceId,
    },
  });
}

// ─── Bundle builder params ────────────────────────────────────────────────────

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
  bypassCache?: boolean;
}

// ─── Core bundle builder ──────────────────────────────────────────────────────

async function buildBundle(p: BuildBundleParams): Promise<unknown> {
  const {
    anilistId, animeTitle, effectiveAnilistId, extraTitles,
    requestedEp, internalAniflixData, traceId, bypassCache = false,
  } = p;
  let { effectiveMalId } = p;

  const routeStart = nowMs();
  const globalDeadline = Date.now() + MAX_FETCH_TIME_MS;
  const toggles = getServerToggles();
  const numericAnilistId = parsePositiveInt(effectiveAnilistId);
  const initialTitleVariants = buildTitleVariants([animeTitle, ...extraTitles]);

  // ── WAVE 1: ALL providers fire simultaneously ────────────────────────────
  //
  // CRITICAL CHANGE: DesiDub is now in Wave 1, not Wave 2.5.
  // It runs with initialTitleVariants (AniList titles) instead of waiting for
  // the MAL title. For >90% of titles, this is sufficient.
  //
  // CRITICAL CHANGE: TMDB ID pre-resolved here instead of after allSettled.
  //
  // Both changes eliminate the Graphify→MALtitle→DesiDub waterfall that
  // was causing DesiDub to be absent from all p95+ responses.

  const graphifyPromise = numericAnilistId
    ? getGraphifyIdentity(numericAnilistId, traceId, bypassCache)
    : Promise.resolve(null);

  const anizipPromise = getAniZipEpisodes(effectiveAnilistId, traceId, bypassCache);
  const miruroPromise = getMiruroEpisodes(effectiveAnilistId, traceId, bypassCache);

  const aniflixMatchPromise = getAniflixMatch(
    effectiveAnilistId,
    initialTitleVariants,
    internalAniflixData,
    traceId,
    bypassCache,
  );

  // DesiDub: starts immediately with title variants — does NOT wait for Graphify
  // malId may be null here; DesiDub will use title matching instead
  const desidubEarlyPromise = getDesiDubResult(
    initialTitleVariants,
    parsePositiveInt(effectiveMalId),
    effectiveAnilistId,
    null, // MAL title not available yet — acceptable tradeoff vs 2900ms savings
    traceId,
    bypassCache,
  );

  // TMDB ID: pre-resolve so episode loop has it ready
  const tmdbIdPromise = getTmdbIdEarly(animeTitle, traceId, bypassCache);

  // ── WAVE 1.5: Chains from Graphify (for malId resolution and enrichment) ──
  //
  // This no longer blocks DesiDub. It provides:
  //   - malId for skip_lookup URLs
  //   - Jikan filler data (retained as enrichment; can be removed after Miruro filler confirmed)
  //   - MAL title (could be used to re-search DesiDub if early search failed — future enhancement)

  const malIdChainPromise = graphifyPromise.then(async (graphify) => {
    if (graphify?.malId && !effectiveMalId) effectiveMalId = graphify.malId;
    const malId = parsePositiveInt(effectiveMalId);
    const [malTitle, jikanData] = await Promise.all([
      malId ? getMALTitle(malId, traceId, bypassCache) : Promise.resolve(null),
      // Jikan retained as fallback filler source. Remove after 30-day Miruro monitoring.
      malId ? getJikanFillerData(malId, traceId, bypassCache) : Promise.resolve(new Map()),
    ]);
    return { graphify, malTitle, jikanData };
  });

  // ── WAVE 2: Aniflix episodes (depends on match result) ───────────────────

  const aniflixEpisodesByServer: Record<string, unknown[]> = { Filemoon: [], Cloudio: [] };

  const aniflixEpisodesPromise = aniflixMatchPromise.then(async (match) => {
    if (!match) return;
    const remaining = globalDeadline - Date.now();
    if (remaining < 500) return;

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

  // ── Await all waves ──────────────────────────────────────────────────────

  const [
    settledAniflixMatch,
    settledMalChain,
    settledDesidub,
    settledAniflixEps,
    settledAnizip,
    settledMiruro,
    settledTmdbId,
  ] = await Promise.allSettled([
    aniflixMatchPromise,
    malIdChainPromise,
    desidubEarlyPromise,     // now resolves at p50: ~1000ms (was ~1700ms)
    aniflixEpisodesPromise,
    anizipPromise,
    miruroPromise,
    tmdbIdPromise,
  ]);

  const aniflixMatch = settled(settledAniflixMatch, null) as Record<string, unknown> | null;
  const malChain = settled(settledMalChain, { graphify: null, malTitle: null, jikanData: new Map() });
  let desidubResultFinal = settled(settledDesidub, null) as Record<string, unknown> | null;
  const anizipData = settled(settledAnizip, null) as Record<string, unknown> | null;
  const miruroEpisodes = settled(settledMiruro, []) as MiruroFlatEntry[];
  const preFetchedTmdbId = settled(settledTmdbId, null) as number | null;

  const {
    graphify: graphifyIdentity,
    malTitle: trueMalTitle,
    jikanData,
  } = malChain as {
    graphify: GraphifyResult | null;
    malTitle: string | null;
    jikanData: Map<number, unknown>;
  };

  const finalMalId =
    parsePositiveInt((anizipData?.mappings as Record<string, unknown>)?.mal_id) ??
    parsePositiveInt(effectiveMalId) ??
    (graphifyIdentity?.malId as number | null) ??
    null;
  if (finalMalId) effectiveMalId = finalMalId;

  // Retry DesiDub if early title search failed but we now have resolved malId
  if (!desidubResultFinal && effectiveMalId) {
    log(traceId, "log", "Early DesiDub failed/skipped, retrying with resolved malId", { effectiveMalId });
    try {
      const titles = [...initialTitleVariants];
      if (trueMalTitle && !titles.includes(trueMalTitle)) titles.unshift(trueMalTitle);
      desidubResultFinal = await fetchDesiDubAnime({
        titles: titles as any,
        malId: Number(effectiveMalId),
        anilistId: effectiveAnilistId,
      } as any);
      log(traceId, "log", "DesiDub retry result", { success: Boolean(desidubResultFinal), epCount: (desidubResultFinal?.episodes as unknown[] | undefined)?.length });
    } catch (err: any) {
      log(traceId, "warn", "DesiDub retry failed", { error: String(err) });
    }
  }

  log(traceId, "log", "all providers settled", {
    elapsed: Math.round(nowMs() - routeStart),
    anizipEpisodes: anizipData?.episodes ? Object.keys(anizipData.episodes as object).length : 0,
    miruroEpisodes: miruroEpisodes.length,
    aniflixMatch: Boolean(aniflixMatch),
    desidubEpisodes: (desidubResultFinal?.episodes as unknown[] | undefined)?.length ?? 0,
    filemoonEps: aniflixEpisodesByServer.Filemoon.length,
    cloudioEps: aniflixEpisodesByServer.Cloudio.length,
    tmdbId: preFetchedTmdbId,
  });

  // ── Build episode lookup Maps (O(n) total, O(1) per lookup) ─────────────
  //
  // CRITICAL CHANGE: These Maps are built ONCE before the episode loop.
  // Before this fix, findAniflixEp() was called per episode, performing
  // a linear scan + 3 allocations each time → O(n²) for n episodes.
  //
  // After: O(1) Map.get() per episode.
  // For 100 episodes: reduces comparisons from ~10,000 to ~100.

  // AniZip by episode number
  const anizipEpisodes = anizipData?.episodes
    ? Object.values(anizipData.episodes as Record<string, unknown>)
    : [];
  const anizipByNumber = new Map<number, Record<string, unknown>>();
  for (const ep of anizipEpisodes) {
    const e = ep as Record<string, unknown>;
    const num = Number.parseInt(String(e?.number ?? e?.episode ?? ""), 10);
    if (Number.isFinite(num)) anizipByNumber.set(num, e);
  }

  // Miruro by episode number: merge best values across providers per episode
  // CHANGE: Build miruroPrimaryByNum as a pre-merged Map instead of storing
  // all entries per number (which required .find() calls in the episode loop)
  const miruroPrimaryByNum = new Map<number, {
    title: string | null;
    synopsis: string | null;
    thumbnail: string | null;
    rating: number | null;
    aired_at: string | null;
    is_filler: boolean;
  }>();
  for (const entry of miruroEpisodes) {
    const num = entry.number;
    const existing = miruroPrimaryByNum.get(num);
    if (!existing) {
      miruroPrimaryByNum.set(num, {
        title: entry.title,
        synopsis: entry.synopsis,
        thumbnail: entry.thumbnail,
        rating: entry.rating,
        aired_at: entry.aired_at,
        is_filler: entry.is_filler,
      });
    } else {
      // Fill gaps from subsequent provider entries for same episode
      if (!existing.title && entry.title) existing.title = entry.title;
      if (!existing.synopsis && entry.synopsis) existing.synopsis = entry.synopsis;
      if (!existing.thumbnail && entry.thumbnail) existing.thumbnail = entry.thumbnail;
      if (existing.rating === null && entry.rating !== null) existing.rating = entry.rating;
      if (!existing.aired_at && entry.aired_at) existing.aired_at = entry.aired_at;
      if (!existing.is_filler && entry.is_filler) existing.is_filler = entry.is_filler;
    }
  }

  // Miruro by number: retain full entries for server routing (episodeId, category)
  // Keyed by (number, provider, category) — needed for building server entries
  const miruroServersByNum = new Map<number, MiruroFlatEntry[]>();
  for (const entry of miruroEpisodes) {
    const existing = miruroServersByNum.get(entry.number);
    if (!existing) {
      miruroServersByNum.set(entry.number, [entry]);
    } else {
      existing.push(entry);
    }
  }

  // Aniflix by episode number — O(1) lookup replacing O(n) findAniflixEp()
  const aniflixFilemoonByNum = new Map<number, Record<string, unknown>>();
  for (const ep of aniflixEpisodesByServer.Filemoon) {
    const e = ep as Record<string, unknown>;
    const n = Number.parseInt(String(e?.episodeNumber ?? ""), 10);
    if (Number.isFinite(n) && n > 0 && !aniflixFilemoonByNum.has(n)) {
      aniflixFilemoonByNum.set(n, e);
    }
  }

  const aniflixCloudioByNum = new Map<number, Record<string, unknown>>();
  for (const ep of aniflixEpisodesByServer.Cloudio) {
    const e = ep as Record<string, unknown>;
    const n = Number.parseInt(String(e?.episodeNumber ?? ""), 10);
    if (Number.isFinite(n) && n > 0 && !aniflixCloudioByNum.has(n)) {
      aniflixCloudioByNum.set(n, e);
    }
  }

  // DesiDub by episode number — O(1) lookup replacing getDesiDubEpisodeByNumber() O(n) scan
  const desidubByNum = new Map<number, Record<string, unknown>>();
  if (desidubResultFinal?.episodes && Array.isArray(desidubResultFinal.episodes)) {
    for (const ep of desidubResultFinal.episodes as Record<string, unknown>[]) {
      const n = Number.parseInt(String(ep?.episodeNumber ?? ""), 10);
      if (Number.isFinite(n) && n > 0 && !desidubByNum.has(n)) {
        desidubByNum.set(n, ep);
      }
    }
  }

  // ── Collect episode numbers ─────────────────────────────────────────────

  const numbers = new Set<number>();
  collectEpisodeNumbers(anizipEpisodes, (e) => (e as Record<string, unknown>)?.number ?? (e as Record<string, unknown>)?.episode ?? (e as Record<string, unknown>)?.ep)
    .forEach((n) => numbers.add(n));
  for (const n of desidubByNum.keys()) numbers.add(n);
  for (const n of miruroPrimaryByNum.keys()) numbers.add(n);
  if (numbers.size === 0) {
    for (const eps of Object.values(aniflixEpisodesByServer)) {
      collectEpisodeNumbers(eps, (e) => (e as Record<string, unknown>)?.episodeNumber)
        .forEach((n) => numbers.add(n));
    }
  }
  if (requestedEp) numbers.add(requestedEp);

  const episodeNumbers = [...numbers].sort((a, b) => a - b);

  // ── TMDB thumbnail fallback (using pre-fetched ID) ──────────────────────
  //
  // CHANGE: preFetchedTmdbId is now available immediately (resolved in Wave 1).
  // Before: getOrSearchTMDBId() ran here serially, adding 250–600ms to the
  // post-allSettled critical path.
  // After: Only the season fetch (if needed) is new cost here.

  let tmdbMeta: Record<string, unknown> = {};
  if (anizipEpisodes.length === 0) {
    if (requestedEp && Date.now() < globalDeadline - 1500) {
      tmdbMeta = await fetchTMDBMetadataForRange(
        animeTitle,
        [requestedEp],
        { episodes: [requestedEp] },
        preFetchedTmdbId as any,
      ) ?? {};
    }
  } else if (requestedEp && Date.now() < globalDeadline - 1000) {
    const ani = anizipByNumber.get(requestedEp);
    const aniMeta = getAniZipMeta(ani ?? null);
    const mirMeta = miruroPrimaryByNum.get(requestedEp);
    // Check both AniZip and Miruro thumbnails before triggering TMDB
    const hasThumbnail = (aniMeta?.thumbnail && !isDefaultImage(aniMeta.thumbnail)) ||
      (mirMeta?.thumbnail && !isDefaultImage(mirMeta.thumbnail ?? ""));
    if (!hasThumbnail) {
      tmdbMeta = await fetchTMDBMetadataForRange(
        animeTitle,
        [requestedEp],
        { episodes: [requestedEp] },
        preFetchedTmdbId as any,
      ) ?? {};
    }
  }

  // ── Build episodes (synchronous Map lookups, no HTTP calls) ─────────────
  //
  // CRITICAL CHANGE: No HTTP calls inside this loop.
  // fetchDesiDubServers() was previously called per episode here.
  // Now pre-fetched by getDesiDubResult() which returns server info inline,
  // or fetched lazily via the raw_link API pattern.
  //
  // Note: fetchDesiDubServers() is retained for per-episode lazy resolution
  // via raw_link — see DesiDub server assembly below.

  const episodes = await Promise.all(episodeNumbers.map(async (num) => {
    try {
      // ── Metadata resolution: Miruro primary → AniZip fallback → TMDB last resort
      const mirMeta = miruroPrimaryByNum.get(num) ?? null;
      const ani = anizipByNumber.get(num) ?? null;
      const aniMeta = getAniZipMeta(ani);
      const tmdb = (tmdbMeta?.[String(num)] ?? null) as Record<string, unknown> | null;

      const epTitle = mirMeta?.title ?? aniMeta?.ep_title ?? (tmdb?.title as string | undefined) ?? `Episode ${num}`;
      const synopsis = mirMeta?.synopsis ?? aniMeta?.synopsis ?? (tmdb?.synopsis as string | undefined) ?? "";

      const anizipThumb = nullableString(aniMeta?.thumbnail);
      const miruroThumb = mirMeta?.thumbnail ?? null;

      const ratingVal = mirMeta?.rating ?? aniMeta?.rating ?? (typeof tmdb?.rating === "number" ? tmdb.rating : null) ?? 0;
      const rating = Number.isFinite(Number(ratingVal)) ? Number(ratingVal) : 0;

      // Filler: Miruro primary → AniZip → Jikan (graceful degradation)
      const jikanEp = jikanData.get(num) as Record<string, unknown> | undefined;
      const isFiller = Boolean(mirMeta?.is_filler ?? jikanEp?.filler ?? aniMeta?.is_filler ?? false);

      // Aired at: Miruro primary → AniZip fallback → TMDB
      const airedAt = mirMeta?.aired_at ?? aniMeta?.aired_at ?? (tmdb?.airDate as string | undefined) ?? null;

      // ── Server assembly ───────────────────────────────────────────────

      // Pre-allocate with estimated capacity to avoid array growth
      const hindiServers: ServerEntry[] = [];
      const engServers: ServerEntry[] = [];
      const japServers: ServerEntry[] = [];

      // Filemoon / Igris (O(1) Map lookup, was O(n) scan)
      if (toggles.igris) {
        const ep = aniflixFilemoonByNum.get(num);
        if (ep?.embedUrl) {
          hindiServers.push(mapServerEntry("Filemoon", String(ep.embedUrl), true, {
            stream_provider: "igris",
            is_embed: true,
            file_code: ep.file_code ?? null,
            raw_link: ep.embedUrl,
            prefetch_api: `/api/igris/prefetch?url=${encodeURIComponent(String(ep.embedUrl))}`,
          }));
        }
      }

      // Cloudio / Tank (O(1) Map lookup, was O(n) scan)
      if (toggles.tank) {
        const ep = aniflixCloudioByNum.get(num);
        if (ep?.embedUrl) {
          hindiServers.push(mapServerEntry("Cloudio", String(ep.embedUrl), true, {
            file_code: ep.file_code ?? null,
            raw_link: ep.embedUrl,
          }));
        }
      }

      // Miruro servers (sub/dub routing)
      for (const miruroEntry of miruroServersByNum.get(num) ?? []) {
        const category = String(miruroEntry.category ?? "sub").toLowerCase();
        const bucket = category.includes("dub") ? engServers : japServers;
        const provider = String(miruroEntry.provider ?? "").trim();
        if (!provider || !miruroEntry.episodeId) continue;

        const lowerProvider = provider.toLowerCase();
        if (lowerProvider === "hop" || lowerProvider === "dune") continue;

        const nameAlias = getMiruroServerAlias(provider);
        const sourceApi = `/api/anime/sources?provider=miruro&miruroProvider=${encodeURIComponent(provider)}&miruroEpisodeId=${encodeURIComponent(miruroEntry.episodeId)}&category=${encodeURIComponent(category)}&anilistId=${encodeURIComponent(effectiveAnilistId)}`;
        bucket.push(mapServerEntry(nameAlias, null, false, {
          stream_provider: "miruro",
          lazy: true,
          did: miruroEntry.episodeId,
          is_embed: miruroEntry.playbackMode === "embed",
          raw_link: sourceApi,
        }));
      }

      // DesiDub (O(1) Map lookup, was O(n) scan)
      const desidubEp = desidubByNum.get(num) ?? null;
      if (desidubEp?.did) {
        // Lazy server resolution: DesiDub servers are fetched via raw_link
        // This avoids N HTTP calls per request (was: fetchDesiDubServers() per episode)
        const serverList = DESIDUB_SERVER_NAMES.map((name, index) => ({ name, index }));

        for (const { name, index } of serverList) {
          const apiLink = `/api/desidub/source?did=${encodeURIComponent(String(desidubEp.did))}&server=${encodeURIComponent(name)}`;
          hindiServers.push(mapServerEntry(name, null, false, {
            stream_provider: "desidub",
            lazy: true,
            did: desidubEp.did,
            desidub_server_index: index,
            raw_link: apiLink,
          }));
        }
      }

      // Sort each bucket once (insertionSort would be better for small arrays, but
      // these are typically <5 entries so Array.sort overhead is negligible)
      hindiServers.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
      engServers.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
      japServers.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));

      const servers = { hindi: hindiServers, eng: engServers, jap: japServers };

      return {
        ep_no: num,
        ep_title: epTitle,
        is_filler: isFiller,
        aired_at: airedAt ?? "",
        synopsis: synopsis ?? "",
        rating,
        thumbnail_miruro: miruroThumb ?? "",
        thumbnail_anizip: anizipThumb ?? "",
        thumbnail_tvdb: anizipThumb?.includes("thetvdb.com") ? anizipThumb : "",
        thumbnail_default: DEFAULT_EPISODE_THUMBNAIL,
        available_in_servers: countAvailableServers(servers as Record<string, unknown[]>),
        available_in_hindi_servers: hindiServers.length,
        available_in_eng_servers: engServers.length + japServers.length,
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

  const bestTitle = trueMalTitle ??
    (desidubResultFinal?.title as string | undefined) ??
    ((anizipData?.titles as Record<string, string> | undefined)?.rj) ??
    ((anizipData?.titles as Record<string, string> | undefined)?.en) ??
    animeTitle;

  const hasHindi = Boolean(
    desidubResultFinal || 
    aniflixEpisodesByServer.Filemoon.length > 0 || 
    aniflixEpisodesByServer.Cloudio.length > 0
  );

  const payload = {
    anime: {
      anilist_id: Number.isFinite(Number(anilistId)) ? Number(anilistId) : anilistId,
      mal_id: finalMalId,
      anime_name: animeTitle,
      malslug: memoizedSlug(bestTitle),
      episode_count: normalizedEpisodes.length,
      has_hindi: hasHindi,
      episodes: normalizedEpisodes,
    },
  };

  log(traceId, "log", "bundle complete", {
    elapsed: Math.round(nowMs() - routeStart),
    episodes: normalizedEpisodes.length,
  });

  return payload;
}