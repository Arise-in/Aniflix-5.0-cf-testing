import "server-only";

import * as cheerio from "cheerio";

const ANIMEKAI_BASE_CANDIDATES = [
  process.env.ANIMEKAI_BASE_URL,
  "https://animekai.fi",
  "https://animekai.site",
  "https://anikai.to",
  "https://animekai.ac",
  "https://animekai.in",
  "https://animekai.cc",
]
  .filter(Boolean)
  .map((value) => String(value).replace(/\/$/, ""));
const ANIMEKAI_DECODER_API = String(process.env.ANIMEKAI_DECODER_API || "https://enc-dec.app/api").replace(/\/$/, "");
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ANIMEKAI_DEBUG_ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.ANIFLIX_DEBUG_BELLION === "1";
  
// Keep the request header set Workers-safe.
// Hop-by-hop headers such as `Connection` and `Accept-Encoding` are not needed
// here and can cause compatibility issues on Cloudflare runtimes.
const CF_PAGES_HEADERS = {};

const SEARCH_CACHE_TTL = 15 * 60 * 1000;
const INFO_CACHE_TTL = 60 * 60 * 1000;
const STREAM_CACHE_TTL = 5 * 60 * 1000;

const _searchCache = new Map();
const _infoCache = new Map();
const _streamCache = new Map();
let _activeAnimeKaiSearchBaseUrl = null;
let _activeAnimeKaiWatchBaseUrl = null;

function serializeError(error) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ? error.stack.split("\n").slice(0, 4).join("\n") : null,
    };
  }

  return {
    message: String(error || "unknown error"),
  };
}

function logAnimeKaiDebug(label, value) {
  const labelText = String(label || "").toLowerCase();
  const isFailure =
    labelText.includes("failure") ||
    labelText.includes("error") ||
    labelText.includes("empty") ||
    labelText.includes("nomatch");
  if (!ANIMEKAI_DEBUG_ENABLED && !isFailure) return;

  const logger = labelText.includes("failure") || labelText.includes("error")
    ? console.error
    : labelText.includes("empty") || labelText.includes("nomatch")
      ? console.warn
      : console.log;

  if (value === undefined) {
    logger(`[Bellion] ${label}`);
    return;
  }

  if (typeof value === "string") {
    logger(`[Bellion] ${label}: ${value}`);
    return;
  }

  try {
    logger(`[Bellion] ${label}: ${JSON.stringify(value, null, 2)}`);
  } catch {
    logger(`[Bellion] ${label}:`, value);
  }
}

function getCached(cache, key, ttlMs) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(cache, key, value) {
  cache.set(key, {
    value,
    ts: Date.now(),
  });
  return value;
}

function buildHeaders(referer = `${ANIMEKAI_BASE_CANDIDATES[0] || "https://animekai.site"}/`) {
  return {
    "User-Agent": USER_AGENT,
    ...CF_PAGES_HEADERS,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
    Referer: referer,
    Cookie: "__p_mov=1; usertype=guest; session=vLrU4aKItp0QltI2asH83yugyWDsSSQtyl9sxWKO",
  };
}

function getAnimeKaiCandidates(mode = "watch") {
  const candidates = [...ANIMEKAI_BASE_CANDIDATES];
  if (mode === "watch" || mode === "search") {
    candidates.sort((left, right) => {
      const leftScore = left.includes("animekai.fi") ? -1 : 0;
      const rightScore = right.includes("animekai.fi") ? -1 : 0;
      return leftScore - rightScore;
    });
  }
  return candidates;
}

function getOrderedAnimeKaiCandidates(mode = "watch", preferredBaseUrl = null) {
  const activeBaseUrl = mode === "search" ? _activeAnimeKaiSearchBaseUrl : _activeAnimeKaiWatchBaseUrl;
  const ordered = [];

  for (const candidate of [preferredBaseUrl, activeBaseUrl, ...getAnimeKaiCandidates(mode)]) {
    const normalizedCandidate = String(candidate || "").trim();
    if (!normalizedCandidate || ordered.includes(normalizedCandidate)) continue;
    ordered.push(normalizedCandidate);
  }

  return ordered;
}

async function probeAnimeKaiBaseUrl(candidate, mode = "watch") {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  const probePath =
    mode === "search"
      ? "/browser?keyword=naruto&page=1"
      : "/watch/naruto-9r5k";

  try {
    const response = await fetch(`${candidate}${probePath}`, {
      method: "GET",
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: buildHeaders(`${candidate}/`),
    });
    clearTimeout(timeoutId);
    if (!response.ok) return false;

    const html = await response.text();
    if (mode === "search") {
      return html.includes("aitem") && html.includes("/watch/");
    }

    return html.includes("entity-scroll") && html.includes("anime-rating");
  } catch {
    clearTimeout(timeoutId);
    return false;
  }
}

async function resolveAnimeKaiBaseUrl(mode = "watch") {
  if (mode === "search" && _activeAnimeKaiSearchBaseUrl) return _activeAnimeKaiSearchBaseUrl;
  if (mode === "watch" && _activeAnimeKaiWatchBaseUrl) return _activeAnimeKaiWatchBaseUrl;

  const candidates = getAnimeKaiCandidates(mode);

  for (const candidate of candidates) {
    if (await probeAnimeKaiBaseUrl(candidate, mode)) {
      if (mode === "search") {
        _activeAnimeKaiSearchBaseUrl = candidate;
      } else {
        _activeAnimeKaiWatchBaseUrl = candidate;
      }
      return candidate;
    }
  }

  const fallback =
    mode === "search"
      ? (ANIMEKAI_BASE_CANDIDATES.find((candidate) => candidate.includes("animekai.fi")) ||
        ANIMEKAI_BASE_CANDIDATES[0] ||
        "https://animekai.fi")
      : (ANIMEKAI_BASE_CANDIDATES.find((candidate) => candidate.includes("animekai.fi")) ||
        ANIMEKAI_BASE_CANDIDATES[0] ||
        "https://animekai.fi");

  if (mode === "search") {
    _activeAnimeKaiSearchBaseUrl = fallback;
  } else {
    _activeAnimeKaiWatchBaseUrl = fallback;
  }
  return fallback;
}

function normalizeTitleText(title) {
  return String(title || "")
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildTitleVariants(titles = []) {
  const out = new Set();
  for (const raw of titles) {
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

function normalizeForScore(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractAnimeKaiEpisodeToken(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const tokenMatch = raw.match(/(?:^|[$?&])token=([^$&#]+)/i);
  return tokenMatch?.[1] || raw;
}

function normalizeAnimeKaiServerLabel(name, serverId = null) {
  const label = normalizeTitleText(name);
  if (label && !/^server\s*\d+$/i.test(label)) return label;

  const normalizedServerId = String(serverId || "").trim();
  if (normalizedServerId) return `Server ${normalizedServerId}`;
  return label || "Server";
}

function normalizeAnimeKaiSkipPart(value) {
  if (Array.isArray(value)) {
    const start = Number(value[0]);
    const end = Number(value[1]);
    if (Number.isFinite(start) && Number.isFinite(end)) {
      return { start, end };
    }
    return null;
  }

  if (value && typeof value === "object") {
    const start = Number(value.start);
    const end = Number(value.end);
    if (Number.isFinite(start) && Number.isFinite(end)) {
      return { start, end };
    }
  }

  return null;
}

function normalizeAnimeKaiSourceEntry(source) {
  const file = source?.file || source?.url || null;
  if (!file) return null;

  const type =
    source?.type || (String(file).includes(".m3u8") || String(file).endsWith("m3u8") ? "hls" : "auto");

  return {
    file,
    url: file,
    quality: source?.quality || source?.label || "default",
    type,
    isM3U8:
      source?.isM3U8 === true ||
      String(file).includes(".m3u8") ||
      String(file).endsWith("m3u8"),
  };
}

function normalizeAnimeKaiTrackEntry(track, subtitleType = "none") {
  const file = track?.file || track?.url || null;
  if (!file) return null;

  return {
    kind: track?.kind || "subtitles",
    src: file,
    file,
    url: file,
    lang: track?.label || track?.lang || null,
    label: track?.label || track?.lang || null,
    default: Boolean(track?.default),
    type: subtitleType,
  };
}

function getAnimeKaiTargetGroups(type = "softsub") {
  if (type === "dub") {
    return [{ id: "dub", label: "dub", subtitleType: "none" }];
  }

  if (type === "hardsub" || type === "sub") {
    return [{ id: "sub", label: "hardsub", subtitleType: "hard" }];
  }

  if (type === "softsub") {
    return [{ id: "softsub", label: "softsub", subtitleType: "soft" }];
  }

  return [
    { id: "softsub", label: "softsub", subtitleType: "soft" },
    { id: "sub", label: "hardsub", subtitleType: "hard" },
  ];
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
  const qWords = new Set(q.split(" ").filter((word) => word.length > 2));
  const cWords = c.split(" ").filter((word) => word.length > 2);
  if (!qWords.size || !cWords.length) return 0;
  const overlap = cWords.filter((word) => qWords.has(word)).length;
  const overlapRatio = overlap / Math.max(qWords.size, cWords.length);
  if (overlapRatio >= 0.5) return 200 + Math.round(overlapRatio * 250);
  return 0;
}

async function fetchJson(url, init = {}) {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${url}`);
  }
  return response.json();
}

async function fetchText(url, init = {}) {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${url}`);
  }
  return response.text();
}

async function generateAnimeKaiToken(value) {
  const data = await fetchJson(
    `${ANIMEKAI_DECODER_API}/enc-kai?text=${encodeURIComponent(String(value || ""))}`,
  );
  return data?.result || "";
}

async function decodeAnimeKaiIframePayload(value) {
  const data = await fetchJson(`${ANIMEKAI_DECODER_API}/dec-kai`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: value }),
  });
  return data?.result || null;
}

async function decodeAnimeKaiMediaPayload(value) {
  const data = await fetchJson(`${ANIMEKAI_DECODER_API}/dec-mega`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: value,
      agent: USER_AGENT,
    }),
  });
  return data?.result || null;
}

async function extractAnimeKaiMedia(videoUrl) {
  const mediaUrl = String(videoUrl || "").replace("/e/", "/media/");
  if (!mediaUrl) return null;

  const data = await fetchJson(mediaUrl, {
    headers: {
      "User-Agent": USER_AGENT,
    },
  });
  const decoded = await decodeAnimeKaiMediaPayload(data?.result);
  if (!decoded) return null;

  return {
    sources: (decoded.sources || []).map((source) => ({
      url: source?.file || null,
      quality: source?.label || source?.quality || "default",
      type: source?.type || (String(source?.file || "").includes(".m3u8") ? "hls" : "auto"),
      isM3U8:
        String(source?.file || "").includes(".m3u8") ||
        String(source?.file || "").endsWith("m3u8"),
    })),
    subtitles: (decoded.tracks || []).map((track) => ({
      kind: track?.kind || "subtitles",
      url: track?.file || null,
      lang: track?.label || null,
      label: track?.label || null,
    })),
    download: decoded.download || null,
  };
}

export async function fetchAnimeKaiServers(episodeIdOrToken) {
  const token = extractAnimeKaiEpisodeToken(episodeIdOrToken);
  logAnimeKaiDebug("fetchAnimeKaiServers.start", {
    episodeIdOrToken,
    token,
  });
  if (!token) {
    logAnimeKaiDebug("fetchAnimeKaiServers.empty", {
      episodeIdOrToken,
      reason: "missing token",
    });
    return {
      base_url: null,
      watching: "",
      servers: {
        sub: [],
        softsub: [],
        dub: [],
      },
    };
  }

  for (const baseUrl of getOrderedAnimeKaiCandidates("watch")) {
    try {
      logAnimeKaiDebug("fetchAnimeKaiServers.tryBase", { baseUrl, token });
      const ajaxToken = await generateAnimeKaiToken(token);
      const serverData = await fetchJson(
        `${baseUrl}/ajax/links/list?token=${token}&_=${ajaxToken}`,
        {
          headers: {
            ...buildHeaders(`${baseUrl}/`),
            "X-Requested-With": "XMLHttpRequest",
          },
        },
      );
      const serverHtml = serverData?.result;
      if (typeof serverHtml !== "string") {
        logAnimeKaiDebug("fetchAnimeKaiServers.empty", {
          baseUrl,
          token,
          reason: "missing server html",
        });
        continue;
      }

      const $ = cheerio.load(serverHtml);
      const servers = {
        sub: [],
        softsub: [],
        dub: [],
      };

      $(".server-items.lang-group").each((_, groupElement) => {
        const groupId = String($(groupElement).attr("data-id") || "").trim().toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(servers, groupId)) return;

        $(groupElement)
          .find(".server")
          .each((__, item) => {
            const linkId = $(item).attr("data-lid") || "";
            if (!linkId) return;

            const serverId = $(item).attr("data-sid") || "";
            const episodeId =
              $(item).attr("data-eid") ||
              $(item).attr("data-episode-id") ||
              $(groupElement).attr("data-eid") ||
              $(groupElement).attr("data-episode-id") ||
              null;
            servers[groupId].push({
              name: normalizeAnimeKaiServerLabel($(item).text(), serverId),
              server_id: serverId || null,
              episode_id: episodeId,
              link_id: linkId,
            });
          });
      });

      const totalServers = Object.values(servers).reduce((count, group) => count + group.length, 0);
      if (totalServers <= 0) {
        logAnimeKaiDebug("fetchAnimeKaiServers.empty", {
          baseUrl,
          token,
        });
        continue;
      }

      _activeAnimeKaiWatchBaseUrl = baseUrl;
      logAnimeKaiDebug("fetchAnimeKaiServers.success", {
        baseUrl,
        watching: normalizeTitleText($(".server-note p").text()),
        counts: {
          sub: servers.sub.length,
          softsub: servers.softsub.length,
          dub: servers.dub.length,
        },
        servers,
      });
      return {
        base_url: baseUrl,
        watching: normalizeTitleText($(".server-note p").text()),
        servers,
      };
    } catch (error) {
      logAnimeKaiDebug("fetchAnimeKaiServers.failure", {
        baseUrl,
        token,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
  }

  return {
    base_url: null,
    watching: "",
    servers: {
      sub: [],
      softsub: [],
      dub: [],
    },
  };
}

export async function resolveAnimeKaiSource(linkId, preferredBaseUrl = null) {
  const safeLinkId = String(linkId || "").trim();
  logAnimeKaiDebug("resolveAnimeKaiSource.start", {
    linkId: safeLinkId,
    preferredBaseUrl,
  });
  if (!safeLinkId) return null;

  for (const baseUrl of getOrderedAnimeKaiCandidates("watch", preferredBaseUrl)) {
    try {
      logAnimeKaiDebug("resolveAnimeKaiSource.tryBase", {
        baseUrl,
        linkId: safeLinkId,
      });
      const viewToken = await generateAnimeKaiToken(safeLinkId);
      const viewData = await fetchJson(
        `${baseUrl}/ajax/links/view?id=${safeLinkId}&_=${viewToken}`,
        {
          headers: {
            ...buildHeaders(`${baseUrl}/`),
            "X-Requested-With": "XMLHttpRequest",
          },
        },
      );
      const decoded = await decodeAnimeKaiIframePayload(viewData?.result);
      if (!decoded?.url) continue;

      const media = await extractAnimeKaiMedia(decoded.url);
      const intro = normalizeAnimeKaiSkipPart(decoded?.skip?.intro);
      const outro = normalizeAnimeKaiSkipPart(decoded?.skip?.outro);

      _activeAnimeKaiWatchBaseUrl = baseUrl;
      logAnimeKaiDebug("resolveAnimeKaiSource.success", {
        baseUrl,
        linkId: safeLinkId,
        embed_url: decoded.url,
        sourceCount: (media?.sources || []).length,
        trackCount: (media?.subtitles || []).length,
        download: media?.download || null,
        intro,
        outro,
      });
      return {
        base_url: baseUrl,
        embed_url: decoded.url,
        skip: {
          intro,
          outro,
        },
        sources: (media?.sources || [])
          .map((source) => normalizeAnimeKaiSourceEntry(source))
          .filter(Boolean),
        tracks: (media?.subtitles || [])
          .map((track) => normalizeAnimeKaiTrackEntry(track))
          .filter(Boolean),
        download: media?.download || null,
      };
    } catch (error) {
      logAnimeKaiDebug("resolveAnimeKaiSource.failure", {
        baseUrl,
        linkId: safeLinkId,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
  }

  logAnimeKaiDebug("resolveAnimeKaiSource.empty", {
    linkId: safeLinkId,
    preferredBaseUrl,
  });
  return null;
}

export async function searchAnimeKai(query, page = 1) {
  const normalizedQuery = normalizeTitleText(query);
  if (!normalizedQuery) return [];

  const safePage = Number.parseInt(page, 10) > 0 ? Number.parseInt(page, 10) : 1;
  const cacheKey = `${normalizedQuery.toLowerCase()}::${safePage}`;
  const cached = getCached(_searchCache, cacheKey, SEARCH_CACHE_TTL);
  if (cached) return cached;

  let baseUrl = null;
  try {
    baseUrl = await resolveAnimeKaiBaseUrl("search");
    const html = await fetchText(
      `${baseUrl}/browser?keyword=${encodeURIComponent(
        normalizedQuery.replace(/[\W_]+/g, "+"),
      )}&page=${safePage}`,
      {
        headers: buildHeaders(`${baseUrl}/`),
      },
    );
    const $ = cheerio.load(html);
    const results = [];

    $(".aitem").each((_, element) => {
      const card = $(element);
      const titleAnchor = card.find("a.title").first();
      const posterAnchor = card.find("a.poster").first();
      const anchor = posterAnchor.length ? posterAnchor : titleAnchor;
      const id = anchor.attr("href")?.replace("/watch/", "") || "";
      if (!id) return;

      const title =
        normalizeTitleText(titleAnchor.attr("title") || titleAnchor.text() || anchor.text() || id) ||
        id;

      results.push({
        id,
        title,
        url: `${baseUrl}${anchor.attr("href")}`,
        image: card.find("img").attr("data-src") || card.find("img").attr("src") || null,
        japaneseTitle: titleAnchor.attr("data-jp")?.trim() || null,
        type: card.find(".info").children().last().text().trim() || null,
        sub: parseInt(card.find(".info span.sub").text(), 10) || 0,
        dub: parseInt(card.find(".info span.dub").text(), 10) || 0,
      });
    });

    if (!results.length) {
      logAnimeKaiDebug("searchAnimeKai.empty", {
        query: normalizedQuery,
        page: safePage,
        baseUrl,
      });
    }

    return setCached(_searchCache, cacheKey, results);
  } catch (error) {
    logAnimeKaiDebug("searchAnimeKai.failure", {
      query: normalizedQuery,
      page: safePage,
      baseUrl,
      error: serializeError(error),
    });
    return [];
  }
}

export async function getAnimeKaiInfo(id) {
  const animeSlug = String(id || "").split("$")[0]?.trim();
  if (!animeSlug) return null;

  const cached = getCached(_infoCache, animeSlug, INFO_CACHE_TTL);
  if (cached) return cached;

  let baseUrl = null;
  try {
    baseUrl = await resolveAnimeKaiBaseUrl("watch");
    const html = await fetchText(`${baseUrl}/watch/${animeSlug}`, {
      headers: buildHeaders(`${baseUrl}/`),
    });
    const $ = cheerio.load(html);

    const info = {
      id: animeSlug,
      title: $(".entity-scroll > .title").text().trim() || animeSlug,
      japaneseTitle: $(".entity-scroll > .title").attr("data-jp")?.trim() || null,
      image: $("div.poster > div > img").attr("src") || null,
      description: $(".entity-scroll > .desc").text().trim() || "",
      type: $(".entity-scroll > .info").children().last().text().trim().toUpperCase() || null,
      url: `${baseUrl}/watch/${animeSlug}`,
      hasSub: $(".entity-scroll > .info > span.sub").length > 0,
      hasDub: $(".entity-scroll > .info > span.dub").length > 0,
      subOrDub: "sub",
      genres: [],
      status: $(".entity-scroll > .detail")
        .find("div:contains('Status') > span")
        .text()
        .trim() || null,
      season: $(".entity-scroll > .detail")
        .find("div:contains('Premiered') > span")
        .text()
        .trim() || null,
      duration: $(".entity-scroll > .detail")
        .find("div:contains('Duration') > span")
        .text()
        .trim() || null,
      malId: null,
      anilistId: null,
      totalEpisodes: 0,
      episodes: [],
    };

    info.subOrDub = info.hasSub && info.hasDub ? "both" : info.hasDub ? "dub" : "sub";

    $(".entity-scroll > .detail div").each((_, element) => {
      const text = $(element).text().trim();
      if (text.startsWith("Genres:")) {
        info.genres = text
          .replace("Genres:", "")
          .split(",")
          .map((genre) => genre.trim())
          .filter(Boolean);
      }
    });

    $(".entity-scroll > .detail div")
      .filter((_, element) => $(element).text().includes("Links:"))
      .find("a")
      .each((_, element) => {
        const href = $(element).attr("href") || "";
        if (href.includes("myanimelist")) {
          info.malId = href.match(/anime\/(\d+)/)?.[1] || null;
        }
        if (href.includes("anilist")) {
          info.anilistId = href.match(/anime\/(\d+)/)?.[1] || null;
        }
      });

    const aniId = $(".rate-box#anime-rating").attr("data-id");
    if (!aniId) {
      return setCached(_infoCache, animeSlug, info);
    }

    const episodesToken = await generateAnimeKaiToken(aniId);
    const episodeData = await fetchJson(
      `${baseUrl}/ajax/episodes/list?ani_id=${aniId}&_=${episodesToken}`,
      {
        headers: {
          ...buildHeaders(`${baseUrl}/watch/${animeSlug}`),
          "X-Requested-With": "XMLHttpRequest",
        },
      },
    );

    const episodeHtml = episodeData?.result;
    if (typeof episodeHtml === "string") {
      const $$ = cheerio.load(episodeHtml);
      const subCount = parseInt($(".entity-scroll > .info > span.sub").text(), 10) || 0;
      const dubCount = parseInt($(".entity-scroll > .info > span.dub").text(), 10) || 0;

      $$("div.eplist > ul > li > a").each((_, element) => {
        const numberText = $$(element).attr("num") || "";
        const episodeToken = $$(element).attr("token") || "";
        const number = parseInt(numberText, 10);
        if (!Number.isFinite(number) || !episodeToken) return;

        info.episodes.push({
          id: `${animeSlug}$ep=${numberText}$token=${episodeToken}`,
          number,
          title: $$(element).children("span").text().trim() || `Episode ${number}`,
          isFiller: $$(element).hasClass("filler"),
          isSubbed: number <= subCount,
          isDubbed: number <= dubCount,
          url: `${baseUrl}/watch/${animeSlug}${$$(element).attr("href")}ep=${numberText}`,
        });
      });

      info.totalEpisodes = info.episodes.length;
    }

    if (aniId && !info.episodes.length) {
      logAnimeKaiDebug("getAnimeKaiInfo.empty", {
        animeSlug,
        baseUrl,
        aniId,
        title: info.title,
      });
    }

    return setCached(_infoCache, animeSlug, info);
  } catch (error) {
    logAnimeKaiDebug("getAnimeKaiInfo.failure", {
      animeSlug,
      baseUrl,
      error: serializeError(error),
    });
    return null;
  }
}

export async function findAnimeKaiInfoByTitles(titles = [], anilistId = null) {
  const queries = buildTitleVariants(titles).slice(0, 4);
  if (!queries.length) {
    logAnimeKaiDebug("findAnimeKaiInfoByTitles.empty", {
      reason: "no queries",
      titles,
      anilistId,
    });
    return null;
  }

  const candidates = new Map();

  for (const query of queries) {
    const results = await searchAnimeKai(query, 1);
    for (const result of results.slice(0, 8)) {
      const score = Math.max(
        scoreTitle(query, result?.title),
        scoreTitle(query, result?.japaneseTitle),
      );
      if (score <= 0) continue;

      const existing = candidates.get(result.id);
      if (!existing || score > existing.score) {
        candidates.set(result.id, {
          ...result,
          score,
        });
      }
    }
  }

  const topCandidates = [...candidates.values()]
    .sort((left, right) => right.score - left.score)
    .slice(0, 6);

  if (!topCandidates.length) {
    logAnimeKaiDebug("findAnimeKaiInfoByTitles.empty", {
      reason: "no candidates",
      queries,
      anilistId,
    });
    return null;
  }

  let bestFallback = null;
  let bestFallbackScore = 0;

  for (const candidate of topCandidates) {
    const info = await getAnimeKaiInfo(candidate.id);
    if (!info) continue;

    if (anilistId && String(info.anilistId || "") === String(anilistId)) {
      return info;
    }

    const infoScore = Math.max(
      candidate.score,
      ...queries.map((query) =>
        Math.max(scoreTitle(query, info.title), scoreTitle(query, info.japaneseTitle)),
      ),
    );

    if (!bestFallback || infoScore > bestFallbackScore) {
      bestFallback = info;
      bestFallbackScore = infoScore;
    }
  }

  if (bestFallbackScore >= 350) {
    logAnimeKaiDebug("findAnimeKaiInfoByTitles.selected", {
      anilistId,
      score: bestFallbackScore,
      id: bestFallback?.id || null,
      title: bestFallback?.title || null,
    });
    return bestFallback;
  }

  logAnimeKaiDebug("findAnimeKaiInfoByTitles.empty", {
    reason: "low score",
    anilistId,
    bestFallbackScore,
    topCandidates: topCandidates.map((candidate) => ({
      id: candidate.id,
      title: candidate.title,
      score: candidate.score,
    })),
  });
  return null;
}

export async function fetchAnimeKaiStreams(
  episodeId,
  type = "softsub",
) {
  const cacheKey = `${episodeId}::${type}`;
  const cached = getCached(_streamCache, cacheKey, STREAM_CACHE_TTL);
  if (cached) {
    logAnimeKaiDebug("fetchAnimeKaiStreams.cacheHit", {
      episodeId,
      type,
      resultCount: cached?.results?.length || 0,
    });
    return cached;
  }

  try {
    const token = extractAnimeKaiEpisodeToken(episodeId);
    if (!token) {
      logAnimeKaiDebug("fetchAnimeKaiStreams.empty", {
        episodeId,
        type,
        reason: "missing token",
      });
      return { isDub: false, results: [] };
    }

    const serverInfo = await fetchAnimeKaiServers(token);
    const isDubRequest = type === "dub";
    const targetGroups = getAnimeKaiTargetGroups(type);
    logAnimeKaiDebug("fetchAnimeKaiStreams.serverInfo", {
      episodeId,
      type,
      base_url: serverInfo?.base_url || null,
      targetGroups,
      counts: {
        sub: serverInfo?.servers?.sub?.length || 0,
        softsub: serverInfo?.servers?.softsub?.length || 0,
        dub: serverInfo?.servers?.dub?.length || 0,
      },
    });

    const results = [];
    const seen = new Set();
    let intro = null;
    let outro = null;

    for (const group of targetGroups) {
      const items = serverInfo?.servers?.[group.id] || [];
      for (const item of items) {
        const linkId = item?.link_id || null;
        if (!linkId || seen.has(linkId)) continue;
        seen.add(linkId);

        const resolved = await resolveAnimeKaiSource(linkId, serverInfo?.base_url || null);
        if (!resolved?.sources?.length) continue;

        if (!intro && resolved?.skip?.intro) {
          intro = resolved.skip.intro;
        }
        if (!outro && resolved?.skip?.outro) {
          outro = resolved.skip.outro;
        }

        results.push({
          name: `${item?.name || "Server"}${
            group.label === "dub"
              ? " (Dub)"
              : group.label === "softsub"
                ? " (SoftSub)"
                : " (HardSub)"
          }`,
          server_id: item?.server_id || null,
          episode_id: item?.episode_id || null,
          link_id: linkId,
          iframe: resolved.embed_url || null,
          embed_url: resolved.embed_url || null,
          sources: (resolved.sources || [])
            .map((source) => normalizeAnimeKaiSourceEntry(source))
            .filter(Boolean),
          tracks: (resolved.tracks || [])
            .map((track) => normalizeAnimeKaiTrackEntry(track, group.subtitleType))
            .filter(Boolean),
          subtitles: (resolved.tracks || [])
            .map((track) => normalizeAnimeKaiTrackEntry(track, group.subtitleType))
            .filter((track) => track?.kind !== "thumbnails"),
          thumbnails: (resolved.tracks || [])
            .map((track) => normalizeAnimeKaiTrackEntry(track, group.subtitleType))
            .filter((track) => track?.kind === "thumbnails"),
          download: resolved.download || null,
        });
      }
    }

    const normalized = {
      isDub: isDubRequest,
      results,
      intro,
      outro,
    };
    if (!results.length) {
      logAnimeKaiDebug("fetchAnimeKaiStreams.empty", {
        episodeId,
        type,
        baseUrl: serverInfo?.base_url || null,
        targetGroups,
      });
    }
    logAnimeKaiDebug("fetchAnimeKaiStreams.result", {
      episodeId,
      type,
      resultCount: results.length,
      intro,
      outro,
      linkIds: results.map((entry) => entry.link_id).filter(Boolean),
    });
    return setCached(_streamCache, cacheKey, normalized);
  } catch (error) {
    logAnimeKaiDebug("fetchAnimeKaiStreams.failure", {
      episodeId,
      type,
      error: error instanceof Error ? error.message : String(error),
    });
    return { isDub: type === "dub", results: [] };
  }
}
