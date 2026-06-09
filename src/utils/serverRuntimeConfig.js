import "server-only";

import { isZoroEnabled } from "./serverConfig";

export const ANIFLIX_SERVER_CONFIGS = {
  Filemoon: {
    name: "Filemoon",
    apiUrlTemplate:
      process.env.ANIFLIX_FILEMOON_AURL ||
      "https://api.byse.sx/file/list?key={API_KEY}&fld_id={FOLDER_ID}&page={PAGE}",
    embedUrl: process.env.ANIFLIX_FILEMOON_EURL || "https://bysedikamoum.com/e/",
    apiKey: process.env.ANIFLIX_FILEMOON_API || "",
    language: "hindi",
    priority: 1,
    mode: "iframe",
  },

  Cloudio: {
    name: "Cloudio",
    apiUrlTemplate:
      process.env.ANIFLIX_CLOUDIO_AURL ||
      "https://cloudi0.pages.dev/api/s_file_list/{FOLDER_ID}",
    embedUrl: process.env.ANIFLIX_CLOUDIO_EURL || "https://cloudi0.pages.dev/embed/master/",
    apiKey: "",
    language: "hindi",
    priority: 3,
    mode: "iframe",
  },
};

const CNAME_ALIAS_MAP = {
  igris: "Filemoon",
  filemoon: "Filemoon",
  byse: "Filemoon",
  tank: "Cloudio",
  aniflix: "Cloudio",
  cloudio: "Cloudio",
};

function sanitizeRuntimeUrl(value) {
  return String(value || "").trim().replace(/^['"]+|['"]+$/g, "");
}

function normalizeAniflixEmbedBase(serverConfig) {
  const fallbackByServer = {
    Filemoon: "https://bysedikamoum.com/e/",
    Cloudio: "https://cloudi0.pages.dev/embed/master/",
  };

  const rawBase = sanitizeRuntimeUrl(serverConfig?.embedUrl);
  if (!rawBase) return fallbackByServer[serverConfig?.name] || "";


  if (serverConfig?.name === "Filemoon" && !/\/e\/?$/i.test(rawBase)) {
    return fallbackByServer.Filemoon;
  }

  if (serverConfig?.name === "Cloudio" && !/\/embed\/master\/?$/i.test(rawBase)) {
    return fallbackByServer.Cloudio;
  }

  return rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
}

export function resolveAniflixServerConfig(cname) {
  if (!cname) return null;
  const key = CNAME_ALIAS_MAP[String(cname).trim().toLowerCase()];
  if (!key) return null;
  return ANIFLIX_SERVER_CONFIGS[key] || null;
}

export function buildAniflixApiUrl(serverConfig, folderId, page = 1) {
  return sanitizeRuntimeUrl(serverConfig.apiUrlTemplate)
    .replace("{API_KEY}", serverConfig.apiKey || "")
    .replace("{FOLDER_ID}", folderId)
    .replace("{PAGE}", String(page));
}

export function buildAniflixEmbedUrl(serverConfig, fileCode) {
  return `${normalizeAniflixEmbedBase(serverConfig)}${fileCode}`;
}

let cachedZoroKeys = null;

export function getZoroKeys() {
  if (!isZoroEnabled()) return [];
  if (cachedZoroKeys) return cachedZoroKeys;

  const keys = [];
  for (let i = 1; i <= 10; i += 1) {
    const value = process.env[`ZORO_KEY_${i}_URL`];
    if (value && value.trim()) {
      keys.push(value.trim().replace(/\/$/, ""));
    }
  }

  if (keys.length === 0) {
    const legacyUrl = process.env.ZORO_URI || process.env.API_ZORO || "";
    if (legacyUrl.trim()) {
      keys.push(legacyUrl.trim().replace(/\/$/, ""));
    }
  }

  cachedZoroKeys = keys;
  return keys;
}

export function getRandomZoroKey() {
  if (!isZoroEnabled()) return null;
  const keys = getZoroKeys();
  if (!keys.length) return null;
  const rand = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? crypto.getRandomValues(new Uint32Array(1))[0] / (0xffffffff + 1)
    : (Date.now() % 1000) / 1000;
  return keys[Math.floor(rand * keys.length)];
}

export function getZoroServers() {
  return getZoroKeys().map((url, index) => ({
    name: `zoro-${index + 1}`,
    url,
  }));
}

export function getRandomServer() {
  const servers = getZoroServers();
  if (!servers.length) return null;
  const rand = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? crypto.getRandomValues(new Uint32Array(1))[0] / (0xffffffff + 1)
    : (Date.now() % 1000) / 1000;
  return servers[Math.floor(rand * servers.length)];
}

export function getLoadBalancedServer() {
  return getRandomServer();
}
