"use server";

import { getOptionalRequestContext } from "@cloudflare/next-on-pages";

const ANILIST_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";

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

/**
 * Fetch AniList GraphQL JSON with optional Cloudflare KV caching.
 */
export async function fetchAnilistJson({
  query,
  variables,
  cacheKey,
  ttlSeconds,
  revalidateSeconds,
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

  const res = await fetch(ANILIST_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
    ...(revalidateSeconds ? { next: { revalidate: revalidateSeconds } } : {}),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `[AniList] HTTP ${res.status}${text ? ` - ${text.slice(0, 120)}` : ""}`
    );
  }

  const json = await res.json();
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
