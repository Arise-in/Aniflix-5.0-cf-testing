export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { redis } from "@/lib/rediscache";
import { inferAnimePaheIsDub } from "@/utils/animePaheFetcher";

const SOURCE_CACHE_TTL = 60 * 15; // 15 minutes

function sortByResolution(items) {
  return [...(items || [])].sort(
    (a, b) => (Number.parseInt(b?.resolution, 10) || 0) - (Number.parseInt(a?.resolution, 10) || 0),
  );
}

function dedupeAnimePaheEntries(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    const key = [
      entry?.isDub === true ? "dub" : "sub",
      entry?.resolution || "",
      entry?.fanSub || "",
      entry?.embed || "",
      entry?.download || "",
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mapSourceEntry(source) {
  if (!source?.embed && !source?.download) return null;
  const isDub = inferAnimePaheIsDub(source);
  return {
    embed: source.embed || null,
    resolution: source.resolution || null,
    isDub,
    language: isDub ? "eng" : "jap",
    fanSub: source.fanSub || null,
    download: source.download || null,
  };
}

function resolveAnimePaheFileName(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.searchParams.get("file") || url.pathname.split("/").filter(Boolean).pop() || null;
  } catch {
    return null;
  }
}

function mapDownloadEntry(download) {
  const link = download?.download || download?.link || null;
  if (!link && !download?.pahe) return null;
  const isDub = inferAnimePaheIsDub(download);

  return {
    name: resolveAnimePaheFileName(link || download?.pahe || null),
    quality: download?.quality || null,
    resolution: download?.resolution || null,
    filesize: download?.filesize || null,
    isDub,
    language: isDub ? "eng" : "jap",
    fanSub: download?.fansub || download?.fanSub || null,
    pahe: download?.pahe || null,
    download: link,
    link,
  };
}

function buildAnimePahePayload(link, data) {
  const sources = dedupeAnimePaheEntries(
    sortByResolution(
      (data?.sources || [])
        .map(mapSourceEntry)
        .filter(Boolean),
    ),
  );
  const downloads = dedupeAnimePaheEntries(
    sortByResolution(
      (data?.downloads || [])
        .map(mapDownloadEntry)
        .filter(Boolean),
    ),
  );
  const grouped = {
    eng: sources.filter((entry) => entry.isDub === true),
    jap: sources.filter((entry) => entry.isDub !== true),
  };
  const groupedDownloads = {
    eng: downloads.filter((entry) => entry.isDub === true),
    jap: downloads.filter((entry) => entry.isDub !== true),
  };

  return {
    available: sources.length > 0 || downloads.length > 0,
    link: link || null,
    sources: grouped,
    downloads: groupedDownloads,
  };
}

async function fetchAnimePaheEpisodePayload(link) {
  if (!link) return null;
  try {
    const response = await fetch(link, { cache: "no-store" });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function isAuthorizedRequest(req) {
  const secret = process.env.ANIME_EPISODE_API_SECRET || process.env.EPISODE_API_SECRET || "";
  if (!secret) return true;
  const headerSecret = req.headers.get("x-aniflix-secret") || "";
  if (secret && headerSecret && secret === headerSecret) return true;

  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const host = req.headers.get("host");
  const allowedHosts = new Set();

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL;
  if (siteUrl) {
    try {
      allowedHosts.add(new URL(siteUrl).host);
    } catch { }
  }
  if (host) allowedHosts.add(host);

  const isAllowed = (value) => {
    if (!value) return false;
    try {
      return allowedHosts.has(new URL(value).host);
    } catch {
      return false;
    }
  };

  return isAllowed(origin) || isAllowed(referer);
}

function parseAnimePaheLink(link) {
  if (!link) return null;
  try {
    const url = new URL(link);
    const animeSession = url.searchParams.get("session");
    const episodeSession = url.searchParams.get("ep");
    if (!animeSession || !episodeSession) return null;
    return { animeSession, episodeSession, link: url.toString() };
  } catch {
    return null;
  }
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const anilistId = searchParams.get("anilistId") || searchParams.get("anilist_id");
  const episode = Number.parseInt(searchParams.get("episode") || searchParams.get("ep"), 10);
  const rawLinks = [
    searchParams.get("animepaheLink"),
    searchParams.get("link"),
    ...searchParams.getAll("animepaheLink[]"),
    ...searchParams.getAll("link[]"),
  ].filter(Boolean);

  const parsedLinks = [...new Set(rawLinks)]
    .map(parseAnimePaheLink)
    .filter(Boolean);

  if (parsedLinks.length === 0) {
    return NextResponse.json({ error: "Missing animepaheLink" }, { status: 400 });
  }

  const cacheSuffix = parsedLinks.map((item) => item.episodeSession).join(",") || "nolink";
  const cacheKey = `anime:sources:v5:${anilistId || "na"}:${Number.isFinite(episode) ? episode : "na"}:${cacheSuffix}`;

  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return NextResponse.json(JSON.parse(cached), {
          status: 200,
          headers: {
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
          },
        });
      }
    }
  } catch { }

  let payload = {
    available: false,
    link: rawLinks[0] || null,
    sources: {
      eng: [],
      jap: [],
    },
    downloads: {
      eng: [],
      jap: [],
    },
  };

  for (const item of parsedLinks) {
    try {
      const data = await fetchAnimePaheEpisodePayload(item.link);
      if (!data?.sources?.length && !data?.downloads?.length) continue;
      payload = buildAnimePahePayload(item.link, data);
      if (payload.available) break;
    } catch {
      // Try the next direct link.
    }
  }

  try {
    if (redis) {
      await redis.set(cacheKey, JSON.stringify(payload), "EX", SOURCE_CACHE_TTL);
    }
  } catch { }

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
    },
  });
}
