import { SERVER_1_ICON, SERVER_2_ICON, SERVER_3_ICON, SERVER_4_ICON, SERVER_5_ICON } from './serverIcons';

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

function envBool(value, fallback = true) {
  if (value === undefined || value === null || value === "") return fallback;
  const v = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off"].includes(v)) return false;
  if (["true", "1", "yes", "on"].includes(v)) return true;
  return fallback;
}

function isServerEnabled(envName, fallback = true) {
  const raw = process.env[envName] ?? process.env[`NEXT_PUBLIC_${envName}`];
  return envBool(raw, fallback);
}

export function isZoroEnabled() {
  return isServerEnabled('SERVER_ZORO_ENABLED', true);
}

// ---------------------------------------------------------------------------
// Aniflix server configuration
// Each entry maps a UI name to env-driven API/embed config
// ---------------------------------------------------------------------------
export const ANIFLIX_SERVER_CONFIGS = {
  Filemoon: {
    name: 'Filemoon',
    apiUrlTemplate: process.env.ANIFLIX_FILEMOON_AURL ||
      'https://api.byse.sx/file/list?key={API_KEY}&fld_id={FOLDER_ID}&page={PAGE}',
    embedUrl: process.env.ANIFLIX_FILEMOON_EURL || 'https://bysedikamoum.com/e/',
    apiKey: process.env.ANIFLIX_FILEMOON_API || '42605q5ytvlhmu9eris67',
    language: 'hindi',
    priority: 1, // lowest number = highest priority in Hindi fallback
    mode: 'iframe',
  },
  RpmShare: {
    name: 'RpmShare',
    apiUrlTemplate: process.env.ANIFLIX_RPMSHARE_AURL ||
      'https://aniflix-rpm-share.vercel.app/api/list?fld_id={FOLDER_ID}&page={PAGE}',
    embedUrl: process.env.ANIFLIX_RPMSHARE_EURL || 'https://rpmshare.com/e/',
    apiKey: process.env.ANIFLIX_RPMSHARE_API || '',
    language: 'hindi',
    priority: 2,
    mode: 'iframe',
  },
  // Cloudio: Iframe embed server
  // API: https://cloudi0.pages.dev/api/s_file_list/{cid}
  // Embed stream: https://cloudi0.pages.dev/embed/master/{file_code}
  Cloudio: {
    name: 'Cloudio',
    apiUrlTemplate: process.env.ANIFLIX_CLOUDIO_AURL ||
      'https://cloudi0.pages.dev/api/s_file_list/{FOLDER_ID}',
    embedUrl: process.env.ANIFLIX_CLOUDIO_EURL || 'https://cloudi0.pages.dev/embed/master/',
    apiKey: '',
    language: 'hindi',
    priority: 3, // fallback after Filemoon and RpmShare
    mode: 'iframe', // Native iframe instead of HLS
  },
};

// Map of normalized cname variations → canonical server config key
const CNAME_ALIAS_MAP = {
  filemoon: 'Filemoon',
  rpmshare: 'RpmShare',
  rpmdshare: 'RpmShare',
  // "Aniflix" cname in ADATA maps to the Cloudio HLS server
  aniflix: 'Cloudio',
  cloudio: 'Cloudio',
};

/**
 * Resolve an Aniflix cname string to a server config object.
 * Returns null if not recognized.
 */
export function resolveAniflixServerConfig(cname) {
  if (!cname) return null;
  const key = CNAME_ALIAS_MAP[cname.trim().toLowerCase()];
  if (!key) return null;
  return ANIFLIX_SERVER_CONFIGS[key] || null;
}

/**
 * Build the API URL for an Aniflix server given a folder ID and page.
 */
export function buildAniflixApiUrl(serverConfig, folderId, page = 1) {
  return serverConfig.apiUrlTemplate
    .replace('{API_KEY}', serverConfig.apiKey || '')
    .replace('{FOLDER_ID}', folderId)
    .replace('{PAGE}', String(page));
}

/**
 * Build the embed URL for an Aniflix server given a file code.
 */
export function buildAniflixEmbedUrl(serverConfig, fileCode) {
  return serverConfig.embedUrl + fileCode;
}

// ---------------------------------------------------------------------------
// Zoro (HiAnime) API key pool — random selection per request
// ---------------------------------------------------------------------------

let _cachedZoroKeys = null;

/**
 * Returns the array of configured Zoro API base URLs (1-5).
 */
export function getZoroKeys() {
  if (!isZoroEnabled()) return [];
  if (_cachedZoroKeys) return _cachedZoroKeys;

  const keys = [];
  for (let i = 1; i <= 10; i++) {
    const url = process.env[`ZORO_KEY_${i}_URL`];
    if (url && url.trim() !== '') {
      keys.push(url.trim().replace(/\/$/, ''));
    }
  }

  // Legacy single key fallback
  if (keys.length === 0) {
    const legacyUrl =
      process.env.NEXT_PUBLIC_SERVER_1_URL ||
      process.env.ZORO_URI ||
      process.env.API_ZORO;
    if (legacyUrl) keys.push(legacyUrl.trim().replace(/\/$/, ''));
  }

  _cachedZoroKeys = keys;
  return keys;
}

/**
 * Returns a RANDOM Zoro API base URL from the pool.
 * This is used instead of load-balancing — truly random per call.
 */
export function getRandomZoroKey() {
  if (!isZoroEnabled()) return null;
  const keys = getZoroKeys();
  if (keys.length === 0) {
    return (
      process.env.NEXT_PUBLIC_SERVER_1_URL ||
      process.env.ZORO_URI ||
      'https://arise-api-zoro.arise22k.workers.dev'
    );
  }
  return keys[Math.floor(Math.random() * keys.length)];
}

// ---------------------------------------------------------------------------
// AnimePahe API key pool — random selection per request
// ---------------------------------------------------------------------------

let _cachedAnimePaheKeys = null;

export function getAnimePaheKeys() {
  if (_cachedAnimePaheKeys) return _cachedAnimePaheKeys;
  const keys = Array.from(new Set([
    ...(process.env.ANIMEPAHE_DOMAINS || '')
      .split(/[,\n\r]+/)
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`).replace(/\/$/, '')),
    'https://animepahe.si',
    'https://animepahe.com',
    'https://animepahe.org',
  ]));
  _cachedAnimePaheKeys = keys;
  return keys;
}

export function getRandomAnimePaheKey() {
  const keys = getAnimePaheKeys();
  return keys[Math.floor(Math.random() * keys.length)];
}

// ---------------------------------------------------------------------------
// Legacy compatibility — getServers() now returns Zoro as a single logical
// server regardless of how many keys are configured.
// ---------------------------------------------------------------------------

/**
 * Returns the LOGICAL server list shown in the UI.
 * Zoro is always ONE entry (regardless of how many keys exist).
 * Aniflix Hindi servers (Filemoon, Cloudio, RpmShare) are separate entries.
 */
export const getServers = () => {

  const servers = [];

  // ── Aniflix Hindi servers ──────────────────────────────────────────────────
  if (isServerEnabled('SERVER_IGRIS_ENABLED', true)) {
    const igrisTheme = (process.env.NEXT_PUBLIC_SERVER_1_THEME || '#ff0000').replace(/"/g, '');
    const igrisRgb = hexToRgb(igrisTheme);
    servers.push({
      name: 'Filemoon',
      alias: process.env.NEXT_PUBLIC_SERVER_1_NAME || 'Igris',
      type: 'aniflix',
      language: 'hindi',
      priority: 1,
      icon: SERVER_1_ICON || null,
      theme: igrisTheme,
      accentBg: `rgba(${igrisRgb},0.18)`,
      accentBorder: `rgba(${igrisRgb},0.45)`,
      accentText: igrisTheme,
      mode: 'iframe',
    });
  }

  if (isServerEnabled('SERVER_TUSK_ENABLED', true)) {
    const tuskTheme = (process.env.NEXT_PUBLIC_SERVER_2_THEME || '#30e222').replace(/"/g, '');
    const tuskRgb = hexToRgb(tuskTheme);
    servers.push({
      name: 'RpmShare',
      alias: process.env.NEXT_PUBLIC_SERVER_2_NAME || 'Tusk',
      type: 'aniflix',
      language: 'hindi',
      priority: 3,
      icon: SERVER_2_ICON || null,
      theme: tuskTheme,
      accentBg: `rgba(${tuskRgb},0.18)`,
      accentBorder: `rgba(${tuskRgb},0.45)`,
      accentText: tuskTheme,
      mode: 'iframe',
    });
  }

  if (isServerEnabled('SERVER_TANK_ENABLED', true)) {
    const tankTheme = (process.env.NEXT_PUBLIC_SERVER_3_THEME || '#14d0fa').replace(/"/g, '');
    const tankRgb = hexToRgb(tankTheme);
    servers.push({
      name: 'Cloudio',
      alias: 'Tank',
      type: 'aniflix',
      language: 'hindi',
    priority: 2,
      icon: SERVER_3_ICON || null,
      theme: tankTheme,
      accentBg: `rgba(${tankRgb},0.18)`,
      accentBorder: `rgba(${tankRgb},0.45)`,
      accentText: tankTheme,
      mode: 'iframe',
    });
  }

  // ── Zoro — single logical server (backed by random key selection) ──────────
  if (isServerEnabled('SERVER_ZORO_ENABLED', true)) {
    const zoroTheme = (
      process.env.NEXT_PUBLIC_SERVER_4_THEME ||
      process.env.NEXT_PUBLIC_ZORO_THEME ||
      '#e1a023'
    ).replace(/"/g, '');
    const zoroRgb = hexToRgb(zoroTheme);
    servers.push({
      name: 'Zoro',
      alias: process.env.NEXT_PUBLIC_SERVER_4_NAME || 'Bellion',
      type: 'zoro',
      language: 'english',
      priority: 5,
      icon: SERVER_4_ICON || null,
      theme: zoroTheme,
      accentBg: `rgba(${zoroRgb},0.14)`,
      accentBorder: `rgba(${zoroRgb},0.40)`,
      accentText: zoroTheme,
      getUrl: () => getRandomZoroKey(),
      url: getRandomZoroKey(),
    });
  }

  // ── AnimePahe (Beru) ──────────────────────────────────────────────────
  if (isServerEnabled('SERVER_BERU_ENABLED', true)) {
    const beruTheme = (
      process.env.NEXT_PUBLIC_SERVER_5_THEME || '#a855f7'
    ).replace(/"/g, '');
    const beruRgb = hexToRgb(beruTheme);
    servers.push({
      name: 'AnimePahe',
      alias: process.env.NEXT_PUBLIC_SERVER_5_NAME || 'Beru',
      type: 'animepahe',
      language: 'english',
      priority: 4,
      icon: SERVER_5_ICON || null,
      theme: beruTheme,
      accentBg: `rgba(${beruRgb},0.14)`,
      accentBorder: `rgba(${beruRgb},0.40)`,
      accentText: beruTheme,
      getUrl: () => null,
      url: null,
    });
  }

  return servers;
};

/**
 * Returns only Aniflix (Hindi) servers, sorted by priority.
 */
export function getAniflixServers() {
  return getServers()
    .filter((s) => s.type === 'aniflix')
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Returns the single logical Zoro server config.
 */
export function getZoroServer() {
  return getServers().find((s) => s.type === 'zoro') || null;
}

/**
 * Returns the single logical AnimePahe server config.
 */
export function getAnimePaheServer() {
  return getServers().find((s) => s.type === 'animepahe') || null;
}

/**
 * Legacy: pick a random server (used in page.js for resolveAnilistId).
 * Now always returns a random Zoro key.
 */
export const getRandomServer = () => {
  const url = getRandomZoroKey();
  if (!url) return null;
  return { name: 'Zoro', url };
};

/**
 * Legacy: alias used in some pages.
 */
export const getMyServerAlias = () => process.env.NEXT_PUBLIC_MY_SERVER_ALIAS || 'me';

/**
 * Legacy: getLoadBalancedServer — now just returns a random Zoro key.
 * Kept for backward compat.
 */
export function getLoadBalancedServer() {
  return getRandomServer();
}

// ---------------------------------------------------------------------------
// Server health / stats — kept as no-ops for legacy compat
// ---------------------------------------------------------------------------

export function recordServerRequest(serverName, responseTime, success = true) {
  // No-op — we no longer track server health for load balancing
}

export function getServerHealth() {
  const keys = getZoroKeys();
  return [
    {
      name: 'Zoro',
      keyCount: keys.length,
      info: 'Random key selected per request',
    },
    ...getAniflixServers().map((s) => ({ name: s.name, type: 'aniflix' })),
  ];
}
