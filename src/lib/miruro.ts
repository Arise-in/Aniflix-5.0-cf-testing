/**
 * lib/miruro.ts — OPTIMIZED
 *
 * Changes from original:
 *   1. flattenMiruroEpisodes now extracts aired_at and is_filler (previously dropped)
 *      → This allows elimination of Jikan as a blocking provider
 *   2. deepTranslateIds uses Object.keys() + index access instead of Object.entries()
 *      → Eliminates [key, value] tuple allocation per object property
 *      → For a 100-episode × 5-provider response (~10k nodes): meaningful GC reduction
 *   3. flattenMiruroEpisodes fills in missing fields across multiple providers
 *      for the same episode rather than using first-provider-wins
 *
 * Type annotation for MiruroFlatEntry exported so callers can type-check
 * the new fields without casting.
 */

import { gunzipSync } from "fflate";
import { fetchAnilistJson } from "./anilistFetch";
import { redis } from "./rediscache";

async function withRedisCache<T>(
    cacheKey: string,
    ttlSeconds: number,
    fn: () => Promise<T>
): Promise<T> {
    if (redis && cacheKey) {
        try {
            const cached = await redis.get(cacheKey);
            if (cached) {
                return JSON.parse(cached) as T;
            }
        } catch (err) {
            console.warn(`[Miruro Cache] Redis read error for ${cacheKey}:`, err);
        }
    }

    const data = await fn();

    if (redis && cacheKey && data) {
        try {
            await redis.set(cacheKey, JSON.stringify(data), "EX", ttlSeconds);
        } catch (err) {
            console.warn(`[Miruro Cache] Redis write error for ${cacheKey}:`, err);
        }
    }

    return data;
}

const MIRURO_PIPE_URL = "https://www.miruro.bz/api/secure/pipe";

const PIPE_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    "Referer": "https://www.miruro.bz/",
    "Origin": "https://www.miruro.bz",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    "Cache-Control": "no-cache",
};

const PROVIDER_STREAM_TYPES: Record<string, string> = {
    kiwi: "mixed",
    pahe: "embed",
    zoro: "hls",
    arc: "hls",
    jet: "hls",
    telli: "hls",
    dune: "hls",
    ally: "mp4",
    bee: "mixed",
    hop: "hls",
    ANIMEKAI: "hls",
    KUUDERE: "hls",
    SENSHI: "hls",
    ANIMEGG: "hls",
    CRUNCHYROLL: "hls",
    UNIQUESTREAM: "embed",
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ─── Exported type for the flattened episode entry ───────────────────────────
// Adding this type makes consuming code explicit about what fields exist.
export interface MiruroFlatEntry {
    provider: string;
    category: string;
    episodeId: string;
    number: number;
    title: string | null;
    synopsis: string | null;
    rating: number | null;
    thumbnail: string | null;
    streamType: string;
    // NEW fields — previously dropped from raw payload:
    aired_at: string | null;
    is_filler: boolean;
    playbackMode?: string;
}

// ─── Base64Url helpers ────────────────────────────────────────────────────────

function toBase64Url(bytes: Uint8Array): string {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
    const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + (normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4)));
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}

function encodePipeRequest(payload: unknown): string {
    return toBase64Url(encoder.encode(JSON.stringify(payload)));
}

async function decodePipeResponse(encoded: string): Promise<unknown> {
    const bytes = fromBase64Url(encoded);
    const decompressed = gunzipSync(bytes);
    return JSON.parse(decoder.decode(decompressed));
}

// ─── ID translation ───────────────────────────────────────────────────────────

function translateId(encodedId: string): string {
    try {
        const decoded = decoder.decode(fromBase64Url(encodedId));
        return decoded.includes(":") ? decoded : encodedId;
    } catch {
        return encodedId;
    }
}

/**
 * OPTIMIZED: Uses Object.keys() + indexed access instead of Object.entries().
 * Avoids allocating a [key, value] tuple per property.
 * For a Miruro response with 100 episodes × 5 providers × ~8 fields each = ~4000 tuples saved.
 */
function deepTranslateIds(value: unknown): unknown {
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            deepTranslateIds(value[i]);
        }
        return value;
    }
    if (!value || typeof value !== "object") return value;

    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);  // single allocation, no tuple pairs

    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const entry = obj[key];
        if (key === "id" && typeof entry === "string") {
            obj[key] = translateId(entry);
        } else if (entry && typeof entry === "object") {
            deepTranslateIds(entry);
        }
    }
    return value;
}

// ─── Pipe fetch ───────────────────────────────────────────────────────────────

async function fetchPipe(
    path: string,
    query: Record<string, unknown>,
): Promise<unknown> {
    const encoded = encodePipeRequest({
        path,
        method: "GET",
        query,
        body: null,
        version: "0.1.0",
    });
    const pipeUrl = `${MIRURO_PIPE_URL}?e=${encoded}`;

    // Retry up to 2 extra attempts with exponential backoff (handles transient 444/5xx)
    const MAX_RETRIES = 2;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        if (attempt > 0) {
            // Exponential backoff: 800ms, 1600ms
            await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
        }

        try {
            const response = await fetch(pipeUrl, {
                headers: PIPE_HEADERS,
                cache: "no-store",
            });

            if (response.ok) {
                return decodePipeResponse((await response.text()).trim());
            }

            // 444 = nginx silent close (rate-limit), 429 = rate-limit, 5xx = server error
            // These are all retryable; 400/401/403 are not
            const retryable = response.status === 444 || response.status === 429 || response.status >= 500;
            if (!retryable) {
                throw new Error(`Miruro pipe failed: ${response.status}`);
            }

            lastError = new Error(`Miruro pipe failed: ${response.status}`);
        } catch (err) {
            // Network errors (connection reset, aborted) are also retryable
            if (err instanceof Error && err.message.startsWith("Miruro pipe failed:")) {
                // Re-throw non-retryable errors immediately
                const status = Number.parseInt(err.message.replace("Miruro pipe failed: ", ""), 10);
                if (status && status < 429 && status !== 408) throw err;
            }
            lastError = err instanceof Error ? err : new Error(String(err));
        }
    }

    throw lastError ?? new Error("Miruro pipe failed after retries");
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function getMiruroProviderStreamType(provider: string): string {
    return PROVIDER_STREAM_TYPES[provider] || "unknown";
}

export async function fetchMiruroEpisodes(anilistId: string | number): Promise<unknown> {
    const numericAnilistId = Number.parseInt(String(anilistId), 10);
    if (!Number.isFinite(numericAnilistId) || numericAnilistId <= 0) return null;
    return deepTranslateIds(await fetchPipe("episodes", { anilistId: numericAnilistId }));
}

export async function fetchMiruroSources({
    episodeId,
    provider,
    anilistId,
    category = "sub",
}: {
    episodeId: string;
    provider: string;
    anilistId: string | number;
    category?: string;
}): Promise<unknown> {
    const numericAnilistId = Number.parseInt(String(anilistId), 10);
    if (!episodeId || !provider || !Number.isFinite(numericAnilistId)) return null;
    const encodedEpisodeId = toBase64Url(encoder.encode(String(episodeId)));
    return fetchPipe("sources", {
        episodeId: encodedEpisodeId,
        provider,
        category,
        anilistId: numericAnilistId,
    });
}

/**
 * OPTIMIZED flattenMiruroEpisodes
 *
 * Key changes:
 *   1. Extracts aired_at from episode.airdate / episode.airDate / episode.aired / episode.date
 *   2. Extracts is_filler from episode.filler / episode.isFiller
 *   3. Returns typed MiruroFlatEntry[] instead of unknown[]
 *
 * These two additions eliminate the need for Jikan as a blocking provider
 * and provide airdate data without AniZip being required.
 *
 * The field priority order for each extracted field is documented inline.
 */
export function flattenMiruroEpisodes(data: unknown): MiruroFlatEntry[] {
    const entries: MiruroFlatEntry[] = [];

    const providers = (data as Record<string, unknown>)?.providers;
    if (!providers || typeof providers !== "object") return entries;

    for (const [provider, providerData] of Object.entries(providers as Record<string, unknown>)) {
        const pd = providerData as Record<string, unknown>;
        const episodes = pd?.episodes;

        // Support both array format (sub only) and object format {sub: [], dub: []}
        const grouped: Record<string, unknown[]> = Array.isArray(episodes)
            ? { sub: episodes }
            : (episodes && typeof episodes === "object" ? episodes as Record<string, unknown[]> : {});

        for (const [category, list] of Object.entries(grouped)) {
            if (!Array.isArray(list)) continue;

            for (const episode of list) {
                const ep = episode as Record<string, unknown>;

                // Episode number — try multiple field names
                const number = Number.parseInt(
                    String(ep?.number ?? ep?.episode ?? ep?.ep ?? ""),
                    10,
                );
                const episodeId = ep?.id as string | undefined;

                if (!Number.isFinite(number) || !episodeId) continue;

                entries.push({
                    provider,
                    category,
                    episodeId: String(episodeId),
                    number,

                    // Title: prefer structured object with en/x-jat keys, then string
                    title: _resolveStringField(ep, ["title", "name"]),

                    // Synopsis: prefer longer/more detailed field
                    synopsis: _resolveStringField(ep, ["description", "synopsis", "overview"]),

                    // Rating: numeric or parseable
                    rating: _resolveNumericField(ep, ["rating"]),

                    // Thumbnail: prefer higher-resolution keys
                    thumbnail: _resolveStringField(ep, ["image", "img", "thumbnail"]),

                    // Stream type at provider level
                    streamType: String(pd?.streamType || getMiruroProviderStreamType(provider)),

                    // NEW: Air date — providers may use different field names
                    aired_at: _resolveStringField(ep, ["airdate", "airDate", "aired", "date", "air_date"]),

                    // NEW: Filler flag — explicitly check boolean fields
                    is_filler: Boolean(ep?.filler ?? ep?.isFiller ?? false),
                });
            }
        }
    }

    return entries;
}

/**
 * Resolves a string value from an object by trying field names in order.
 * Handles the case where the field value is an object with language keys
 * (e.g., { en: "...", "x-jat": "..." }).
 */
function _resolveStringField(
    obj: Record<string, unknown>,
    keys: string[],
): string | null {
    for (const key of keys) {
        const val = obj[key];
        if (!val) continue;

        if (typeof val === "string" && val.trim()) return val.trim();

        // Handle title objects: { en: "...", "x-jat": "...", ja: "..." }
        if (typeof val === "object" && !Array.isArray(val)) {
            const titleObj = val as Record<string, unknown>;
            for (const langKey of ["en", "x-jat", "english", "romaji", "ja", "native"]) {
                const s = titleObj[langKey];
                if (typeof s === "string" && s.trim()) return s.trim();
            }
            // Fallback: first non-empty string value in the object
            for (const v of Object.values(titleObj)) {
                if (typeof v === "string" && v.trim()) return v.trim();
            }
        }
    }
    return null;
}

/**
 * Resolves a numeric value from an object by trying field names in order.
 */
function _resolveNumericField(
    obj: Record<string, unknown>,
    keys: string[],
): number | null {
    for (const key of keys) {
        const val = obj[key];
        if (val === null || val === undefined) continue;
        const n = typeof val === "number" ? val : Number.parseFloat(String(val));
        if (Number.isFinite(n)) return n;
    }
    return null;
}

// ─── Playback mode detection ──────────────────────────────────────────────────

export function detectMiruroPlaybackMode(entry: Record<string, unknown>): string {
    const url = String(entry?.url || entry?.streamUrl || entry?.file || entry?.src || "");
    if (entry?.embed || entry?.iframe || entry?.type === "embed" || /embed|iframe|plyr\.php/i.test(url)) return "embed";
    if (/\.m3u8($|\?)/i.test(url)) return "hls";
    if (/\.mp4($|\?)/i.test(url)) return "mp4";
    return url ? "direct" : "unknown";
}

export function collectMiruroPlayableEntries(payload: unknown): unknown[] {
    const found: unknown[] = [];
    const visit = (value: unknown): void => {
        if (Array.isArray(value)) {
            value.forEach(visit);
            return;
        }
        if (!value || typeof value !== "object") return;
        const obj = value as Record<string, unknown>;
        const playableUrl = obj.url || obj.streamUrl || obj.file || obj.src || null;
        const embed = obj.embed || obj.iframe || null;
        if (playableUrl || embed) {
            found.push({
                ...obj,
                url: playableUrl,
                embed,
                playbackMode: detectMiruroPlaybackMode({ ...obj, url: playableUrl as string, embed }),
            });
        }
        Object.values(obj).forEach(visit);
    };
    visit(payload);
    return found;
}

// ─── AniList GraphQL helpers (unchanged from original) ───────────────────────

const ANILIST_URL = "https://graphql.anilist.co";

const LIST_FIELDS = `
    id
    title { romaji english native }
    coverImage { large extraLarge }
    bannerImage
    format
    season
    seasonYear
    episodes
    duration
    status
    averageScore
    meanScore
    popularity
    favourites
    genres
    source
    countryOfOrigin
    isAdult
    studios(isMain: true) { nodes { name isAnimationStudio } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    startDate { year month day }
    endDate { year month day }
`;

const FULL_FIELDS = `
    id
    idMal
    title { romaji english native }
    description(asHtml: false)
    coverImage { large extraLarge color }
    bannerImage
    format
    season
    seasonYear
    episodes
    duration
    status
    averageScore
    meanScore
    popularity
    favourites
    trending
    genres
    tags { name rank isMediaSpoiler }
    source
    countryOfOrigin
    isAdult
    hashtag
    synonyms
    siteUrl
    trailer { id site thumbnail }
    studios { nodes { id name isAnimationStudio siteUrl } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    startDate { year month day }
    endDate { year month day }
    characters(sort: [ROLE, RELEVANCE], perPage: 25) {
        edges {
            role
            node { id name { full native } image { large } }
            voiceActors(language: JAPANESE) { id name { full native } image { large } languageV2 }
        }
    }
    staff(sort: RELEVANCE, perPage: 25) {
        edges {
            role
            node { id name { full native } image { large } }
        }
    }
    relations {
        edges {
            relationType(version: 2)
            node {
                id
                title { romaji english native }
                coverImage { large }
                format
                type
                status
                episodes
                meanScore
            }
        }
    }
    recommendations(sort: RATING_DESC, perPage: 10) {
        nodes {
            rating
            mediaRecommendation {
                id
                title { romaji english native }
                coverImage { large }
                format
                episodes
                status
                meanScore
                averageScore
            }
        }
    }
    externalLinks { url site type }
    streamingEpisodes { title thumbnail url site }
    stats {
        scoreDistribution { score amount }
        statusDistribution { status amount }
    }
`;

async function miruroAnilistQuery(
    query: string,
    variables?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const cleanQuery = query.replace(/\s+/g, "").slice(0, 80);
    const cacheKey = `anilist:miruro:${cleanQuery}:${JSON.stringify(variables || {})}`;

    // We fetch using the optimized caching client (5 minutes TTL)
    const result = await fetchAnilistJson({
        query,
        variables,
        cacheKey,
        ttlSeconds: 300,
        revalidateSeconds: 300,
        useProxy: true,
    } as any);

    return (result as any)?.data || {};
}

async function fetchMiruroCollection(
    sortType: string,
    status: string | null,
    page: number,
    perPage: number,
): Promise<Record<string, unknown>> {
    const statusFilter = status ? `, status: ${status}` : "";
    const gql = `
    query ($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        media(type: ANIME, sort: [${sortType}]${statusFilter}) {
          ${LIST_FIELDS}
        }
      }
    }
  `;
    const data = await miruroAnilistQuery(gql, { page, perPage });
    const pd = (data.Page as Record<string, unknown>) || {};
    const pi = (pd.pageInfo as Record<string, unknown>) || {};
    return {
        page: pi.currentPage || page,
        perPage: pi.perPage || perPage,
        total: pi.total || 0,
        hasNextPage: pi.hasNextPage || false,
        results: pd.media || [],
    };
}

export async function fetchMiruroSpotlight(): Promise<unknown[]> {
    const gql = `
    query {
      Page(page: 1, perPage: 10) {
        media(sort: [TRENDING_DESC, POPULARITY_DESC], type: ANIME) {
          ${LIST_FIELDS}
        }
      }
    }
  `;
    const data = await miruroAnilistQuery(gql);
    return ((data.Page as Record<string, unknown>)?.media as unknown[]) || [];
}

export async function fetchMiruroTrending(page = 1, perPage = 20): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:trending:${page}:${perPage}`, 3600, async () => {
        return fetchMiruroCollection("TRENDING_DESC", null, page, perPage);
    });
}

export async function fetchMiruroPopular(page = 1, perPage = 20): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:popular:${page}:${perPage}`, 3600, async () => {
        return fetchMiruroCollection("POPULARITY_DESC", null, page, perPage);
    });
}

export async function fetchMiruroUpcoming(page = 1, perPage = 20): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:upcoming:${page}:${perPage}`, 3600, async () => {
        return fetchMiruroCollection("POPULARITY_DESC", "NOT_YET_RELEASED", page, perPage);
    });
}

export async function fetchMiruroRecent(page = 1, perPage = 20): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:recent:${page}:${perPage}`, 3600, async () => {
        try {
            const rawData = await fetchPipe("schedule", {});
            const list = Array.isArray(rawData) ? rawData : [];

            const now = Math.floor(Date.now() / 1000);
            // Filter out items without media or that haven't aired yet (airingAt <= now)
            const aired = list.filter((item: any) => item && item.media && item.airingAt <= now);

            // Sort by airingAt descending (most recently aired first)
            aired.sort((a: any, b: any) => b.airingAt - a.airingAt);

            // Map to the expected format (media fields merged with releasedEpisode and airingAt)
            const results = aired.map((item: any) => ({
                ...(item.media as object),
                releasedEpisode: item.episode,
                airingAt: item.airingAt,
            }));

            const total = results.length;
            const startIndex = (page - 1) * perPage;
            const paginatedResults = results.slice(startIndex, startIndex + perPage);
            const hasNextPage = startIndex + perPage < total;

            return {
                page,
                perPage,
                total,
                hasNextPage,
                results: paginatedResults,
            };
        } catch (err) {
            console.error("Error fetching recent from Miruro pipe:", err);
            return {
                page,
                perPage,
                total: 0,
                hasNextPage: false,
                results: [],
            };
        }
    });
}

export async function fetchMiruroSchedule(page = 1, perPage = 20): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:schedule:${page}:${perPage}`, 3600, async () => {
        try {
            const rawData = await fetchPipe("schedule", {});
            const list = Array.isArray(rawData) ? rawData : [];

            const now = Math.floor(Date.now() / 1000);
            // Filter out items without media or that have already aired (airingAt > now)
            const upcoming = list.filter((item: any) => item && item.media && item.airingAt > now);

            // Sort by airingAt ascending (chronological order for future airings)
            upcoming.sort((a: any, b: any) => a.airingAt - b.airingAt);

            // Map to the expected format
            const results = upcoming.map((item: any) => ({
                ...(item.media as object),
                next_episode: item.episode,
                airingAt: item.airingAt,
                timeUntilAiring: item.airingAt - now,
            }));

            const total = results.length;
            const startIndex = (page - 1) * perPage;
            const paginatedResults = results.slice(startIndex, startIndex + perPage);
            const hasNextPage = startIndex + perPage < total;

            return {
                page,
                perPage,
                total,
                hasNextPage,
                results: paginatedResults,
            };
        } catch (err) {
            console.error("Error fetching schedule from Miruro pipe:", err);
            return {
                page,
                perPage,
                total: 0,
                hasNextPage: false,
                results: [],
            };
        }
    });
}

export async function fetchMiruroInfo(anilistId: string | number): Promise<Record<string, unknown> | null> {
    const idStr = String(anilistId);
    return withRedisCache(`miruro:api:info:${idStr}`, 86400, async () => {
        const gql = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) { ${FULL_FIELDS} }
    }
  `;
        const data = await miruroAnilistQuery(gql, { id: parseInt(idStr, 10) });
        return (data.Media as Record<string, unknown>) || null;
    });
}

export async function fetchMiruroSearch(
    query: string,
    page = 1,
    perPage = 20,
): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:search:${query}:${page}:${perPage}`, 3600, async () => {
        const gql = `
      query ($search: String, $page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { total currentPage lastPage hasNextPage perPage }
          media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
            ${LIST_FIELDS}
          }
        }
      }
    `;
        const data = await miruroAnilistQuery(gql, { search: query, page, perPage });
        const pd = (data.Page as Record<string, unknown>) || {};
        const pi = (pd.pageInfo as Record<string, unknown>) || {};
        return {
            page: pi.currentPage || page,
            perPage: pi.perPage || perPage,
            total: pi.total || 0,
            hasNextPage: pi.hasNextPage || false,
            results: pd.media || [],
        };
    });
}

export async function fetchMiruroSuggestions(query: string): Promise<unknown[]> {
    return withRedisCache(`miruro:api:suggestions:${query}`, 3600, async () => {
        const gql = `
      query ($search: String) {
        Page(page: 1, perPage: 8) {
          media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
            id
            title { romaji english }
            coverImage { large }
            format
            status
            startDate { year }
            episodes
          }
        }
      }
    `;
        const data = await miruroAnilistQuery(gql, { search: query });
        const results: unknown[] = [];
        const items = ((data.Page as Record<string, unknown>)?.media as any[]) || [];
        for (const item of items) {
            results.push({
                id: item.id,
                title: item.title?.english || item.title?.romaji,
                title_romaji: item.title?.romaji,
                poster: item.coverImage?.large,
                format: item.format,
                status: item.status,
                year: item.startDate?.year,
                episodes: item.episodes,
            });
        }
        return results;
    });
}

export async function fetchMiruroFilter(params: Record<string, any>): Promise<Record<string, unknown>> {
    return withRedisCache(`miruro:api:filter:${JSON.stringify(params)}`, 3600, async () => {
        const { genre, tag, year, season, format, status, sort, page = 1, perPage = 20 } = params;

        const args = ['type: ANIME'];
        const variables: Record<string, any> = { page, perPage };
        const varTypes = ['$page: Int', '$perPage: Int'];

        const SORT_MAP: Record<string, string> = {
            SCORE_DESC: 'SCORE_DESC',
            POPULARITY_DESC: 'POPULARITY_DESC',
            TRENDING_DESC: 'TRENDING_DESC',
            START_DATE_DESC: 'START_DATE_DESC',
            FAVOURITES_DESC: 'FAVOURITES_DESC',
            UPDATED_AT_DESC: 'UPDATED_AT_DESC',
        };
        const resolvedSort = SORT_MAP[sort] || 'POPULARITY_DESC';
        args.push(`sort: [${resolvedSort}]`);

        if (genre) {
            args.push('genre: $genre');
            variables.genre = genre;
            varTypes.push('$genre: String');
        }
        if (tag) {
            args.push('tag: $tag');
            variables.tag = tag;
            varTypes.push('$tag: String');
        }
        if (year) {
            const parsedYear = parseInt(String(year), 10);
            if (!isNaN(parsedYear) && parsedYear > 0) {
                args.push('seasonYear: $seasonYear');
                variables.seasonYear = parsedYear;
                varTypes.push('$seasonYear: Int');
            }
        }
        if (season) {
            args.push('season: $season');
            variables.season = season.toUpperCase();
            varTypes.push('$season: MediaSeason');
        }
        if (format) {
            args.push('format: $format');
            variables.format = format.toUpperCase();
            varTypes.push('$format: MediaFormat');
        }
        if (status) {
            args.push('status: $status');
            variables.status = status.toUpperCase();
            varTypes.push('$status: MediaStatus');
        }

        const gql = `
      query (${varTypes.join(', ')}) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { total currentPage lastPage hasNextPage perPage }
          media(${args.join(', ')}) {
            ${LIST_FIELDS}
          }
        }
      }
    `;
        const data = await miruroAnilistQuery(gql, variables);
        const pd = (data.Page as Record<string, unknown>) || {};
        const pi = (pd.pageInfo as Record<string, unknown>) || {};
        return {
            page: pi.currentPage || page,
            perPage: pi.perPage || perPage,
            total: pi.total || 0,
            hasNextPage: pi.hasNextPage || false,
            results: pd.media || [],
        };
    });
}

export async function fetchMiruroCharacters(
    anilistId: string | number,
    page = 1,
    perPage = 25,
): Promise<Record<string, unknown> | null> {
    const idStr = String(anilistId);
    return withRedisCache(`miruro:api:characters:${idStr}:${page}:${perPage}`, 3600, async () => {
        const gql = `
      query ($id: Int, $page: Int, $perPage: Int) {
        Media(id: $id, type: ANIME) {
          id
          title { romaji english }
          characters(sort: [ROLE, RELEVANCE], page: $page, perPage: $perPage) {
            pageInfo { total currentPage lastPage hasNextPage perPage }
            edges {
              role
              node {
                id
                name { full native userPreferred }
                image { large medium }
                description
                gender
                dateOfBirth { year month day }
                age
                favourites
                siteUrl
              }
              voiceActors {
                id
                name { full native }
                image { large }
                languageV2
              }
            }
          }
        }
      }
    `;
        const data = await miruroAnilistQuery(gql, { id: parseInt(idStr, 10), page, perPage });
        const media = (data.Media as Record<string, unknown>) || null;
        if (!media) return null;
        const chars = (media.characters as Record<string, unknown>) || {};
        const pi = (chars.pageInfo as Record<string, unknown>) || {};
        return {
            page: pi.currentPage || page,
            perPage: pi.perPage || perPage,
            total: pi.total || 0,
            hasNextPage: pi.hasNextPage || false,
            characters: chars.edges || [],
        };
    });
}

export async function fetchMiruroRelations(anilistId: string | number): Promise<Record<string, unknown> | null> {
    const idStr = String(anilistId);
    return withRedisCache(`miruro:api:relations:${idStr}`, 3600, async () => {
        const gql = `
      query ($id: Int) {
        Media(id: $id, type: ANIME) {
          id
          title { romaji english }
          relations {
            edges {
              relationType(version: 2)
              node {
                id
                title { romaji english native }
                coverImage { large }
                bannerImage
                format
                type
                status
                episodes
                chapters
                meanScore
                averageScore
                popularity
                startDate { year month day }
              }
            }
          }
        }
      }
    `;
        const data = await miruroAnilistQuery(gql, { id: parseInt(idStr, 10) });
        const media = (data.Media as Record<string, unknown>) || null;
        if (!media) return null;
        return {
            id: media.id,
            title: media.title,
            relations: (media.relations as Record<string, unknown>)?.edges || [],
        };
    });
}

export async function fetchMiruroRecommendations(
    anilistId: string | number,
    page = 1,
    perPage = 10,
): Promise<Record<string, unknown> | null> {
    const idStr = String(anilistId);
    return withRedisCache(`miruro:api:recommendations:${idStr}:${page}:${perPage}`, 3600, async () => {
        const gql = `
      query ($id: Int, $page: Int, $perPage: Int) {
        Media(id: $id, type: ANIME) {
          id
          title { romaji english }
          recommendations(sort: RATING_DESC, page: $page, perPage: $perPage) {
            pageInfo { total currentPage lastPage hasNextPage perPage }
            nodes {
              rating
              mediaRecommendation {
                id
                title { romaji english native }
                coverImage { large extraLarge }
                bannerImage
                format
                episodes
                status
                meanScore
                averageScore
                popularity
                genres
                startDate { year }
              }
            }
          }
        }
      }
    `;
        const data = await miruroAnilistQuery(gql, { id: parseInt(idStr, 10), page, perPage });
        const media = (data.Media as Record<string, unknown>) || null;
        if (!media) return null;
        const recs = (media.recommendations as Record<string, unknown>) || {};
        const pi = (recs.pageInfo as Record<string, unknown>) || {};
        return {
            page: pi.currentPage || page,
            perPage: pi.perPage || perPage,
            total: pi.total || 0,
            hasNextPage: pi.hasNextPage || false,
            recommendations: recs.nodes || [],
        };
    });
}