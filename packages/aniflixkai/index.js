import { parse } from "node-html-parser";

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

const ANIMEKAI_DECODER_API = String(
  process.env.ANIMEKAI_DECODER_API || "https://enc-dec.app/api",
).replace(/\/$/, "");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const FETCH_TIMEOUT_MS = Number.parseInt(
  process.env.ANIMEKAI_FETCH_TIMEOUT_MS || "8000",
  10,
);
const SEARCH_CACHE_TTL = 15 * 60 * 1000;
const INFO_CACHE_TTL = 60 * 60 * 1000;
const PROVIDER_CACHE_TTL = 60 * 60 * 1000;
const SERVER_CACHE_TTL = 5 * 60 * 1000;
const SOURCE_CACHE_TTL = 12 * 60 * 60 * 1000;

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
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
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
  const qWords = new Set(q.split(" ").filter((word) => word.length > 2));
  const cWords = c.split(" ").filter((word) => word.length > 2);
  if (!qWords.size || !cWords.length) return 0;
  const overlap = cWords.filter((word) => qWords.has(word)).length;
  const overlapRatio = overlap / Math.max(qWords.size, cWords.length);
  if (overlapRatio >= 0.5) return 200 + Math.round(overlapRatio * 250);
  return 0;
}

function extractEpisodeToken(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const tokenMatch = raw.match(/(?:^|[$?&])token=([^$&#]+)/i);
  return tokenMatch?.[1] || raw;
}

function normalizeSkipPart(value) {
  if (Array.isArray(value)) {
    const start = Number(value[0]);
    const end = Number(value[1]);
    if (Number.isFinite(start) && Number.isFinite(end)) {
      return { start, end };
    }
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

function normalizeSourceEntry(source) {
  const file = source?.file || source?.url || null;
  if (!file) return null;

  return {
    file,
    url: file,
    type:
      source?.type ||
      (/\.m3u8($|\?)/i.test(String(file)) ? "hls" : "auto"),
    quality: source?.quality || source?.label || "default",
    isM3U8:
      source?.isM3U8 === true ||
      /\.m3u8($|\?)/i.test(String(file)),
  };
}

function normalizeTrackEntry(track) {
  const file = track?.file || track?.url || null;
  if (!file) return null;

  return {
    kind: track?.kind || "subtitles",
    file,
    url: file,
    label: track?.label || track?.lang || null,
    lang: track?.label || track?.lang || null,
    default: Boolean(track?.default),
  };
}

function buildHeaders(referer = `${ANIMEKAI_BASE_CANDIDATES[0] || "https://animekai.fi"}/`) {
  return {
    "User-Agent": USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
    Referer: referer,
  };
}

async function fetchJson(url, init = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      ...init,
      signal: init?.signal || controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${url}`);
    }
    return response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchText(url, init = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      ...init,
      signal: init?.signal || controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${url}`);
    }
    return response.text();
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchAniListTitles(id) {
  const numericId = Number.parseInt(String(id || ""), 10);
  if (!Number.isFinite(numericId)) return [];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  const queryBody = JSON.stringify({
    query: `
      query ($id: Int) {
        Media(id: $id, type: ANIME) {
          title {
            romaji
            english
            native
          }
        }
      }
    `,
    variables: { id: numericId },
  });

  try {
    let response = null;
    let fetchError = null;

    try {
      response = await fetch("https://graphql.anilist.co", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: queryBody,
      });
    } catch (error) {
      fetchError = error;
    }

    const gotBlocked = response && (response.status === 403 || response.status === 401 || response.status === 503);
    const gotNetworkError = !response && fetchError;

    if (gotBlocked || gotNetworkError) {
      const proxies = [
        "https://api.cors.lol/?url=https%3A%2F%2Fgraphql.anilist.co",
        "https://proxy.corsfix.com/?https://graphql.anilist.co"
      ];

      for (const proxyUrl of proxies) {
        try {
          const proxyResponse = await fetch(proxyUrl, {
            method: "POST",
            cache: "no-store",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              Origin: "https://graphql.anilist.co",
            },
            body: queryBody,
          });
          if (proxyResponse.ok) {
            const text = await proxyResponse.text();
            if (proxyResponse.status === 403) {
              const lowerText = text.toLowerCase();
              if (
                lowerText.includes("corsproxy") || 
                lowerText.includes("cors.lol") || 
                lowerText.includes("corsfix") || 
                lowerText.includes("pricing") || 
                lowerText.includes("upgrade") ||
                lowerText.includes("server-side request")
              ) {
                continue;
              }
            }
            response = new Response(text, {
              status: proxyResponse.status,
              headers: proxyResponse.headers,
            });
            fetchError = null;
            break;
          }
        } catch (proxyError) {
          console.error("[Aniflixkai] Proxy fallback failed:", proxyError.message);
        }
      }
    }

    if (fetchError) throw fetchError;
    if (!response.ok) {
      throw new Error(`AniList request failed: ${response.status}`);
    }

    const payload = await response.json();
    const title = payload?.data?.Media?.title;
    return [title?.english, title?.romaji, title?.native].filter(Boolean);
  } finally {
    clearTimeout(timeoutId);
  }
}

export class AnimeKai {
  constructor() {
    this.searchCache = new Map();
    this.infoCache = new Map();
    this.providerCache = new Map();
    this.serverCache = new Map();
    this.sourceCache = new Map();
    this.activeSearchBaseUrl = null;
    this.activeWatchBaseUrl = null;
  }

  async checkDomains() {
    return this.resolveBaseUrl("watch");
  }

  async getInfoByProviderId(provider, id) {
    const normalizedProvider = String(provider || "").trim().toLowerCase();
    const normalizedId = String(id || "").trim();
    const cacheKey = `${normalizedProvider}:${normalizedId}`;
    const cached = getCached(this.providerCache, cacheKey, PROVIDER_CACHE_TTL);
    if (cached) return cached;

    if (!normalizedId) return null;
    if (normalizedProvider !== "anilist") {
      throw new Error(`Unsupported provider: ${normalizedProvider}`);
    }

    const titles = await fetchAniListTitles(normalizedId);
    if (!titles.length) return null;

    const info = await this.findInfoByTitles(titles, normalizedId);
    if (!info) return null;

    const payload = {
      mapped_slug: info.id || null,
      matched_title: info.title || titles[0] || null,
      original_title: titles[0] || info.title || null,
      original_provider: normalizedProvider,
      original_id: normalizedId,
      info: {
        ani_id: info.aniId || info.id || null,
        title: info.title || null,
        japanese_title: info.japaneseTitle || null,
        description: info.description || "",
        sub_episodes: String(info.totalEpisodes || info.episodes?.length || 0),
      },
      episodes: (info.episodes || []).map((episode) => ({
        number: String(episode.number),
        slug: String(episode.number),
        title: episode.title || `Episode ${episode.number}`,
        token: extractEpisodeToken(episode.id),
        has_sub: episode.isSubbed !== false,
        has_dub: episode.isDubbed === true,
      })),
    };

    return setCached(this.providerCache, cacheKey, payload);
  }

  async fetchServers(epToken) {
    const token = extractEpisodeToken(epToken);
    if (!token) {
      return {
        base_url: null,
        watching: "",
        servers: { sub: [], softsub: [], dub: [] },
      };
    }

    const cached = getCached(this.serverCache, token, SERVER_CACHE_TTL);
    if (cached) return cached;

    for (const baseUrl of this.getOrderedCandidates("watch")) {
      try {
        console.log(`[Anikai] Fetching server list from: ${baseUrl}/ajax/links/list?token=[REDACTED]`);
        const ajaxToken = await this.generateToken(token);
        const serverData = await fetchJson(
          `${baseUrl}/ajax/links/list?token=${token}&_=${ajaxToken}`,
          {
            headers: {
              ...buildHeaders(`${baseUrl}/`),
              "X-Requested-With": "XMLHttpRequest",
            },
          },
        );

        if (typeof serverData?.result !== "string") continue;

        const root = parse(serverData.result);
        const grouped = {
          sub: [],
          softsub: [],
          dub: [],
        };

        root.querySelectorAll(".server-items.lang-group").forEach((groupElement) => {
          const groupId = String(groupElement.getAttribute("data-id") || "").trim().toLowerCase();
          if (!Object.prototype.hasOwnProperty.call(grouped, groupId)) return;

          groupElement.querySelectorAll(".server").forEach((item) => {
            const linkId = item.getAttribute("data-lid") || "";
            if (!linkId) return;

            const serverId = item.getAttribute("data-sid") || "";
            const episodeId =
              item.getAttribute("data-eid") ||
              item.getAttribute("data-episode-id") ||
              groupElement.getAttribute("data-eid") ||
              groupElement.getAttribute("data-episode-id") ||
              null;

            grouped[groupId].push({
              name: normalizeTitleText(item.textContent) || null,
              server_id: serverId || null,
              episode_id: episodeId || null,
              link_id: linkId,
            });
          });
        });

        const dedupeAndNumber = (items = []) => {
          const seen = new Set();
          const numbered = [];
          for (const item of items) {
            const linkId = item?.link_id || null;
            if (!linkId || seen.has(linkId)) continue;
            seen.add(linkId);
            numbered.push({
              ...item,
              name: `Server ${numbered.length + 1}`,
              upstream_name: item?.name || null,
            });
            if (numbered.length >= 2) break;
          }
          return numbered;
        };

        const normalized = {
          base_url: baseUrl,
          watching: normalizeTitleText(root.querySelector(".server-note p")?.textContent || ""),
          servers: {
            sub: dedupeAndNumber(grouped.sub || []),
            softsub: dedupeAndNumber(grouped.softsub || []),
            dub: dedupeAndNumber(grouped.dub || []),
          },
        };

        const totalServers =
          (normalized.servers.sub?.length || 0) +
          (normalized.servers.softsub?.length || 0) +
          (normalized.servers.dub?.length || 0);
        if (totalServers <= 0) continue;

        this.activeWatchBaseUrl = baseUrl;
        return setCached(this.serverCache, token, normalized);
      } catch {
        continue;
      }
    }

    return {
      base_url: null,
      watching: "",
      servers: { sub: [], softsub: [], dub: [] },
    };
  }

  async resolveSource(linkId) {
    const safeLinkId = String(linkId || "").trim();
    if (!safeLinkId) return null;

    const cached = getCached(this.sourceCache, safeLinkId, SOURCE_CACHE_TTL);
    if (cached) return cached;

    for (const baseUrl of this.getOrderedCandidates("watch")) {
      try {
        console.log(`[Anikai] Resolving source from: ${baseUrl}/ajax/links/view?id=${safeLinkId}`);
        const viewToken = await this.generateToken(safeLinkId);
        const viewData = await fetchJson(
          `${baseUrl}/ajax/links/view?id=${safeLinkId}&_=${viewToken}`,
          {
            headers: {
              ...buildHeaders(`${baseUrl}/`),
              "X-Requested-With": "XMLHttpRequest",
            },
          },
        );

        const decoded = await this.decodeIframePayload(viewData?.result);
        if (!decoded?.url) continue;

        const media = await this.extractMedia(decoded.url);
        const normalized = {
          base_url: baseUrl,
          embed_url: media?.embedUrl || decoded.url,
          skip: {
            intro: normalizeSkipPart(decoded?.skip?.intro),
            outro: normalizeSkipPart(decoded?.skip?.outro),
          },
          sources: (media?.sources || []).map(normalizeSourceEntry).filter(Boolean),
          tracks: (media?.tracks || []).map(normalizeTrackEntry).filter(Boolean),
          download: media?.download || null,
        };

        if (!normalized.sources.length) continue;

        this.activeWatchBaseUrl = baseUrl;
        return setCached(this.sourceCache, safeLinkId, normalized);
      } catch {
        continue;
      }
    }

    return null;
  }

  async findInfoByTitles(titles = [], expectedAnilistId = null) {
    const queries = buildTitleVariants(titles).slice(0, 4);
    if (!queries.length) return null;

    const candidates = new Map();
    for (const query of queries) {
      const results = await this.searchAnime(query, 1);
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

    let bestFallback = null;
    let bestFallbackScore = 0;

    for (const candidate of topCandidates) {
      const info = await this.getAnimeInfo(candidate.id);
      if (!info) continue;

      if (expectedAnilistId && String(info.anilistId || "") === String(expectedAnilistId)) {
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

    return bestFallbackScore >= 350 ? bestFallback : null;
  }

  async searchAnime(query, page = 1) {
    const normalizedQuery = normalizeTitleText(query);
    if (!normalizedQuery) return [];

    const safePage = Number.parseInt(page, 10) > 0 ? Number.parseInt(page, 10) : 1;
    const cacheKey = `${normalizedQuery.toLowerCase()}::${safePage}`;
    const cached = getCached(this.searchCache, cacheKey, SEARCH_CACHE_TTL);
    if (cached) return cached;

    const baseUrl = await this.resolveBaseUrl("search");
    const html = await fetchText(
      `${baseUrl}/browser?keyword=${encodeURIComponent(
        normalizedQuery.replace(/[\W_]+/g, "+"),
      )}&page=${safePage}`,
      {
        headers: buildHeaders(`${baseUrl}/`),
      },
    );

    const root = parse(html);
    const results = [];

    root.querySelectorAll(".aitem").forEach((element) => {
      const card = element;
      const titleAnchor = card.querySelector("a.title");
      const posterAnchor = card.querySelector("a.poster");
      const anchor = posterAnchor || titleAnchor;
      if (!anchor) return;
      
      const slug = anchor.getAttribute("href")?.replace("/watch/", "") || "";
      if (!slug) return;

      results.push({
        id: slug,
        title:
          normalizeTitleText(titleAnchor?.getAttribute("title") || titleAnchor?.textContent || anchor.textContent || slug) ||
          slug,
        japaneseTitle: titleAnchor?.getAttribute("data-jp")?.trim() || null,
      });
    });

    return setCached(this.searchCache, cacheKey, results);
  }

  async getAnimeInfo(slug) {
    const animeSlug = String(slug || "").split("$")[0]?.trim();
    if (!animeSlug) return null;

    const cached = getCached(this.infoCache, animeSlug, INFO_CACHE_TTL);
    if (cached) return cached;

    const baseUrl = await this.resolveBaseUrl("watch");
    const html = await fetchText(`${baseUrl}/watch/${animeSlug}`, {
      headers: buildHeaders(`${baseUrl}/`),
    });
    const root = parse(html);

    const info = {
      id: animeSlug,
      aniId: root.querySelector(".rate-box#anime-rating")?.getAttribute("data-id") || null,
      title: root.querySelector(".entity-scroll > .title")?.textContent?.trim() || animeSlug,
      japaneseTitle: root.querySelector(".entity-scroll > .title")?.getAttribute("data-jp")?.trim() || null,
      description: root.querySelector(".entity-scroll > .desc")?.textContent?.trim() || "",
      anilistId: null,
      episodes: [],
      totalEpisodes: 0,
    };

    root.querySelectorAll(".entity-scroll > .detail div")
      .filter((element) => element.textContent.includes("Links:"))
      .forEach((element) => {
        element.querySelectorAll("a").forEach((a) => {
          const href = a.getAttribute("href") || "";
          if (href.includes("anilist")) {
            info.anilistId = href.match(/anime\/(\d+)/)?.[1] || null;
          }
        });
      });

    if (!info.aniId) {
      return setCached(this.infoCache, animeSlug, info);
    }

    const episodesToken = await this.generateToken(info.aniId);
    const episodeData = await fetchJson(
      `${baseUrl}/ajax/episodes/list?ani_id=${info.aniId}&_=${episodesToken}`,
      {
        headers: {
          ...buildHeaders(`${baseUrl}/watch/${animeSlug}`),
          "X-Requested-With": "XMLHttpRequest",
        },
      },
    );

    if (typeof episodeData?.result === "string") {
      const episodeRoot = parse(episodeData.result);
      const subCountText = root.querySelector(".entity-scroll > .info > span.sub")?.textContent || "0";
      const dubCountText = root.querySelector(".entity-scroll > .info > span.dub")?.textContent || "0";
      const subCount = parseInt(subCountText, 10) || 0;
      const dubCount = parseInt(dubCountText, 10) || 0;

      episodeRoot.querySelectorAll("div.eplist > ul > li > a").forEach((element) => {
        const numberText = element.getAttribute("num") || "";
        const episodeToken = element.getAttribute("token") || "";
        const number = parseInt(numberText, 10);
        if (!Number.isFinite(number) || !episodeToken) return;

        info.episodes.push({
          id: `${animeSlug}$ep=${numberText}$token=${episodeToken}`,
          number,
          title: element.querySelector("span")?.textContent?.trim() || `Episode ${number}`,
          isSubbed: number <= subCount,
          isDubbed: number <= dubCount,
        });
      });
    }

    info.totalEpisodes = info.episodes.length;
    return setCached(this.infoCache, animeSlug, info);
  }

  async resolveBaseUrl(mode = "watch") {
    if (mode === "search" && this.activeSearchBaseUrl) return this.activeSearchBaseUrl;
    if (mode === "watch" && this.activeWatchBaseUrl) return this.activeWatchBaseUrl;

    for (const candidate of ANIMEKAI_BASE_CANDIDATES) {
      if (await this.probeBaseUrl(candidate, mode)) {
        if (mode === "search") {
          this.activeSearchBaseUrl = candidate;
        } else {
          this.activeWatchBaseUrl = candidate;
        }
        return candidate;
      }
    }

    const fallback =
      ANIMEKAI_BASE_CANDIDATES.find((candidate) => candidate.includes("animekai.fi")) ||
      ANIMEKAI_BASE_CANDIDATES[0] ||
      "https://animekai.fi";

    if (mode === "search") {
      this.activeSearchBaseUrl = fallback;
    } else {
      this.activeWatchBaseUrl = fallback;
    }
    return fallback;
  }

  getOrderedCandidates(mode = "watch") {
    const activeBaseUrl = mode === "search" ? this.activeSearchBaseUrl : this.activeWatchBaseUrl;
    const ordered = [];

    for (const candidate of [activeBaseUrl, ...ANIMEKAI_BASE_CANDIDATES]) {
      const normalizedCandidate = String(candidate || "").trim();
      if (!normalizedCandidate || ordered.includes(normalizedCandidate)) continue;
      ordered.push(normalizedCandidate);
    }

    return ordered;
  }

  async probeBaseUrl(candidate, mode = "watch") {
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

  async generateToken(value) {
    const data = await fetchJson(
      `${ANIMEKAI_DECODER_API}/enc-kai?text=${encodeURIComponent(String(value || ""))}`,
    );
    return data?.result || "";
  }

  async decodeIframePayload(value) {
    const data = await fetchJson(`${ANIMEKAI_DECODER_API}/dec-kai`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: value }),
    });
    return data?.result || null;
  }

  async decodeMediaPayload(value) {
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

  async extractMedia(videoUrl) {
    const rawUrl = String(videoUrl || "").trim();
    if (!rawUrl) return null;

    let embedUrl = rawUrl;
    if (rawUrl.includes("/iframe/")) {
      const iframeHtml = await fetchText(rawUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Referer: rawUrl,
        },
      });
      const iframeMatch = iframeHtml.match(/<iframe[^>]+src="([^"]+)"/i);
      if (iframeMatch?.[1]) {
        embedUrl = iframeMatch[1];
      }
    }

    const mediaUrl = embedUrl.replace("/e/", "/media/");
    if (!mediaUrl || mediaUrl === embedUrl) return null;

    const data = await fetchJson(mediaUrl, {
      headers: {
        "User-Agent": USER_AGENT,
      },
    });
    const decoded = await this.decodeMediaPayload(data?.result);
    if (!decoded) return null;

    return {
      embedUrl,
      sources: decoded.sources || [],
      tracks: decoded.tracks || [],
      download: decoded.download || null,
    };
  }
}

export default AnimeKai;
