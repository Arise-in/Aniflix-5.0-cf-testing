"use server";

import { getOptionalRequestContext } from "@cloudflare/next-on-pages";
import { headers } from "next/headers";

const ANILIST_DIRECT_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";
const DEFAULT_BASE_URL = `http://localhost:${process.env.PORT || 3000}`;
const BASE_URL =
  process.env.ORIGIN_URL ||
  process.env.NEXTAUTH_URL ||
  process.env.AUTH_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
  DEFAULT_BASE_URL;
const ANILIST_TIMEOUT_MS = 12000;
const ANILIST_MAX_ATTEMPTS = 3;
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

  try {
    return await fetch(url, { ...init, signal: controller.signal });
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

function coerceTtl(ttlSeconds) {
  if (!ttlSeconds || !Number.isFinite(ttlSeconds)) return null;
  return Math.max(60, Math.floor(ttlSeconds));
}

function getRuntimeBaseUrl() {
  try {
    const h = headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (!host) return null;
    const proto = h.get("x-forwarded-proto") || "http";
    return `${proto}://${host}`;
  } catch {
    return null;
  }
}

function getProxyUrl() {
  const runtimeBase = getRuntimeBaseUrl();
  const base = runtimeBase || BASE_URL;
  return `${String(base).replace(/\/$/, "")}/api/anilist/proxy`;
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
}) {
  const kvContext = cacheKey ? getKvContext() : null;

  if (cacheKey && kvContext?.kv) {
    try {
      const cached = await kvContext.kv.get(cacheKey, { type: "json" });
      if (cached) return cached;
    } catch {
      // KV read failure: fall through to origin fetch
    }
  }

  let json = null;
  let lastError = null;

  for (let attempt = 1; attempt <= ANILIST_MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetchAniListResponse(
        useProxy ? getProxyUrl() : ANILIST_DIRECT_API,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ query, variables }),
          ...(revalidateSeconds ? { next: { revalidate: revalidateSeconds } } : {}),
        },
        ANILIST_TIMEOUT_MS,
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
        const error = new Error(`[AniList] GraphQL ${graphQLError.message}`);
        error.status = graphQLError.status;
        throw error;
      }

      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      const status = Number(error?.status) || null;
      const shouldRetry =
        attempt < ANILIST_MAX_ATTEMPTS &&
        (isAbortError(error) || isRetryableNetworkError(error) || (status && RETRYABLE_STATUSES.has(status)));

      if (!shouldRetry) {
        throw error;
      }

      await delay(400 * attempt);
    }
  }

  if (!json) {
    throw lastError || new Error("[AniList] Empty response");
  }

  const ttl = coerceTtl(ttlSeconds ?? revalidateSeconds);

  if (cacheKey && kvContext?.kv && ttl && json?.data) {
    const write = kvContext.kv.put(cacheKey, JSON.stringify(json), {
      expirationTtl: ttl,
    });
    if (kvContext.ctx?.waitUntil) {
      kvContext.ctx.waitUntil(write);
    } else {
      await write;
    }
  }

  return json;
}
