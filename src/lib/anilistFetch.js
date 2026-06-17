"use server";

import { getOptionalRequestContext } from "@cloudflare/next-on-pages";
import { requestAniList } from "./anilistGateway";
import { redis } from "./rediscache";
import { headers } from "next/headers";

const ANILIST_DIRECT_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";
const ANILIST_TIMEOUT_MS = 7000;
const ANILIST_MAX_ATTEMPTS = 4;
const ANILIST_STALE_MULTIPLIER = 12;
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortError(error) {
  return error?.name === "AbortError";
}

function isRetryableNetworkError(error) {
  const code = error?.code || error?.cause?.code || "";
  return code === "ECONNRESET" || code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT";
}

function getGraphQLError(json) {
  const firstError = Array.isArray(json?.errors) ? json.errors[0] : null;
  if (!firstError) return null;

  const message =
    firstError?.message ||
    firstError?.status ||
    firstError?.extensions?.code ||
    "Unknown GraphQL error";
  const status =
    Number(firstError?.status) ||
    Number(firstError?.extensions?.status) ||
    null;

  return { message: String(message), status };
}

async function fetchAniListResponse(url, init, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let targetUrl = url;
  if (url === ANILIST_DIRECT_API) {
    try {
      const headersList = headers();
      const host = headersList.get("host") || "";
      if (host.includes("aniflix.uno") && !host.includes("arise.aniflix.uno")) {
        targetUrl = "https://arise.aniflix.uno/api/anilist/proxy";
      }
    } catch {
      // Safe fallback
    }
  }

  const isGet = targetUrl === "https://arise.aniflix.uno/api/anilist/proxy";
  const fetchUrl = isGet
    ? `${targetUrl}?query=${encodeURIComponent(init.query)}&variables=${encodeURIComponent(JSON.stringify(init.variables || {}))}`
    : targetUrl;

  try {
    if (targetUrl === "https://arise.aniflix.uno/api/anilist/proxy" || targetUrl === ANILIST_DIRECT_API) {
      return await fetch(fetchUrl, {
        method: isGet ? "GET" : "POST",
        headers: {
          Accept: "application/json",
          "User-Agent": "AniflixEdgeClient/1.0",
          ...(!isGet && { "Content-Type": "application/json" }),
        },
        ...(!isGet && {
          body: JSON.stringify({
            query: init.query,
            variables: init.variables,
          }),
        }),
        signal: controller.signal,
        ...(init.revalidateSeconds ? { next: { revalidate: init.revalidateSeconds } } : {}),
      });
    }

    return await requestAniList({
      query: init.query,
      variables: init.variables,
      signal: controller.signal,
      revalidateSeconds: init.revalidateSeconds,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

function getKvContext() {
  if (typeof getOptionalRequestContext !== "function") return null;
  try {
    const ctx = getOptionalRequestContext();
    const env = ctx?.env;
    if (!env) return null;
    const kv = env.ANILIST_CACHE || env.SEARCH_CACHE;
    if (!kv || typeof kv.get !== "function" || typeof kv.put !== "function") return null;
    return { kv, ctx };
  } catch {
    return null;
  }
}

function hasRedisCache() {
  return Boolean(redis && typeof redis.get === "function" && typeof redis.set === "function");
}

function coerceTtl(ttlSeconds) {
  if (!ttlSeconds || !Number.isFinite(ttlSeconds)) return null;
  return Math.max(60, Math.floor(ttlSeconds));
}

function parseCachedPayload(value) {
  if (!value) return null;

  if (
    typeof value === "object" &&
    value !== null &&
    "data" in value &&
    ("cachedAt" in value || "__anilistCache" in value)
  ) {
    return {
      data: value.data || null,
      cachedAt: Number(value.cachedAt) || null,
    };
  }

  return {
    data: value,
    cachedAt: null,
  };
}

function isFreshCacheEntry(entry, freshTtlSeconds) {
  if (!entry?.data) return false;
  if (!entry.cachedAt || !freshTtlSeconds) return true;
  return Date.now() - entry.cachedAt <= freshTtlSeconds * 1000;
}

/**
 * Fetch AniList GraphQL JSON with optional Cloudflare KV caching.
 */
export async function fetchAnilistJson({
  query,
  variables,
  cacheKey,
  ttlSeconds,
  revalidateSeconds,
  useProxy = true,
  timeoutMs,
}) {
  const kvContext = cacheKey ? getKvContext() : null;
  const redisCacheEnabled = Boolean(cacheKey && !kvContext?.kv && hasRedisCache());
  const freshTtl = coerceTtl(ttlSeconds ?? revalidateSeconds);
  const staleTtl = coerceTtl(
    Math.max((freshTtl || 60) * ANILIST_STALE_MULTIPLIER, freshTtl || 60),
  );
  let staleFallback = null;

  if (cacheKey && kvContext?.kv) {
    try {
      const cached = parseCachedPayload(await kvContext.kv.get(cacheKey, { type: "json" }));
      if (isFreshCacheEntry(cached, freshTtl)) {
        return cached.data;
      }
      if (cached?.data) {
        staleFallback = cached.data;
      }
    } catch {
      // KV read failure: fall through to origin fetch
    }
  }

  if (cacheKey && redisCacheEnabled && !staleFallback) {
    try {
      const cached = parseCachedPayload(JSON.parse((await redis.get(cacheKey)) || "null"));
      if (isFreshCacheEntry(cached, freshTtl)) {
        return cached.data;
      }
      if (cached?.data) {
        staleFallback = cached.data;
      }
    } catch {
      // Redis read failure: fall through to origin fetch
    }
  }

  let json = null;
  let lastError = null;

  for (let attempt = 1; attempt <= ANILIST_MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetchAniListResponse(
        useProxy ? "internal-anilist-gateway" : ANILIST_DIRECT_API,
        {
          query,
          variables,
          revalidateSeconds,
        },
        timeoutMs || ANILIST_TIMEOUT_MS,
      );

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const error = new Error(
          `[AniList] HTTP ${res.status}${text ? ` - ${text.slice(0, 120)}` : ""}`,
        );
        error.status = res.status;
        throw error;
      }

      json = await res.json();
      const graphQLError = getGraphQLError(json);
      if (graphQLError) {
        console.error(`[AniList] GraphQL_ERROR (Attempt ${attempt}): ${graphQLError.message} | Variables: ${JSON.stringify(variables)}`);
        const error = new Error(`[AniList] GraphQL ${graphQLError.message}`);
        error.status = graphQLError.status;
        throw error;
      }

      console.log(`[AniList] FETCH_SUCCESS (Attempt ${attempt}) | Variables: ${JSON.stringify(variables)}`);
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      const status = Number(error?.status) || null;
      console.warn(`[AniList] ATTEMPT_FAILED (${attempt}/${ANILIST_MAX_ATTEMPTS}): ${error.message} | Status: ${status}`);
      
      // If we have a stale fallback cached, return it IMMEDIATELY instead of retrying!
      // This achieves lightning-fast response times under load, rate-limiting, or server downtime.
      if (staleFallback) {
        console.log(`[AniList] Returning stale fallback cache immediately due to error: ${error.message}`);
        return staleFallback;
      }

      const shouldRetry =
        attempt < ANILIST_MAX_ATTEMPTS &&
        status !== 429 && // Don't retry on 429 (Too Many Requests) - avoid hammering a rate-limiting API!
        (isAbortError(error) || isRetryableNetworkError(error) || (status && RETRYABLE_STATUSES.has(status)));

      if (!shouldRetry) {
        throw error;
      }

      await delay(400 * attempt);
    }
  }

  if (!json) {
    if (staleFallback) {
      return staleFallback;
    }
    throw lastError || new Error("[AniList] Empty response");
  }

  if (cacheKey && kvContext?.kv && staleTtl && json?.data) {
    const payload = JSON.stringify({
      __anilistCache: 1,
      cachedAt: Date.now(),
      data: json,
    });
    const write = kvContext.kv.put(cacheKey, payload, {
      expirationTtl: staleTtl,
    });
    if (kvContext.ctx?.waitUntil) {
      kvContext.ctx.waitUntil(write);
    } else {
      await write;
    }
  }

  if (cacheKey && redisCacheEnabled && staleTtl && json?.data) {
    try {
      await redis.set(
        cacheKey,
        JSON.stringify({
          __anilistCache: 1,
          cachedAt: Date.now(),
          data: json,
        }),
        "EX",
        staleTtl,
      );
    } catch {
      // Redis write failure: keep request successful without cache persistence
    }
  }

  return json;
}
