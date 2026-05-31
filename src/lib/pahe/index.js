const DEFAULT_PAHE_DOMAINS = [
  "https://animepahe.pw",
  "https://animepahe.si",
  "https://animepahe.org",
];

const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

const MIDDLE_DOT = "\u00B7";

const seriesPageCache = new Map();
const idsCache = new Map();
const paheWinCache = new Map();

function normalizeBaseUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withProtocol.replace(/\/+$/, "");
}

function parseDomainList(value) {
  if (!value) return [];
  return String(value)
    .split(/[,\n\r]+/)
    .map((entry) => normalizeBaseUrl(entry))
    .filter(Boolean);
}

export function getPaheDomains() {
  // Hardcoded to only working domains to bypass any .env caching issues
  return ["https://animepahe.ru", "https://animepahe.pw", "https://animepahe.org"];
}

function getPrimaryPaheDomain() {
  return getPaheDomains()[0] || DEFAULT_PAHE_DOMAINS[0];
}

function createDdosGuardCookie() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `__ddg2_=${crypto.randomUUID().replace(/-/g, "")}`;
  }

  return `__ddg2_=${Math.random().toString(36).slice(2, 14)}`;
}

function buildJsonHeaders(animeSession = null, userAgent = DEFAULT_USER_AGENT, cookie = null) {
  return {
    Accept: "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "en-US,en;q=0.9",
    Cookie: cookie || createDdosGuardCookie(),
    DNT: "1",
    Referer: animeSession
      ? `${getPrimaryPaheDomain()}/anime/${animeSession}`
      : getPrimaryPaheDomain(),
    "User-Agent": userAgent,
    "X-Requested-With": "XMLHttpRequest",
  };
}

function buildHtmlHeaders(animeSession = null, userAgent = DEFAULT_USER_AGENT, cookie = null) {
  return {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    Cookie: cookie || createDdosGuardCookie(),
    Referer: animeSession
      ? `${getPrimaryPaheDomain()}/anime/${animeSession}`
      : getPrimaryPaheDomain(),
    "User-Agent": userAgent,
  };
}

async function fetchWithTimeout(url, init = {}, timeout = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, {
      cache: "no-store",
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPaheJson(path, { animeSession = null, userAgent = DEFAULT_USER_AGENT, timeout = 10000 } = {}) {
  for (const base of getPaheDomains()) {
    try {
      let targetUrl = `${base}${path}`;
      if (process.env.PAHE_PROXY_URL) {
        targetUrl = `${process.env.PAHE_PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`;
      }

      let cookie = createDdosGuardCookie();
      let response = await fetchWithTimeout(
        targetUrl,
        {
          headers: buildJsonHeaders(animeSession, userAgent, cookie),
        },
        timeout,
      );

      if (response.status === 403 || response.status === 429) {
        let newCookieStr = cookie + "; ";
        const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
        if (setCookies.length > 0) {
          for (const c of setCookies) {
            newCookieStr += c.split(";")[0] + "; ";
          }
        } else {
          const setCookieStr = response.headers.get("set-cookie") || "";
          const ddgMatches = setCookieStr.match(/__ddg[a-zA-Z0-9_]*=[^;]+/g) || [];
          for (const m of ddgMatches) {
            newCookieStr += m + "; ";
          }
        }

        response = await fetchWithTimeout(
          targetUrl,
          {
            headers: buildJsonHeaders(animeSession, userAgent, newCookieStr),
          },
          timeout,
        );
      }

      if (!response.ok) {
        console.error(`[AnimePahe] JSON_ERROR: ${response.status} ${response.statusText} | URL: ${base}${path}`);
        continue;
      }

      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch (e) {
        console.error(`[AnimePahe] JSON_PARSE_ERROR: ${e.message} | URL: ${base}${path}`);
        continue;
      }
    } catch (e) {
      console.error(`[AnimePahe] FETCH_FATAL: ${e.message} | URL: ${base}${path}`);
      continue;
    }
  }

  return null;
}

async function fetchPaheHtml(path, { animeSession = null, userAgent = DEFAULT_USER_AGENT, timeout = 10000 } = {}) {
  for (const base of getPaheDomains()) {
    try {
      let targetUrl = `${base}${path}`;
      if (process.env.PAHE_PROXY_URL) {
        targetUrl = `${process.env.PAHE_PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`;
      }

      let cookie = createDdosGuardCookie();
      let response = await fetchWithTimeout(
        targetUrl,
        {
          headers: buildHtmlHeaders(animeSession, userAgent, cookie),
        },
        timeout,
      );

      if (response.status === 403 || response.status === 429) {
        let newCookieStr = cookie + "; ";
        const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
        if (setCookies.length > 0) {
          for (const c of setCookies) {
            newCookieStr += c.split(";")[0] + "; ";
          }
        } else {
          const setCookieStr = response.headers.get("set-cookie") || "";
          const ddgMatches = setCookieStr.match(/__ddg[a-zA-Z0-9_]*=[^;]+/g) || [];
          for (const m of ddgMatches) {
            newCookieStr += m + "; ";
          }
        }

        response = await fetchWithTimeout(
          targetUrl,
          {
            headers: buildHtmlHeaders(animeSession, userAgent, newCookieStr),
          },
          timeout,
        );
      }

      if (!response.ok) {
        console.error(`[AnimePahe] HTML_ERROR: ${response.status} ${response.statusText} | URL: ${base}${path}`);
        continue;
      }

      const html = await response.text();
      if (!html) {
        console.error(`[AnimePahe] EMPTY_HTML | URL: ${base}${path}`);
        continue;
      }

      return { html, baseUrl: base };
    } catch (e) {
      console.error(`[AnimePahe] HTML_FATAL: ${e.message} | URL: ${base}${path}`);
      continue;
    }
  }

  return null;
}

function mapPagination(raw) {
  return {
    total: raw?.total ?? 0,
    perPage: raw?.per_page ?? raw?.perPage ?? 0,
    currentPage: raw?.current_page ?? raw?.currentPage ?? 1,
    lastPage: raw?.last_page ?? raw?.lastPage ?? 1,
    nextPageUrl: raw?.next_page_url ?? raw?.nextPageUrl ?? null,
    from: raw?.from ?? null,
    to: raw?.to ?? null,
  };
}

export async function searchPahe(query, options = {}) {
  if (!query) {
    return { paginationInfo: mapPagination(null), data: [] };
  }

  const raw = await fetchPaheJson(`/api?m=search&q=${encodeURIComponent(query)}`, options);
  if (!raw) {
    return { paginationInfo: mapPagination(null), data: [] };
  }

  return {
    paginationInfo: mapPagination(raw),
    data: (raw.data || []).map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      type: item.type,
      episodes: item.episodes,
      score: item.score,
      year: item.year,
      season: item.season,
      poster: item.poster,
      session: item.session,
      link: `${getPrimaryPaheDomain()}/anime/${item.session}`,
    })),
  };
}

export async function fetchPaheAiringPage(page = 1, options = {}) {
  const raw = await fetchPaheJson(`/api?m=airing&page=${encodeURIComponent(page)}`, options);
  if (!raw) {
    return { paginationInfo: mapPagination(null), data: [] };
  }

  return {
    paginationInfo: mapPagination(raw),
    data: (raw.data || []).map((item) => ({
      id: item.id,
      anime_id: item.anime_id,
      title: item.anime_title,
      episode: item.episode,
      episode2: item.episode2 ?? null,
      edition: item.edition || null,
      fansub: item.fansub,
      image: item.snapshot,
      snapshot: item.snapshot,
      disc: item.disc || null,
      session: item.session,
      anime_session: item.anime_session,
      link: `${getPrimaryPaheDomain()}/anime/${item.anime_session}`,
      filler: item.filler === 1 ? true : null,
      created_at: item.created_at,
      completed: item.completed,
    })),
  };
}

export async function fetchPaheReleasePage(
  animeSession,
  page = 1,
  { sort = "episode_asc", episodeSession = null, ...options } = {},
) {
  if (!animeSession) {
    return { paginationInfo: mapPagination(null), data: [] };
  }

  let path = `/api?m=release&id=${encodeURIComponent(animeSession)}&sort=${encodeURIComponent(sort)}&page=${encodeURIComponent(page)}`;
  if (episodeSession) {
    path += `&session=${encodeURIComponent(episodeSession)}`;
  }

  const raw = await fetchPaheJson(path, {
    animeSession,
    ...options,
  });
  if (!raw) {
    return { paginationInfo: mapPagination(null), data: [] };
  }

  return {
    paginationInfo: mapPagination(raw),
    data: (raw.data || []).map((item) => ({
      id: item.id,
      anime_id: item.anime_id,
      episode: item.episode,
      episode2: item.episode2 ?? null,
      edition: item.edition || null,
      title: item.title || null,
      snapshot: item.snapshot,
      disc: item.disc || null,
      audio: item.audio,
      duration: item.duration,
      session: item.session,
      link: `${getPrimaryPaheDomain()}/play/${animeSession}/${item.session}`,
      filler: item.filler === 1 ? true : null,
      created_at: item.created_at,
    })),
  };
}

const PAHE_RELEASES_PER_PAGE = 30;

function parsePositiveInt(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function findReleaseEpisode(data, episodeNumber) {
  const target = parsePositiveInt(episodeNumber);
  if (!target || !Array.isArray(data?.data)) return null;

  return (
    data.data.find((item) => {
      const primary = parsePositiveInt(item?.episode);
      const secondary = parsePositiveInt(item?.episode2);
      return primary === target || secondary === target;
    }) || null
  );
}

async function resolvePaheEpisodeSessionByNumber(animeSession, episodeNumber, options = {}) {
  const target = parsePositiveInt(episodeNumber);
  if (!animeSession || !target) return null;

  const page = Math.max(1, Math.ceil(target / PAHE_RELEASES_PER_PAGE));
  const candidates = [page, page - 1, page + 1]
    .filter((value, index, arr) => value > 0 && arr.indexOf(value) === index);

  for (const candidatePage of candidates) {
    const data = await fetchPaheReleasePage(animeSession, candidatePage, {
      timeout: 6500,
      ...options,
    });
    const match = findReleaseEpisode(data, target);
    if (match?.session) return match.session;
  }

  return null;
}

export function buildPaheEpisodeLink(animeSession, episodeSession, episodeNumber = null) {
  if (!animeSession || (!episodeSession && !episodeNumber)) return null;

  const params = new URLSearchParams();
  params.set("session", String(animeSession));
  if (episodeSession) params.set("ep", String(episodeSession));
  if (episodeNumber) params.set("episode", String(episodeNumber));
  return `pahe://episode?${params.toString()}`;
}

export function parsePaheEpisodeLink(value) {
  if (!value) return null;

  const raw = String(value).trim();
  if (!raw) return null;

  try {
    const url = new URL(raw);
    let animeSession = url.searchParams.get("session") || url.searchParams.get("id");
    let episodeSession = url.searchParams.get("ep") || url.searchParams.get("episodeId");
    let episodeNumber = url.searchParams.get("episode") || url.searchParams.get("episodeNumber") || url.searchParams.get("number");

    if ((!animeSession || !episodeSession) && url.pathname) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length >= 3 && parts[0] === "play") {
        animeSession = animeSession || parts[1];
        episodeSession = episodeSession || parts[2];
      }
    }

    if (!animeSession || (!episodeSession && !episodeNumber)) return null;

    animeSession = decodeURIComponent(animeSession);
    episodeSession = episodeSession
      ? decodeURIComponent(episodeSession).split("?")[0].split("&")[0]
      : null;
    episodeNumber = parsePositiveInt(episodeNumber);

    if (!animeSession || (!episodeSession && !episodeNumber)) return null;

    return {
      animeSession,
      episodeSession,
      episodeNumber,
      link: buildPaheEpisodeLink(animeSession, episodeSession, episodeNumber),
    };
  } catch {
    return null;
  }
}

function decoder(value, fromBase, toBase) {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/";
  const sourceAlphabet = alphabet.slice(0, fromBase).split("");
  const targetAlphabet = alphabet.slice(0, toBase).split("");

  let numeric = String(value || "")
    .split("")
    .reverse()
    .reduce((acc, character, index) => {
      const digitIndex = sourceAlphabet.indexOf(character);
      if (digitIndex === -1) return acc;
      return acc + digitIndex * Math.pow(fromBase, index);
    }, 0);

  let out = "";
  while (numeric > 0) {
    out = targetAlphabet[numeric % toBase] + out;
    numeric = (numeric - (numeric % toBase)) / toBase;
  }

  return out || "0";
}

function decodeContent(encString, encToken, num2, num3) {
  let decoded = "";

  for (let index = 0; index < encString.length; index += 1) {
    let chunk = "";
    while (encString[index] !== encToken[num3]) {
      chunk += encString[index];
      index += 1;
      if (index >= encString.length) break;
    }

    for (let tokenIndex = 0; tokenIndex < encToken.length; tokenIndex += 1) {
      chunk = chunk.replace(new RegExp(encToken[tokenIndex], "g"), String(tokenIndex));
    }

    decoded += String.fromCharCode(Number(decoder(chunk, num3, 10)) - num2);
  }

  return decodeURIComponent(encodeURI(decoded));
}

function decodePaheWin(html) {
  const match = /\("(?<encString>.+?)",(?<num1>\d+),"(?<encToken>.+?)",(?<num2>\d+),(?<num3>\d+),(?<num4>\d+).+?\)/.exec(html);
  const groups = match?.groups;
  if (!groups?.encString || !groups?.encToken || !groups?.num2 || !groups?.num3) {
    return "";
  }

  return decodeContent(
    groups.encString,
    groups.encToken,
    Number.parseInt(groups.num2, 10),
    Number.parseInt(groups.num3, 10),
  );
}

function decodePackedString(packed, keys) {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const base = Math.min(keys.length || alphabet.length, alphabet.length);

  const decodeBase = (input) => {
    let acc = 0;
    for (const character of input) {
      const digit = alphabet.indexOf(character);
      if (digit < 0 || digit >= base) return -1;
      acc = acc * base + digit;
    }
    return acc;
  };

  return packed.replace(/\b[0-9a-zA-Z]+\b/g, (token) => {
    const index = decodeBase(token);
    return index >= 0 && index < keys.length && keys[index] ? keys[index] : token;
  });
}

function extractFirstM3u8(text) {
  const match = /https?:\/\/[^"'<> \n\r]+\.m3u8[^\s"'<>\\]*/i.exec(text || "");
  return match ? match[0].replace(/[\\\/]+$/, "") : "";
}

function unpackPacker(source) {
  const match =
    /eval\(function\(p,a,c,k,e,d\)\{[\s\S]+?\}\(\s*(['"])(?<packed>[\s\S]*?)\1\s*,\s*(?<a>\d+)\s*,\s*(?<c>\d+)\s*,\s*(['"])(?<keys>[\s\S]*?)\4\.split\('\|'\)/i.exec(
      source || "",
    );
  if (!match?.groups?.packed || !match?.groups?.keys) {
    return "";
  }

  return decodePackedString(match.groups.packed, match.groups.keys.split("|"));
}

function m3u8ToMp4(m3u8, filename) {
  try {
    const url = new URL(m3u8);
    const hostParts = url.hostname.split(".");
    
    // Convert kwik.cx to uwucdn.top, as kwik is dead
    if (url.hostname.includes("kwik.cx")) {
      url.hostname = url.hostname.replace("kwik.cx", "uwucdn.top");
    } else if (!url.hostname.includes("uwucdn.top") && !url.hostname.includes("owocdn.top")) {
      if (hostParts[0]?.startsWith("vault-")) {
        url.hostname = `${hostParts[0]}.uwucdn.top`;
      } else {
        url.hostname = "uwucdn.top";
      }
    }
    
    url.pathname = url.pathname.replace("/stream/", "/mp4/");
    url.pathname = url.pathname.replace(/\/uwu\.m3u8$/, "");
    url.pathname = url.pathname.replace(/\.m3u8$/, "");
    if (filename) {
      url.searchParams.set("file", filename);
    }
    return url.toString();
  } catch {
    return "";
  }
}

async function resolveKwikEmbed(embedUrl, animeSession, userAgent = DEFAULT_USER_AGENT) {
  if (!embedUrl) return null;

  try {
    const response = await fetchWithTimeout(
      embedUrl,
      {
        headers: buildHtmlHeaders(animeSession, userAgent, createDdosGuardCookie()),
      },
      10000,
    );
    if (!response.ok) return null;

    const html = await response.text();
    if (/just a moment|checking your browser|ddos-guard|cf-browser-verification/i.test(html)) {
      return null;
    }

    const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
    const filename = titleMatch ? titleMatch[1].trim() : "";

    const directM3u8 = extractFirstM3u8(html);
    if (directM3u8) {
      const mp4 = m3u8ToMp4(directM3u8, filename);
      return {
        m3u8: directM3u8,
        mp4: mp4 || "",
        filename,
      };
    }

    const qMatch = /q\s*=\s*(?:\\?['"])([^'"]+)(?:\\?['"])/i.exec(html);
    const keysMatch = /['"]([^'"]*)['"]\.split\('\|'\)/.exec(html);
    if (qMatch && keysMatch) {
      const decoded = decodePackedString(qMatch[1].replace(/\\/g, ""), keysMatch[1].split("|"));
      const m3u8 = extractFirstM3u8(decoded) || decoded;
      if (/^https?:\/\//.test(m3u8)) {
        const mp4 = m3u8ToMp4(m3u8, filename);
        return {
          m3u8,
          mp4: mp4 || "",
          filename,
        };
      }
    }

    const evals = [...html.matchAll(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\).*?\)\)/g)];
    for (const e of evals) {
      const match = /}\s*\(\s*(['"])([\s\S]*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])([\s\S]*?)\5\.split\('\|'\)/.exec(e[0]);
      if (match) {
        const unpacked = decodePackedString(match[2], match[6].split('|'));
        const m3u8 = extractFirstM3u8(unpacked);
        if (m3u8) {
          const mp4 = m3u8ToMp4(m3u8, filename);
          return {
            m3u8,
            mp4: mp4 || "",
            filename,
          };
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

async function resolvePaheWinLink(paheUrl, animeSession, userAgent = DEFAULT_USER_AGENT) {
  if (!paheUrl) return "";
  if (paheWinCache.has(paheUrl)) return paheWinCache.get(paheUrl) || "";

  let resolved = "";

  try {
    const response = await fetchWithTimeout(
      paheUrl,
      {
        headers: buildHtmlHeaders(animeSession, userAgent, createDdosGuardCookie()),
      },
      10000,
    );
    if (response.ok) {
      const html = await response.text();
      const cleaned = html.replace(/\s+/g, "");
      const direct = /https?:\/\/kwik\.[a-z0-9]+\/[fd]\/[^"'<>]+/i.exec(cleaned);
      if (direct?.[0]) {
        resolved = direct[0].replace("/d/", "/f/");
      } else {
        const decoded = decodePaheWin(html);
        if (decoded) {
          const cleanedDecoded = decoded.replace(/\s+/g, "");
          const kwikMatch = /https?:\/\/kwik\.[^/\s"<>]+\/[^/\s"<>]+\/[^"\s<>]*/i.exec(cleanedDecoded);
          if (kwikMatch?.[0]) {
            resolved = kwikMatch[0].replace("/d/", "/f/");
          }
        }
      }
    }
  } catch {
    resolved = "";
  }

  paheWinCache.set(paheUrl, resolved);
  return resolved;
}

function normalizeMetaText(value) {
  return String(value || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&middot;|&#183;|&#8226;|&#xB7;|&bull;/g, MIDDLE_DOT)
    .replace(/\uFFFD/g, MIDDLE_DOT)
    .replace(/\s+/g, " ")
    .trim();
}

function parsePlayPage(html) {
  const downloadEntries = [];
  const downloadMeta = [];
  const embedEntries = [];

  let match = null;
  const downloadRegex = /<a[^>]+href=["'](?<href>https?:\/\/pahe\.win\/[^"']+)["'][^>]*>(?<text>[\s\S]*?)<\/a>/gi;
  while ((match = downloadRegex.exec(html)) !== null) {
    const href = match.groups?.href || "";
    const text = normalizeMetaText(String(match.groups?.text || "").replace(/<[^>]+>/g, " "));
    if (!href || !text) continue;

    const parts = text.split(MIDDLE_DOT).map((entry) => entry.trim()).filter(Boolean);
    const fansub = parts.length >= 2 ? parts[0] : "";
    const rest = parts.length >= 2 ? parts.slice(1).join(` ${MIDDLE_DOT} `) : parts[0] || "";
    const resolution = /(\d+)p/i.exec(rest)?.[1] || "";
    const filesize = /\(([^)]+)\)/i.exec(rest)?.[1] || "";
    const isDub = /\beng\b/i.test(rest);

    const item = {
      link: "",
      name: text,
      pahe: href,
      quality: text,
      fansub,
      resolution,
      filesize,
      isDub,
    };

    downloadMeta.push(item);
    downloadEntries.push(item);
  }

  const cleaned = html.replace(/\n/g, "");
  const strictRegex =
    /data-src=["'](?<link>https?:\/\/kwik\.[a-z0-9]+\/[ef]\/[^"']+)["'][^>]*?data-fansub=["'](?<fansub>[^"']+)["'][^>]*?data-resolution=["'](?<resolution>\d+)["'][^>]*?data-audio=["'](?<audio>[^"']+)["']/g;

  while ((match = strictRegex.exec(cleaned)) !== null) {
    if (match.index === strictRegex.lastIndex) {
      strictRegex.lastIndex += 1;
    }

    const rawLink = match.groups?.link || "";
    if (!rawLink) continue;

    const fansub = match.groups?.fansub || "";
    const resolution = match.groups?.resolution || "";
    const audio = match.groups?.audio || "";
    const isDub = audio.toLowerCase() === "eng";
    const name = [fansub, resolution ? `${resolution}p` : "", audio || ""]
      .filter(Boolean)
      .join(` ${MIDDLE_DOT} `);
    const embed = rawLink.replace("/f/", "/e/");
    const matchedDownload = downloadMeta.find(
      (entry) =>
        entry.resolution === resolution &&
        entry.isDub === isDub &&
        (entry.fansub === fansub || (!entry.fansub && !fansub)),
    );

    embedEntries.push({
      link: rawLink,
      embed,
      pahe: matchedDownload?.pahe || rawLink,
      quality: matchedDownload?.quality || name,
      filesize: matchedDownload?.filesize || "",
      fansub,
      resolution,
      audio,
      isDub,
    });
  }

  if (embedEntries.length === 0) {
    const looseRegex = /<[^>]*data-src=["'](?<link>https?:\/\/[^"']*kwik[^"']*)["'][^>]*>/gi;
    while ((match = looseRegex.exec(cleaned)) !== null) {
      const rawLink = match.groups?.link || "";
      if (!rawLink) continue;

      const tag = match[0] || "";
      const fansub = (/data-fansub=["']([^"']*)/i.exec(tag)?.[1] || "").trim();
      const resolution = (/data-resolution=["'](\d+)/i.exec(tag)?.[1] || "").trim();
      const audio = (/data-audio=["']([^"']*)/i.exec(tag)?.[1] || "").trim();
      const isDub = audio.toLowerCase() === "eng";
      const name = [fansub, resolution ? `${resolution}p` : "", audio || ""]
        .filter(Boolean)
        .join(` ${MIDDLE_DOT} `);
      const embed = rawLink.replace("/f/", "/e/");
      const matchedDownload = downloadMeta.find(
        (entry) =>
          entry.resolution === resolution &&
          entry.isDub === isDub &&
          (entry.fansub === fansub || (!entry.fansub && !fansub)),
      );

      embedEntries.push({
        link: rawLink,
        embed,
        pahe: matchedDownload?.pahe || rawLink,
        quality: matchedDownload?.quality || name,
        filesize: matchedDownload?.filesize || "",
        fansub,
        resolution,
        audio,
        isDub,
      });
    }
  }

  const seenEmbeds = new Set();
  const dedupedEmbeds = embedEntries.filter((entry) => {
    const key = [entry.embed, entry.resolution, entry.fansub, entry.isDub ? "dub" : "sub"].join("|");
    if (seenEmbeds.has(key)) return false;
    seenEmbeds.add(key);
    return true;
  });

  const seenDownloads = new Set();
  const dedupedDownloads = downloadEntries.filter((entry) => {
    const key = [entry.pahe, entry.resolution, entry.fansub, entry.isDub ? "dub" : "sub"].join("|");
    if (seenDownloads.has(key)) return false;
    seenDownloads.add(key);
    return true;
  });

  return {
    embedEntries: dedupedEmbeds,
    downloadEntries: dedupedDownloads,
  };
}

function normalizeDownloadUrl(originalUrl) {
  if (!originalUrl) return "";

  try {
    const url = new URL(originalUrl);
    const fileParam = url.searchParams.get("file") || "";
    if (!fileParam) return originalUrl;

    let filename = decodeURIComponent(fileParam);
    filename = filename.replace(/^AnimePahe_/, "Aniflix_");
    filename = filename.replace(/_-_(\d+)_/, (_match, episode) => `_-_${String(episode).padStart(2, "0")}_`);
    filename = filename.replace(/_[^_]+\.mp4$/, ".mp4");
    filename = filename.replace(/__+/g, "_");
    url.searchParams.set("file", filename);

    return url.toString();
  } catch {
    return originalUrl;
  }
}

function toM3u8Url(mp4Url) {
  try {
    const url = new URL(mp4Url);
    const streamHost = url.host.replace(".kwik.cx", ".owocdn.top");
    const parts = url.pathname.split("/");
    if (parts.length >= 5 && parts[1] === "mp4") {
      return `https://${streamHost}/stream/${parts[2]}/${parts[3]}/${parts[4]}/uwu.m3u8`;
    }
  } catch {
    return "";
  }

  return "";
}

function isM3U8Url(value) {
  return /\.m3u8($|\?)/i.test(String(value || ""));
}

function isValidKwikFetchUrl(value) {
  return /https?:\/\/kwik\.[^/]+\/f\/[A-Za-z0-9]+/i.test(String(value || ""));
}

async function resolveKwikViaAccessService(kwikUrl, userAgent = DEFAULT_USER_AGENT) {
  if (!isValidKwikFetchUrl(kwikUrl)) return null;

  try {
    const response = await fetchWithTimeout(
      "https://access-kwik.apex-cloud.workers.dev/",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": userAgent,
          Referer: "https://access-kwik.apex-cloud.workers.dev/",
        },
        body: JSON.stringify({
          service: "kwik",
          action: "fetch",
          content: { kwik: kwikUrl },
          auth: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.O0FKaqhJjEZgCAVfZoLz6Pjd7Gs9Kv6qi0P8RyATjaE",
        }),
      },
      12000,
    );

    if (!response.ok) return null;

    const data = await response.json();
    if (!data?.status || !data?.content?.url) return null;

    const originalUrl = String(data.content.url);
    const mp4 = normalizeDownloadUrl(originalUrl);
    const m3u8 = toM3u8Url(originalUrl);
    if (!mp4 && !m3u8) return null;

    return {
      mp4: mp4 || null,
      m3u8: m3u8 || null,
    };
  } catch {
    return null;
  }
}

function sortByResolution(items) {
  return [...items].sort(
    (a, b) => (Number.parseInt(b?.resolution, 10) || 0) - (Number.parseInt(a?.resolution, 10) || 0),
  );
}

function mergeSource(map, entry) {
  if (!entry?.embed && !entry?.url && !entry?.download) return;

  const key = [
    entry.isDub === true ? "dub" : "sub",
    entry.resolution || "",
    entry.fanSub || "",
  ].join("|");

  const existing = map.get(key);
  if (!existing) {
    map.set(key, entry);
    return;
  }

  const existingHasDirect = Boolean(existing.streamUrl || existing.url || existing.download || existing.mp4);
  const nextHasDirect = Boolean(entry.streamUrl || entry.url || entry.download || entry.mp4);

  if (!existingHasDirect && nextHasDirect) {
    map.set(key, {
      ...existing,
      ...entry,
      embed: entry.embed || existing.embed,
    });
    return;
  }

  if (!existing.embed && entry.embed) {
    map.set(key, {
      ...existing,
      embed: entry.embed,
    });
  }
}

function mergeDownload(map, entry) {
  if (!entry) return;

  const key = [
    entry.isDub === true ? "dub" : "sub",
    entry.resolution || "",
    entry.fansub || "",
  ].join("|");
  const existing = map.get(key);

  if (!existing) {
    map.set(key, entry);
    return;
  }

  const existingIsDirect = existing.download && !/pahe\.win/i.test(existing.download);
  const nextIsDirect = entry.download && !/pahe\.win/i.test(entry.download);

  if ((!existing.download && entry.download) || (!existingIsDirect && nextIsDirect)) {
    map.set(key, {
      ...existing,
      ...entry,
      pahe: entry.pahe || existing.pahe,
      download: entry.download || existing.download,
      mp4: entry.mp4 || existing.mp4,
      streamUrl: entry.streamUrl || existing.streamUrl,
      url: entry.url || existing.url,
      isM3U8: entry.isM3U8 ?? existing.isM3U8,
    });
  }
}

async function getSeriesPage(animeSession, options = {}) {
  if (!animeSession) return null;
  if (seriesPageCache.has(animeSession)) return seriesPageCache.get(animeSession) || null;

  const response = await fetchPaheHtml(`/anime/${encodeURIComponent(animeSession)}`, {
    animeSession,
    timeout: 10000,
    ...options,
  });
  const html = response?.html || null;
  seriesPageCache.set(animeSession, html);
  return html;
}

export async function getPaheSeriesTitle(animeSession, options = {}) {
  const html = await getSeriesPage(animeSession, options);
  const match = /<h1[^>]*><span[^>]*>(?<title>[^<]+)<\/span>/.exec(html || "");
  return match?.groups?.title || null;
}

export async function getPaheExternalIds(animeSession, options = {}) {
  if (!animeSession) return null;
  if (idsCache.has(animeSession)) return idsCache.get(animeSession) || null;

  const html = await getSeriesPage(animeSession, options);
  const ids = {
    animepahe_id: null,
    mal_id: null,
    anilist_id: null,
    anime_planet_id: null,
    ann_id: null,
    anilist: null,
    anime_planet: null,
    ann: null,
    kitsu: null,
    myanimelist: null,
  };

  if (html) {
    const malMatch = [...html.matchAll(/https?:\/\/myanimelist\.net\/anime\/(\d+)/g)];
    if (malMatch.length > 0) {
      ids.mal_id = Number.parseInt(malMatch[0][1], 10);
      ids.myanimelist = malMatch[0][1];
    }

    const anilistMatch = [...html.matchAll(/https?:\/\/anilist\.co\/anime\/(\d+)/g)];
    if (anilistMatch.length > 0) {
      ids.anilist_id = Number.parseInt(anilistMatch[0][1], 10);
      ids.anilist = anilistMatch[0][1];
    }

    const animePlanetMatch = /https?:\/\/www\.anime-planet\.com\/anime\/([^"']+)/.exec(html);
    if (animePlanetMatch?.[1]) {
      ids.anime_planet = animePlanetMatch[1];
    }

    const annMatch = [...html.matchAll(/https?:\/\/www\.animenewsnetwork\.com\/encyclopedia\/anime\.php\?id=(\d+)/g)];
    if (annMatch.length > 0) {
      ids.ann_id = Number.parseInt(annMatch[0][1], 10);
      ids.ann = annMatch[0][1];
    }

    const kitsuMatch = /https?:\/\/kitsu\.io\/anime\/([^"']+)/.exec(html);
    if (kitsuMatch?.[1]) {
      ids.kitsu = kitsuMatch[1];
    }
  }

  idsCache.set(animeSession, ids);
  return ids;
}

export async function fetchPaheEpisodeData(animeSession, episodeSession, options = {}) {
  if (!animeSession || !episodeSession) return null;
  const userAgent = options.userAgent || DEFAULT_USER_AGENT;

  const [playPage, releaseData, ids, animeTitle] = await Promise.all([
    fetchPaheHtml(`/play/${encodeURIComponent(animeSession)}/${encodeURIComponent(episodeSession)}`, {
      animeSession,
      timeout: 12000,
      ...options,
    }),
    fetchPaheReleasePage(animeSession, 1, {
      episodeSession,
      timeout: 10000,
      ...options,
    }),
    getPaheExternalIds(animeSession, options),
    getPaheSeriesTitle(animeSession, options),
  ]);

  if (!playPage?.html) return null;

  const { downloadEntries, embedEntries } = parsePlayPage(playPage.html);

  const sourceMap = new Map();
  const downloadMap = new Map();
  const resolvedMediaByKey = new Map();

  for (let index = 0; index < downloadEntries.length; index += 1) {
    const entry = downloadEntries[index];
    const resolved = await resolvePaheWinLink(entry.pahe, animeSession, userAgent);
    let directDownload = normalizeDownloadUrl(resolved || "");
    let streamUrl = "";

    if ((!directDownload || isValidKwikFetchUrl(directDownload)) && isValidKwikFetchUrl(resolved)) {
      const fallback = await resolveKwikViaAccessService(resolved, userAgent);
      const fallbackMp4 = normalizeDownloadUrl(fallback?.mp4 || "");
      streamUrl = isM3U8Url(fallback?.m3u8) ? fallback.m3u8 : "";
      const fallbackDirect = fallbackMp4 || (streamUrl ? m3u8ToMp4(streamUrl, entry.name || entry.quality || "") : "");
      if (fallbackDirect) {
        directDownload = normalizeDownloadUrl(fallbackDirect);
      }
    }

    if (!streamUrl && directDownload && !isValidKwikFetchUrl(directDownload)) {
      streamUrl = toM3u8Url(directDownload);
    }

    const playableMp4 = directDownload && !isValidKwikFetchUrl(directDownload) ? directDownload : "";
    const playableUrl = streamUrl || playableMp4 || "";
    const mediaKey = [
      entry.isDub === true ? "dub" : "sub",
      entry.resolution || "",
      entry.fansub || "",
    ].join("|");
    if (playableUrl) {
      resolvedMediaByKey.set(mediaKey, {
        streamUrl: streamUrl || null,
        mp4: playableMp4 || null,
        download: playableMp4 || playableUrl,
        isM3U8: Boolean(streamUrl),
      });
    }

    mergeDownload(downloadMap, {
      fansub: entry.fansub || "",
      quality: entry.quality || entry.name || "",
      resolution: entry.resolution || "",
      filesize: entry.filesize || "",
      isDub: entry.isDub === true,
      pahe: entry.pahe || null,
      download: playableMp4 || streamUrl || resolved || null,
      url: playableUrl || null,
      streamUrl: streamUrl || null,
      mp4: playableMp4 || null,
      isM3U8: Boolean(streamUrl),
      isPlayable: Boolean(playableUrl),
      embed: null,
    });
  }

  for (let index = 0; index < embedEntries.length; index += 1) {
    const entry = embedEntries[index];
    const mediaKey = [
      entry.isDub === true ? "dub" : "sub",
      entry.resolution || "",
      entry.fansub || "",
    ].join("|");
    let resolvedMedia = resolvedMediaByKey.get(mediaKey) || null;

    if (!resolvedMedia && entry.embed) {
      const fallback = await resolveKwikEmbed(entry.embed, animeSession, userAgent);
      if (fallback?.m3u8 || fallback?.mp4) {
        resolvedMedia = {
          streamUrl: fallback.m3u8 || null,
          mp4: fallback.mp4 || null,
          download: fallback.mp4 || fallback.m3u8,
          isM3U8: Boolean(fallback.m3u8),
        };
        resolvedMediaByKey.set(mediaKey, resolvedMedia);
      }
    }

    mergeSource(sourceMap, {
      url: resolvedMedia?.streamUrl || resolvedMedia?.mp4 || entry.embed,
      streamUrl: resolvedMedia?.streamUrl || resolvedMedia?.mp4 || null,
      isM3U8: resolvedMedia?.isM3U8 === true,
      isPlayable: true,
      embed: entry.embed,
      resolution: entry.resolution || "",
      isDub: entry.isDub === true,
      fanSub: entry.fansub || "",
      download: resolvedMedia?.download || entry.pahe || null,
      mp4: resolvedMedia?.mp4 || null,
      pahe: entry.pahe || null,
    });
  }


  const episodeRelease = Array.isArray(releaseData?.data) ? releaseData.data[0] : null;
  const normalizedIds = {
    ...(ids || {}),
    animepahe_id: episodeRelease?.anime_id || ids?.animepahe_id || null,
  };

  return {
    ids: normalizedIds,
    session: episodeSession,
    provider: "pahe",
    episode: episodeRelease?.episode ? String(episodeRelease.episode) : null,
    anime_title: animeTitle || episodeRelease?.title || null,
    sources: sortByResolution([...sourceMap.values()]),
    downloads: sortByResolution([...downloadMap.values()]),
  };
}

export async function fetchPaheEpisodeDataByLink(link, options = {}) {
  const parsed = parsePaheEpisodeLink(link);
  if (!parsed) return null;
  console.log({
    stage: "pahetk-decoded",
    provider: "animepahe",
    decodedPayload: {
      animeSession: parsed.animeSession || null,
      episodeSession: parsed.episodeSession || null,
      episodeNumber: parsed.episodeNumber || null,
      link: parsed.link || null,
    },
  });

  const episodeSession =
    parsed.episodeSession ||
    (parsed.episodeNumber
      ? await resolvePaheEpisodeSessionByNumber(
          parsed.animeSession,
          parsed.episodeNumber,
          options,
        )
      : null);
  if (!episodeSession) return null;

  const data = await fetchPaheEpisodeData(parsed.animeSession, episodeSession, options);
  if (!data) return null;
  console.log({
    stage: "animepahe-resolver-complete",
    provider: "animepahe",
    mediaUrl:
      data.sources?.find((source) => source?.streamUrl)?.streamUrl ||
      data.downloads?.find((download) => download?.streamUrl)?.streamUrl ||
      data.downloads?.find((download) => download?.mp4)?.mp4 ||
      null,
    sourceCount: data.sources?.length || 0,
    downloadCount: data.downloads?.length || 0,
  });

  return {
    ...data,
    animeSession: parsed.animeSession,
    episodeSession,
    episodeNumber: parsed.episodeNumber || null,
    link: buildPaheEpisodeLink(parsed.animeSession, episodeSession, parsed.episodeNumber),
  };
}
