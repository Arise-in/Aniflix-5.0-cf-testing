export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { redis } from "@/lib/rediscache";
import { findAniflixMatchByAnilistId, findAniflixMatchByTitles, fetchAniflixEpisodes } from "@/utils/aniflixFetcher";
import { fetchAnimePaheEpisodesByTitles } from "@/utils/animePaheFetcher";
import { fetchTMDBMetadataForRange } from "@/utils/tmdbFallback";
import { normalizeServerName } from "@/utils/watchUrl";

const CACHE_TTL = 60 * 30; // 30 minutes
const ANIZIP_TTL = 60 * 60 * 24; // 24h
const ZORO_TIMEOUT = 6500;
const ANIMEPAHE_EPISODE_BASE = (
  process.env.ANIMEPAHE_EPISODE_URI ||
  process.env.ANIMEPAHE_EPISODE_URL ||
  "https://pahe.aniflix-00.workers.dev"
).replace(/\/$/, "");

const SERVER_CANONICAL = {
  igris: "Filemoon",
  tusk: "RpmShare",
  tank: "Cloudio",
  beru: "AnimePahe",
  zoro: "Zoro",
};

const SERVER_ALIASES = {
  Filemoon: process.env.NEXT_PUBLIC_SERVER_1_NAME || "Igris",
  RpmShare: process.env.NEXT_PUBLIC_SERVER_2_NAME || "Tusk",
  Cloudio: "Tank",
  Zoro: process.env.NEXT_PUBLIC_SERVER_4_NAME || "Bellion",
  AnimePahe: process.env.NEXT_PUBLIC_SERVER_5_NAME || "Beru",
};

function envBool(value, fallback = true) {
  if (value === undefined || value === null || value === "") return fallback;
  const v = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off"].includes(v)) return false;
  if (["true", "1", "yes", "on"].includes(v)) return true;
  return fallback;
}

function getServerToggles() {
  return {
    igris: envBool(process.env.SERVER_IGRIS_ENABLED, true),
    tusk: envBool(process.env.SERVER_TUSK_ENABLED, true),
    tank: envBool(process.env.SERVER_TANK_ENABLED, true),
    beru: envBool(process.env.SERVER_BERU_ENABLED, true),
    zoro: envBool(process.env.SERVER_ZORO_ENABLED, true),
  };
}

function normalizeTitleText(title) {
  return String(title || "")
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildTitleVariants(titles) {
  const out = new Set();
  for (const raw of titles || []) {
    const base = normalizeTitleText(raw);
    if (!base) continue;
    out.add(base);

    const colonSplit = base.split(":")[0]?.trim();
    const dashSplit = base.split(" - ")[0]?.trim();
    const quoteSplit = base.split('"')[0]?.trim();

    if (colonSplit && colonSplit.length >= 4) out.add(colonSplit);
    if (dashSplit && dashSplit.length >= 4) out.add(dashSplit);
    if (quoteSplit && quoteSplit.length >= 4) out.add(quoteSplit);
  }
  return [...out];
}

function resolveEpisodeTitle(title) {
  if (!title) return null;
  if (typeof title === "string") return title;
  if (typeof title === "number") return String(title);
  if (Array.isArray(title)) {
    for (const entry of title) {
      const resolved = resolveEpisodeTitle(entry);
      if (resolved) return resolved;
    }
    return null;
  }
  if (typeof title === "object") {
    const candidate =
      title.en ||
      title["x-jat"] ||
      title.english ||
      title.romaji ||
      title.ja ||
      title.jp ||
      title.native ||
      title.userPreferred ||
      title.title ||
      title.name ||
      null;
    const resolved = resolveEpisodeTitle(candidate);
    if (resolved) return resolved;
    for (const value of Object.values(title)) {
      const next = resolveEpisodeTitle(value);
      if (next) return next;
    }
  }
  return null;
}

function getAniZipMeta(ep) {
  if (!ep) return null;
  const title = resolveEpisodeTitle(ep.title) || ep.name || null;
  const thumbnail = ep.img || ep.image || ep.thumbnail || ep.screenshot || null;
  const synopsis = ep.overview || ep.description || ep.summary || null;
  const airedAt = ep.airdate || ep.airDate || ep.aired || ep.date || null;
  const rating = typeof ep.rating === "number" ? ep.rating : Number.parseFloat(ep.rating);
  const isFiller = ep.filler ?? ep.isFiller ?? false;
  return {
    ep_title: title,
    thumbnail,
    synopsis,
    aired_at: airedAt,
    rating: Number.isFinite(rating) ? rating : 0,
    is_filler: Boolean(isFiller),
  };
}

async function fetchAniZipEpisodes(anilistId) {
  if (!anilistId) return [];
  const url = `https://api.ani.zip/mappings?anilist_id=${encodeURIComponent(anilistId)}`;
  try {
    const resp = await fetch(url, { next: { revalidate: ANIZIP_TTL } });
    if (!resp.ok) return [];
    const json = await resp.json();
    return json?.episodes ? Object.values(json.episodes) : [];
  } catch {
    return [];
  }
}

function mapServerEntry(name, link, m3u8) {
  return {
    server_name: name,
    server_alias: SERVER_ALIASES[name] || name,
    link,
    m3u8: Boolean(m3u8),
  };
}

function buildAnimePaheEpisodeLink(animeSession, episodeSession) {
  if (!animeSession || !episodeSession) return null;
  const session = encodeURIComponent(animeSession);
  const ep = encodeURIComponent(episodeSession);
  return `${ANIMEPAHE_EPISODE_BASE}/?method=episode&session=${session}&ep=${ep}`;
}

function resolveAniflixFolder(match, canonicalName) {
  if (!match?.servers) return null;
  const serverKeys = Object.keys(match.servers);
  const aliases = {
    Filemoon: ["Filemoon"],
    RpmShare: ["RpmShare", "RpmDShare", "RpmdShare", "RpmDshare", "rpmdshare"],
    Cloudio: ["Cloudio", "Aniflix", "cloudio", "aniflix"],
  }[canonicalName] || [canonicalName];

  for (const alias of aliases) {
    const key = serverKeys.find((k) => k.toLowerCase() === alias.toLowerCase());
    if (key && match.servers[key]) {
      return { cname: key, cid: match.servers[key] };
    }
  }
  return null;
}

function normalizeAudioToLang(audio) {
  const text = String(audio || "").toLowerCase();
  if (text.includes("eng") || text.includes("dub")) return "eng";
  return "jap";
}

function collectEpisodeNumbers(arr, getter) {
  const set = new Set();
  for (const item of arr || []) {
    const value = getter(item);
    const num = Number.parseInt(value, 10);
    if (Number.isFinite(num) && num > 0) set.add(num);
  }
  return set;
}

function getZoroBases() {
  const bases = [];
  for (let i = 1; i <= 10; i++) {
    const url = process.env[`ZORO_KEY_${i}_URL`];
    if (url && url.trim() !== "") bases.push(url.trim().replace(/\/$/, ""));
  }
  if (!bases.length) {
    const fallback =
      process.env.API_ZORO ||
      process.env.ZORO_URI ||
      process.env.NEXT_PUBLIC_SERVER_1_URL ||
      process.env.NEXT_PUBLIC_ZORO_URI;
    if (fallback) bases.push(fallback.trim().replace(/\/$/, ""));
  }
  return bases;
}

async function fetchJsonWithTimeout(url, timeoutMs = ZORO_TIMEOUT) {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(tid);
  }
}

function normalizeForScore(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function scoreTitle(query, candidate) {
  const q = normalizeForScore(query);
  const c = normalizeForScore(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1000;
  if (c.startsWith(q) || q.startsWith(c)) return 800;
  if (c.includes(q) || q.includes(c)) {
    const ratio = Math.min(q.length, c.length) / Math.max(q.length, c.length);
    return 500 + Math.round(ratio * 250);
  }
  const qWords = new Set(q.split(" ").filter((w) => w.length > 2));
  const cWords = c.split(" ").filter((w) => w.length > 2);
  if (!qWords.size || !cWords.length) return 0;
  const overlap = cWords.filter((w) => qWords.has(w)).length;
  const overlapRatio = overlap / Math.max(qWords.size, cWords.length);
  if (overlapRatio >= 0.5) return 200 + Math.round(overlapRatio * 250);
  return 0;
}

async function searchZoroSlugOnBase(baseUrl, titles, anilistId) {
  for (const title of titles) {
    if (!title) continue;
    const url = `${baseUrl}/api/v2/hianime/search?q=${encodeURIComponent(title)}&page=1`;
    const json = await fetchJsonWithTimeout(url);
    const list =
      json?.data?.animes ||
      json?.data?.mostPopularAnimes ||
      json?.data?.results ||
      [];
    if (!Array.isArray(list) || !list.length) continue;

    let best = null;
    let bestScore = 0;

    for (const item of list) {
      const nameScore = scoreTitle(title, item?.name || "");
      const jnameScore = scoreTitle(title, item?.jname || "");
      let score = Math.max(nameScore, jnameScore);
      const candAnilist =
        item?.anilistId ||
        item?.anilist_id ||
        item?.aniListId ||
        item?.anilist ||
        null;
      if (candAnilist && Number(candAnilist) === Number(anilistId)) {
        score += 500;
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best && bestScore >= 250 && best?.id) {
      return best.id;
    }
  }
  return null;
}

async function fetchZoroEpisodes(anilistId, animeTitle, titleVariants = []) {
  const bases = getZoroBases();
  if (!bases.length) return [];

  const titles = [animeTitle, ...titleVariants].filter(Boolean).slice(0, 3);

  for (const base of bases) {
    const slug = await searchZoroSlugOnBase(base, titles, anilistId);
    if (!slug) continue;
    const episodesUrl = `${base}/api/v2/hianime/anime/${slug}/episodes`;
    const json = await fetchJsonWithTimeout(episodesUrl);
    const episodes = json?.data?.episodes;
    if (!Array.isArray(episodes)) continue;
    return episodes.map((ep) => ({
      number: ep.number,
      id: ep.episodeId,
      title: ep.title,
      isFiller: ep.isFiller,
    }));
  }

  return [];
}

function isAuthorizedRequest(req) {
  const secret = process.env.ANIME_EPISODE_API_SECRET || process.env.EPISODE_API_SECRET || "";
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
      const h = new URL(value).host;
      return allowedHosts.has(h);
    } catch {
      return false;
    }
  };

  if (isAllowed(origin) || isAllowed(referer)) return true;
  return false;
}

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return new NextResponse("Ī kokoromidatta ne, baka.", { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const anilistId = searchParams.get("anilistId") || searchParams.get("anilist_id");
  const animeTitle = searchParams.get("animeTitle") || searchParams.get("title") || searchParams.get("name");
  const extraTitles = searchParams.getAll("titles[]");

  if (!anilistId || !animeTitle) {
    return NextResponse.json(
      { error: "Missing anilistId or animeTitle" },
      { status: 400 },
    );
  }

  const cacheKey = `anime:bundle:${anilistId}`;
  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return NextResponse.json(JSON.parse(cached), {
          status: 200,
          headers: {
            "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
          },
        });
      }
    }
  } catch { }

  const toggles = getServerToggles();
  const titleVariants = buildTitleVariants([animeTitle, ...extraTitles]);

  const anizipPromise = fetchAniZipEpisodes(anilistId);

  const aniflixMatchPromise = (async () => {
    const matchById = await findAniflixMatchByAnilistId(anilistId);
    if (matchById) return matchById;
    if (titleVariants.length > 0) {
      return findAniflixMatchByTitles(titleVariants);
    }
    return null;
  })();

  const zoroPromise = toggles.zoro
    ? fetchZoroEpisodes(anilistId, animeTitle, titleVariants)
    : Promise.resolve([]);

  const beruPromise = toggles.beru
    ? fetchAnimePaheEpisodesByTitles(titleVariants, Number.isFinite(Number(anilistId)) ? Number(anilistId) : null)
    : Promise.resolve(null);

  const [anizipEpisodes, aniflixMatch, zoroEpisodes, beruResult] = await Promise.all([
    anizipPromise,
    aniflixMatchPromise,
    zoroPromise,
    beruPromise,
  ]);

  const aniflixEpisodesByServer = {
    Filemoon: [],
    RpmShare: [],
    Cloudio: [],
  };

  if (aniflixMatch) {
    const igrisFolder = resolveAniflixFolder(aniflixMatch, "Filemoon");
    const tuskFolder = resolveAniflixFolder(aniflixMatch, "RpmShare");
    const tankFolder = resolveAniflixFolder(aniflixMatch, "Cloudio");

    const serverPromises = [];
    if (toggles.igris && igrisFolder?.cid) {
      serverPromises.push(
        fetchAniflixEpisodes(igrisFolder.cname, igrisFolder.cid).then((eps) => {
          aniflixEpisodesByServer.Filemoon = eps || [];
        }),
      );
    }
    if (toggles.tusk && tuskFolder?.cid) {
      serverPromises.push(
        fetchAniflixEpisodes(tuskFolder.cname, tuskFolder.cid).then((eps) => {
          aniflixEpisodesByServer.RpmShare = eps || [];
        }),
      );
    }
    if (toggles.tank && tankFolder?.cid) {
      serverPromises.push(
        fetchAniflixEpisodes(tankFolder.cname, tankFolder.cid).then((eps) => {
          aniflixEpisodesByServer.Cloudio = eps || [];
        }),
      );
    }

    if (serverPromises.length) {
      await Promise.allSettled(serverPromises);
    }
  }

  const zoroByNumber = new Map();
  for (const ep of zoroEpisodes || []) {
    const num = Number.parseInt(ep?.number, 10);
    if (!Number.isFinite(num)) continue;
    zoroByNumber.set(num, ep);
  }

  const beruEpisodes = beruResult?.episodes || [];
  const beruAnimeSession = beruResult?.match?.session || null;
  const beruByNumber = new Map();
  for (const ep of beruEpisodes) {
    const num = Number.parseInt(ep?.number, 10);
    if (!Number.isFinite(num)) continue;
    const existing = beruByNumber.get(num) || [];
    existing.push(ep);
    beruByNumber.set(num, existing);
  }

  const numbers = new Set();
  collectEpisodeNumbers(anizipEpisodes, (e) => e?.number || e?.episode || e?.ep).forEach((n) => numbers.add(n));
  collectEpisodeNumbers(zoroEpisodes, (e) => e?.number).forEach((n) => numbers.add(n));
  collectEpisodeNumbers(beruEpisodes, (e) => e?.number).forEach((n) => numbers.add(n));
  for (const eps of Object.values(aniflixEpisodesByServer)) {
    collectEpisodeNumbers(eps, (e) => e?.episodeNumber).forEach((n) => numbers.add(n));
  }

  const episodeNumbers = [...numbers].sort((a, b) => a - b);

  let tmdbMeta = {};
  let metaSource = "anizip";
  if (!anizipEpisodes || anizipEpisodes.length === 0) {
    metaSource = "tmdb";
    tmdbMeta = await fetchTMDBMetadataForRange(animeTitle, episodeNumbers, { episodes: episodeNumbers });
  }

  const anizipByNumber = new Map();
  for (const ep of anizipEpisodes || []) {
    const num = Number.parseInt(ep?.number || ep?.episode, 10);
    if (!Number.isFinite(num)) continue;
    anizipByNumber.set(num, ep);
  }

  const episodes = episodeNumbers.map((num) => {
    const ani = anizipByNumber.get(num);
    const meta = ani ? getAniZipMeta(ani) : null;
    const tmdb = tmdbMeta?.[String(num)] || null;

    const epTitle =
      meta?.ep_title ||
      tmdb?.title ||
      zoroByNumber.get(num)?.title ||
      beruByNumber.get(num)?.[0]?.title ||
      `Episode ${num}`;

    const thumbnail =
      meta?.thumbnail ||
      tmdb?.thumbnail ||
      zoroByNumber.get(num)?.img ||
      beruByNumber.get(num)?.[0]?.img ||
      null;

    const synopsis =
      meta?.synopsis ||
      tmdb?.synopsis ||
      null;

    const rating =
      meta?.rating ||
      (typeof tmdb?.rating === "number" ? tmdb.rating : Number.parseFloat(tmdb?.rating)) ||
      0;

    const isFiller = meta?.is_filler ?? zoroByNumber.get(num)?.isFiller ?? false;
    const airedAt = meta?.aired_at || tmdb?.airDate || tmdb?.aired_at || null;

    const servers = { hindi: [], eng: [], jap: [] };

    if (toggles.igris) {
      const ep = aniflixEpisodesByServer.Filemoon.find((e) => Number(e.episodeNumber) === num);
      if (ep?.embedUrl) {
        servers.hindi.push(mapServerEntry("Filemoon", ep.embedUrl, false));
      }
    }
    if (toggles.tusk) {
      const ep = aniflixEpisodesByServer.RpmShare.find((e) => Number(e.episodeNumber) === num);
      if (ep?.embedUrl) {
        servers.hindi.push(mapServerEntry("RpmShare", ep.embedUrl, false));
      }
    }
    if (toggles.tank) {
      const ep = aniflixEpisodesByServer.Cloudio.find((e) => Number(e.episodeNumber) === num);
      if (ep?.embedUrl) {
        servers.hindi.push(mapServerEntry("Cloudio", ep.embedUrl, false));
      }
    }

    const zoro = zoroByNumber.get(num);
    if (toggles.zoro && zoro?.id) {
      // Provide both sub + dub entries for Zoro (Bellion)
      servers.jap.push(mapServerEntry("Zoro", zoro.id, true));
      servers.eng.push(mapServerEntry("Zoro", zoro.id, true));
    }

    if (toggles.beru) {
      const beruEntries = beruByNumber.get(num) || [];
      // Determine language availability for this episode across Beru entries
      const langsForBeru = new Set((beruEntries || []).map((e) => normalizeAudioToLang(e?.audio)));
      // If Jap is available for this episode, prefer Jap over Eng for Beru
      const hasJap = langsForBeru.has('jap');
      for (const entry of beruEntries) {
        const lang = normalizeAudioToLang(entry?.audio);
        const episodeSession = entry?.episodeSession || entry?.session || null;
        const link =
          buildAnimePaheEpisodeLink(beruAnimeSession, episodeSession) ||
          (episodeSession && /^https?:\/\//i.test(String(episodeSession)) ? episodeSession : null);
        if (!link) continue;
        // If Jap exists for this episode, skip Eng entries to prefer Jap
        if (lang === 'eng' && hasJap) continue;
        if (lang === "eng") {
          servers.eng.push(mapServerEntry("AnimePahe", link, false));
        } else {
          servers.jap.push(mapServerEntry("AnimePahe", link, false));
        }
      }
    }

    const availableCount =
      (servers.hindi?.length || 0) + (servers.eng?.length || 0) + (servers.jap?.length || 0);

    const isHttp = (value) => /^https?:\/\//i.test(String(value || ""));
    const downloads = {
      hindi: servers.hindi.map((s) => ({ link: s.link.replace('/e/', '/download/') })),
      eng: servers.eng
        .filter((s) => normalizeServerName(s.server_name) === "AnimePahe" && isHttp(s.link))
        .map((s) => ({ link: s.link })),
      jap: servers.jap
        .filter((s) => normalizeServerName(s.server_name) === "AnimePahe" && isHttp(s.link))
        .map((s) => ({ link: s.link })),
    };

    return {
      ep_no: num,
      ep_title: epTitle,
      is_filler: Boolean(isFiller),
      aired_at: airedAt || "",
      source: meta ? "anizip" : metaSource,
      synopsis: synopsis || "",
      rating: Number.isFinite(rating) ? rating : 0,
      thumbnail: thumbnail || "",
      available_in_servers: availableCount,
      servers,
      downloads,
      zoro_episode_id: zoro?.id || null,
    };
  });

  const responsePayload = {
    anime: {
      anilist_id: Number.isFinite(Number(anilistId)) ? Number(anilistId) : anilistId,
      anime_name: animeTitle,
      episode_count: episodes.length,
      episodes,
    },
  };

  try {
    if (redis) {
      await redis.set(cacheKey, JSON.stringify(responsePayload), "EX", CACHE_TTL);
    }
  } catch { }

  return NextResponse.json(responsePayload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
    },
  });
}
