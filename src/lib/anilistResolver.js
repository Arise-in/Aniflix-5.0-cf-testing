import "server-only";

import { getZoroServers } from "@/utils/serverRuntimeConfig";
import { isZoroEnabled } from "@/utils/serverConfig";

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

export async function resolveAnilistIdFromSlug(slug) {
  if (!slug) return null;
  if (!Number.isNaN(Number(slug))) return String(slug);
  if (!isZoroEnabled()) return null;

  const servers = getZoroServers();
  if (!servers.length) return null;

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

  return null;
}
