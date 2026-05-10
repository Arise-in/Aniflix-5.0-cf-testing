import "server-only";

import { AdvancedSearch } from "@/lib/Anilistfunctions";
import { getZoroServers } from "@/utils/serverRuntimeConfig";
import { isZoroEnabled } from "@/utils/serverConfig";
import { fetchAnilistJson } from "./anilistFetch";
import { mediaByMalId } from "./queries/watch";

const RESOLVE_TIMEOUT_MS = 7000;
const RESOLVE_REVALIDATE_SECONDS = 60 * 60;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAnilistIdFromServer(baseUrl, slug) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS);

  try {
    const resp = await fetch(`${baseUrl}/api/v2/hianime/anime/${slug}`, {
      signal: controller.signal,
      next: { revalidate: RESOLVE_REVALIDATE_SECONDS },
    });
    if (!resp.ok) return null;

    const json = await resp.json();
    const anilistId = json?.data?.anime?.info?.anilistId || null;
    return anilistId ? String(anilistId) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

function normalizeSearchTitle(value) {
  return String(value || "")
    .replace(/^["']+|["']+$/g, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function resolveAnilistIdFromTitle(title) {
  const query = normalizeSearchTitle(title);
  if (!query) return null;

  try {
    const result = await AdvancedSearch(query);
    const candidate = Array.isArray(result?.media) ? result.media[0] : null;
    const resolved = candidate?.id || candidate?.anilistId || candidate?.mediaId || null;
    return resolved ? String(resolved) : null;
  } catch {
    return null;
  }
}

export async function resolveAnilistIdFromSlug(slug) {
  if (!slug) return null;
  if (!Number.isNaN(Number(slug))) return String(slug);
  const normalizedTitle = normalizeSearchTitle(slug);

  // Cloudflare Pages can run with Zoro disabled, so keep a title-search fallback
  // for slug-style watch URLs that would otherwise fail to resolve.
  if (!isZoroEnabled()) {
    return resolveAnilistIdFromTitle(normalizedTitle || slug);
  }

  const servers = getZoroServers();
  if (!servers.length) {
    return resolveAnilistIdFromTitle(normalizedTitle || slug);
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const results = await Promise.all(
      servers.map((server) => fetchAnilistIdFromServer(server.url, slug)),
    );
    const resolved = results.find(Boolean) || null;
    if (resolved) return resolved;

    if (attempt === 0) {
      await delay(250);
    }
  }

  return resolveAnilistIdFromTitle(normalizedTitle || slug);
}

export async function resolveAnilistIdFromMalId(malId) {
  if (!malId) return null;
  const idMal = parseInt(malId, 10);
  if (isNaN(idMal)) return null;

  try {
    const data = await fetchAnilistJson({
      query: mediaByMalId,
      variables: { idMal },
      cacheKey: `anilist:resolve:mal:${idMal}`,
      ttlSeconds: 60 * 60 * 24 * 7, // 1 week
    });

    const resolved = data?.data?.Media?.id;
    return resolved ? String(resolved) : null;
  } catch (error) {
    console.error(`[AnilistResolver] Error resolving MAL ID ${malId}:`, error);
    return null;
  }
}
