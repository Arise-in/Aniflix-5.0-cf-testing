"use server";

import { CombineEpisodeMeta } from "@/utils/EpisodeFunctions";
import { redis } from "@/lib/rediscache";
import { isZoroEnabled, recordServerRequest } from "@/utils/serverConfig";
import {
  getLoadBalancedServer,
  getZoroServers,
} from "@/utils/serverRuntimeConfig";
import {
  findAniflixMatchByAnilistId,
  findAniflixMatchByName,
} from "@/utils/aniflixFetcher";
import { fetchAniflixEpisodes } from "@/utils/aniflixEpisodeFetcher";
import {
  fetchTMDBMetadataForRange,
  getTMDBAnimeInfo,
} from "@/utils/tmdbFallback";

const ENABLE_METRICS = process.env.ENABLE_METRICS === "1";

const L1_CACHE = new Map();
const IN_FLIGHT = new Map();
const CIRCUITS = new Map();

const L1_MAX = 500;
const L1_TTL = 5 * 60 * 1000;

const ZORO_POOL = (() => {
  try {
    return getZoroServers();
  } catch {
    return [];
  }
})();

function metric(type, payload) {
  if (!ENABLE_METRICS) return;
  try {
    process.stdout.write(
      JSON.stringify({ event: type, ts: Date.now(), ...payload }) + "\n",
    );
  } catch { }
}

function traceId() {
  return Math.random().toString(36).slice(2, 10);
}

function getL1(key) {
  const item = L1_CACHE.get(key);
  if (!item) return null;

  if (item.expiry < Date.now()) {
    L1_CACHE.delete(key);
    return null;
  }

  return item.value;
}

function setL1(key, value) {
  if (L1_CACHE.size >= L1_MAX) {
    const first = L1_CACHE.keys().next();
    if (!first.done) L1_CACHE.delete(first.value);
  }

  L1_CACHE.set(key, {
    value,
    expiry: Date.now() + L1_TTL,
  });
}

function withDedup(key, fn) {
  const existing = IN_FLIGHT.get(key);
  if (existing) return existing;

  const p = Promise.resolve()
    .then(fn)
    .finally(() => IN_FLIGHT.delete(key));

  IN_FLIGHT.set(key, p);
  return p;
}

function circuit(name) {
  let state = CIRCUITS.get(name);

  if (!state) {
    state = {
      failures: 0,
      openedAt: 0,
      status: "CLOSED",
      latency: [],
    };
    CIRCUITS.set(name, state);
  }

  return state;
}

function allowCircuit(name) {
  const c = circuit(name);

  if (c.status === "OPEN") {
    if (Date.now() - c.openedAt > 60000) {
      c.status = "HALF_OPEN";
      return true;
    }
    return false;
  }

  return true;
}

function recordCircuit(name, success, latency) {
  const c = circuit(name);

  if (latency > 0) {
    c.latency.push(latency);
    if (c.latency.length > 50) c.latency.shift();
  }

  if (success) {
    c.failures = 0;
    c.status = "CLOSED";
    return;
  }

  c.failures += 1;

  if (c.failures >= 5) {
    c.status = "OPEN";
    c.openedAt = Date.now();
  }
}

function adaptiveTimeout(name, base) {
  const c = circuit(name);
  const arr = c.latency;

  if (arr.length < 10) return base;

  const sorted = [...arr].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];

  return p95 > 1500 ? Math.floor(base * 0.8) : base;
}

async function fetchJSON(url, provider, timeoutMs) {
  if (!allowCircuit(provider)) {
    metric("provider_failure", {
      provider,
      error: "circuit_open",
      circuit_open: true,
    });
    return null;
  }

  const start = Date.now();

  try {
    metric("provider_start", { provider, url });

    const resp = await fetch(url, {
      cache: "no-store",
      keepalive: true,
      signal: AbortSignal.timeout(adaptiveTimeout(provider, timeoutMs)),
    });

    if (!resp.ok) {
      recordCircuit(provider, false, Date.now() - start);
      return null;
    }

    const data = await resp.json();

    const latency = Date.now() - start;

    recordCircuit(provider, true, latency);

    metric("provider_success", {
      provider,
      latency_ms: latency,
      bytes: Number(resp.headers.get("content-length") || 0),
    });

    return data;
  } catch (error) {
    const latency = Date.now() - start;

    recordCircuit(provider, false, latency);

    metric("provider_failure", {
      provider,
      latency_ms: latency,
      error: String(error?.message || error),
      circuit_open: false,
    });

    return null;
  }
}

/**
 * @param {string|number} anilistId
 * @returns {Promise<Array>}
 */
export async function fetchAnizipData(anilistId) {
  return withDedup(`anizip:${anilistId}`, async () => {
    const json = await fetchJSON(
      `https://api.ani.zip/mappings?anilist_id=${anilistId}`,
      "anizip",
      2000,
    );

    if (!json?.episodes) return [];

    const values = [];
    for (const k in json.episodes) values.push(json.episodes[k]);

    return values;
  });
}

/**
 * @param {string} title
 * @param {object} extraParams
 * @param {string} apiServerUrl
 * @returns {Promise<string|null>}
 */
export async function searchZoroSlug(
  title,
  extraParams = {},
  apiServerUrl,
) {
  if (!isZoroEnabled()) return null;

  return withDedup(
    `zoro-search:${title}:${JSON.stringify(extraParams)}:${apiServerUrl || ""}`,
    async () => {
      const server =
        apiServerUrl
          ? { url: apiServerUrl, name: "custom" }
          : getLoadBalancedServer();

      if (!server?.url) return null;

      let url = `${server.url}/api/v2/hianime/search?q=${encodeURIComponent(title)}&page=1`;

      if (extraParams.type)
        url += `&type=${encodeURIComponent(extraParams.type.toLowerCase())}`;

      const data = await fetchJSON(url, "zoro_search", 5000);

      const list =
        data?.data?.animes?.length > 0
          ? data.data.animes
          : data?.data?.mostPopularAnimes || [];

      if (!list.length) return null;

      const normalized = title.toUpperCase().replace(/[^A-Z0-9]/g, "");

      let best = null;
      let bestScore = -1;

      for (let i = 0; i < list.length; i++) {
        const anime = list[i];
        const name = String(anime?.name || "")
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "");

        let score = 0;

        if (name === normalized) score += 100;
        else if (name.includes(normalized)) score += 50;

        if (anime?.type === extraParams?.type) score += 25;

        if (score > bestScore) {
          best = anime;
          bestScore = score;
        }
      }

      return bestScore >= 40 ? best?.id || null : null;
    },
  );
}

/**
 * @param {string|number} id
 * @param {string} title
 * @param {object} extraParams
 * @param {string} apiServerUrl
 * @returns {Promise<Array>}
 */
export async function fetchEpisodes(
  id,
  title = "",
  extraParams = {},
  apiServerUrl,
) {
  if (!isZoroEnabled()) return [];

  const server =
    apiServerUrl
      ? { url: apiServerUrl, name: "custom" }
      : getLoadBalancedServer();

  if (!server?.url) return [];

  let finalId = id;

  if (!Number.isNaN(Number(id)) && title) {
    const slug = await searchZoroSlug(title, extraParams, server.url);
    if (slug) finalId = slug;
  }

  const data = await fetchJSON(
    `${server.url}/api/v2/hianime/anime/${finalId}/episodes`,
    "zoro_episodes",
    3000,
  );

  const eps = data?.data?.episodes;
  if (!Array.isArray(eps)) return [];

  const out = new Array(eps.length);

  for (let i = 0; i < eps.length; i++) {
    const ep = eps[i];
    out[i] = {
      number: ep.number,
      id: ep.episodeId,
      title: ep.title,
      isFiller: ep.isFiller,
    };
  }

  return out;
}

/**
 * @param {string} animeName
 * @param {string|number} tmdbId
 * @param {Array<number>} episodeNumbers
 * @returns {Promise<object>}
 */
export async function getEpisodesMetadata(
  animeName,
  tmdbId,
  episodeNumbers,
) {
  try {
    const metadata = await fetchTMDBMetadataForRange(
      animeName,
      episodeNumbers,
      {},
      tmdbId,
    );

    return { success: true, metadata };
  } catch (error) {
    return {
      success: false,
      error: String(error?.message || error),
    };
  }
}

async function resolveHindiEpisodes(match) {
  if (!match?.servers) {
    return {
      episodeNumbers: new Set(),
      list: [],
      providerName: null,
    };
  }

  const entries = [];

  for (const key in match.servers) {
    const folderId = match.servers[key];
    if (folderId) entries.push([key, folderId]);
  }

  if (!entries.length) {
    return {
      episodeNumbers: new Set(),
      list: [],
      providerName: null,
    };
  }

  const results = await Promise.allSettled(
    entries.map(([provider, folder]) =>
      fetchAniflixEpisodes(provider, folder),
    ),
  );

  let best = null;

  for (let i = 0; i < results.length; i++) {
    const r = results[i];

    if (
      r.status === "fulfilled" &&
      Array.isArray(r.value) &&
      r.value.length
    ) {
      best = r.value;
      break;
    }
  }

  if (!best) {
    return {
      episodeNumbers: new Set(),
      list: [],
      providerName: null,
    };
  }

  const numbers = new Set();

  for (let i = 0; i < best.length; i++) {
    const n = Number(best[i]?.episodeNumber);
    if (Number.isFinite(n) && n > 0) numbers.add(n);
  }

  return {
    episodeNumbers: numbers,
    list: best,
    providerName: best[0]?.serverName || null,
  };
}

/**
 * @param {string|number} id
 * @param {boolean} status
 * @param {boolean} refresh
 * @param {string} title
 * @param {string} apiServerUrl
 * @param {object} extraParams
 * @returns {Promise<object>}
 */
export const getEpisodes = async (
  id,
  status,
  refresh = false,
  title = "",
  apiServerUrl,
  extraParams = {},
) => {
  const trace = traceId();
  const cacheKey = `episodes:v3:${id}`;
  const ttl = status ? 900 : 21600;

  try {
    if (!refresh) {
      const l1 = getL1(cacheKey);

      if (l1) {
        metric("cache_hit", { traceId: trace, tier: "L1" });
        return l1;
      }

      metric("cache_miss", { traceId: trace, tier: "L1" });

      if (redis) {
        try {
          const cached = await redis.get(cacheKey);

          if (cached) {
            metric("cache_hit", { traceId: trace, tier: "L2" });

            const parsed = JSON.parse(cached);
            setL1(cacheKey, parsed);
            return parsed;
          }
        } catch { }
      }
    }

    const zoroEnabled = isZoroEnabled();

    const wave1Anizip = fetchAnizipData(id);
    const wave1Aniflix = withDedup(
      `aniflix-id:${id}`,
      () => findAniflixMatchByAnilistId(id),
    ).catch(() => null);
    const wave1Tmdb = getTMDBAnimeInfo(title).catch(() => null);

    const wave2AniflixEpisodes = wave1Aniflix.then((match) =>
      match ? resolveHindiEpisodes(match) : null,
    );

    const wave2Slug = zoroEnabled
      ? searchZoroSlug(title, extraParams, apiServerUrl).catch(() => null)
      : Promise.resolve(null);

    const wave3Zoro = zoroEnabled
      ? wave2Slug.then((slug) =>
        fetchEpisodes(slug || id, "", extraParams, apiServerUrl),
      )
      : Promise.resolve([]);

    const settled = await Promise.allSettled([
      wave1Anizip,
      wave1Tmdb,
      wave2AniflixEpisodes,
      wave3Zoro,
    ]);

    const anizip =
      settled[0].status === "fulfilled" ? settled[0].value : [];
    const tmdb =
      settled[1].status === "fulfilled" ? settled[1].value : null;
    const hindi =
      settled[2].status === "fulfilled" ? settled[2].value : null;
    const zoro =
      settled[3].status === "fulfilled" ? settled[3].value : [];

    const providers = [];

    if (Array.isArray(zoro) && zoro.length) {
      const merged = new Array(zoro.length);

      for (let i = 0; i < zoro.length; i++) {
        const ep = zoro[i];

        merged[i] = {
          ...ep,
          isHindi: Boolean(
            hindi?.episodeNumbers?.has(Number(ep.number)),
          ),
        };
      }

      providers.push({
        providerId: "ZORO",
        episodes: merged,
      });
    }

    if (
      (!providers.length || !zoro.length) &&
      hindi?.list?.length
    ) {
      const eps = new Array(hindi.list.length);

      for (let i = 0; i < hindi.list.length; i++) {
        const ep = hindi.list[i];

        eps[i] = {
          number: Number(ep.episodeNumber),
          title: ep.title || `Episode ${ep.episodeNumber}`,
          id: null,
          img: ep.thumbnail || null,
          description: "",
          isHindi: true,
        };
      }

      providers.push({
        providerId: hindi.providerName || "ANIFLIX",
        episodes: eps,
      });
    }

    let finalEpisodes = providers;

    if (providers.length && anizip.length) {
      try {
        const range = [];
        const src = providers[0].episodes;

        for (let i = 0; i < src.length && i < 100; i++) {
          range.push(src[i].number);
        }

        finalEpisodes = await CombineEpisodeMeta(
          providers,
          anizip,
          title,
          {},
          range,
          tmdb?.tmdbId,
        );
      } catch { }
    }

    const response = {
      episodes: finalEpisodes,
      debugLogs: {
        traceId: trace,
        cached: false,
      },
    };

    setL1(cacheKey, response);

    if (redis && finalEpisodes.length) {
      void redis
        .set(cacheKey, JSON.stringify(response), "EX", ttl)
        .catch(() => { });
    }

    return response;
  } catch (error) {
    return {
      episodes: [],
      error: String(error?.message || error),
      debugLogs: {
        traceId: trace,
      },
    };
  }
};