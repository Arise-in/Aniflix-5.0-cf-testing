const VIEWER_ID_STORAGE_KEY = "arise:edge-stats-viewer-id";
const ABLY_CLIENT_PROMISE_KEY = "__ariseAblyRealtimeClientPromise";
const STATS_PATH = "/api/anime/stats";

function parsePositiveInteger(value, fallback = 0) {
  const num = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function normalizeAnimeId(value) {
  return String(value || "").trim();
}

function getWorkerBaseUrl() {
  const raw = String(process.env.NEXT_PUBLIC_API_WORKER_URL || "").trim();
  return raw ? raw.replace(/\/+$/, "") : "";
}

function buildStatsUrl(searchParams) {
  const params = new URLSearchParams();
  Object.entries(searchParams || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    params.set(key, String(value));
  });

  const base = getWorkerBaseUrl();
  const query = params.toString();
  const suffix = query ? `?${query}` : "";
  return base ? `${base}${STATS_PATH}${suffix}` : `${STATS_PATH}${suffix}`;
}

function normalizeStatsPayload(payload, fallback = {}) {
  const animeId = normalizeAnimeId(payload?.animeId || fallback.animeId);
  const epNum = parsePositiveInteger(payload?.epNum ?? fallback.epNum, 0);
  const views = parsePositiveInteger(payload?.views, -1);
  const episodeViews = parsePositiveInteger(payload?.episodeViews, -1);
  const likes = parsePositiveInteger(payload?.likes, -1);
  const collections = parsePositiveInteger(payload?.collections, -1);

  const out = { animeId };

  if (epNum > 0) out.epNum = epNum;

  if (views >= 0) out.views = views;
  else if (fallback.views !== undefined)
    out.views = parsePositiveInteger(fallback.views, 0);

  if (episodeViews >= 0) out.episodeViews = episodeViews;
  else if (fallback.episodeViews !== undefined)
    out.episodeViews = parsePositiveInteger(fallback.episodeViews, 0);

  if (likes >= 0) out.likes = likes;
  else if (fallback.likes !== undefined)
    out.likes = parsePositiveInteger(fallback.likes, 0);

  if (collections >= 0) out.collections = collections;
  else if (fallback.collections !== undefined)
    out.collections = parsePositiveInteger(fallback.collections, 0);

  if (typeof payload?.liked === "boolean") out.liked = payload.liked;
  else if (typeof fallback.liked === "boolean") out.liked = fallback.liked;

  if (typeof payload?.counted === "boolean") out.counted = payload.counted;
  else if (typeof fallback.counted === "boolean")
    out.counted = fallback.counted;

  out.reason = payload?.reason || fallback.reason || null;

  return out;
}

async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function getAnonymousViewerId() {
  if (typeof window === "undefined") return "server";

  try {
    const existing = window.localStorage.getItem(VIEWER_ID_STORAGE_KEY);
    if (existing) return existing;

    let generated;
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      generated = crypto.randomUUID();
    } else if (
      typeof crypto !== "undefined" &&
      typeof crypto.getRandomValues === "function"
    ) {
      const array = new Uint8Array(16);
      crypto.getRandomValues(array);
      const hex = Array.from(array, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      generated = `${Date.now()}-${hex}`;
    } else {
      generated = `${Date.now()}-${Date.now().toString(36)}`;
    }

    window.localStorage.setItem(VIEWER_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `anon-${Date.now()}`;
  }
}

async function getAblyClient() {
  if (typeof window === "undefined") return null;

  const subscribeKey = String(
    process.env.NEXT_PUBLIC_ABLY_SUBSCRIBE_KEY || "",
  ).trim();
  if (!subscribeKey) {
    console.warn(
      "Ably subscribe key missing (NEXT_PUBLIC_ABLY_SUBSCRIBE_KEY). Real-time stats updates are disabled.",
    );
    return null;
  }

  const globalScope = window;
  if (!globalScope[ABLY_CLIENT_PROMISE_KEY]) {
    globalScope[ABLY_CLIENT_PROMISE_KEY] = import("ably")
      .then((module) => {
        const Ably = module.default ?? module;
        return new Ably.Realtime({
          key: subscribeKey,
          clientId: getAnonymousViewerId(),
          autoConnect: typeof window !== "undefined",
        });
      })
      .catch((err) => {
        console.error("Failed to initialize Ably Realtime:", err);
        return null;
      });
  }

  try {
    const client = await globalScope[ABLY_CLIENT_PROMISE_KEY];
    if (!client) throw new Error("Ably client is null");
    return client;
  } catch (err) {
    console.error("Ably client resolution failed:", err);
    return null;
  }
}

export async function fetchAnimeStats(animeId, options = {}) {
  const safeAnimeId = normalizeAnimeId(animeId);
  if (!safeAnimeId) return null;

  const response = await fetch(
    buildStatsUrl({
      animeId: safeAnimeId,
      epNum: options.epNum ?? undefined,
      uid: options.uid || undefined,
      viewerId: options.viewerId || getAnonymousViewerId(),
      fallbackViews: options.fallbackViews ?? 0,
      fallbackEpisodeViews: options.fallbackEpisodeViews ?? 0,
      fallbackLikes: options.fallbackLikes ?? 0,
      fallbackCollections: options.fallbackCollections ?? 0,
    }),
    {
      cache: "no-store",
      credentials: "omit",
    },
  );

  const json = await readJsonSafe(response);
  if (!response.ok || !json) {
    return normalizeStatsPayload(
      { animeId: safeAnimeId },
      {
        animeId: safeAnimeId,
        epNum: options.epNum ?? 0,
        views: options.fallbackViews ?? 0,
        episodeViews: options.fallbackEpisodeViews ?? 0,
        likes: options.fallbackLikes ?? 0,
        collections: options.fallbackCollections ?? 0,
      },
    );
  }

  return normalizeStatsPayload(json, {
    animeId: safeAnimeId,
    epNum: options.epNum ?? 0,
    views: options.fallbackViews ?? 0,
    episodeViews: options.fallbackEpisodeViews ?? 0,
    likes: options.fallbackLikes ?? 0,
    collections: options.fallbackCollections ?? 0,
  });
}

export async function recordAnimeView(animeId, options = {}) {
  const safeAnimeId = normalizeAnimeId(animeId);
  if (!safeAnimeId) {
    return normalizeStatsPayload(
      { animeId: safeAnimeId, counted: false },
      { animeId: safeAnimeId, views: options.fallbackViews ?? 0 },
    );
  }

  const response = await fetch(buildStatsUrl(), {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "view",
      animeId: safeAnimeId,
      epNum: options.epNum ?? null,
      uid: options.uid || null,
      viewerId: getAnonymousViewerId(),
      fallbackViews: options.fallbackViews ?? 0,
      fallbackEpisodeViews: options.fallbackEpisodeViews ?? 0,
      fallbackLikes: options.fallbackLikes ?? 0,
      fallbackCollections: options.fallbackCollections ?? 0,
    }),
  });

  const json = await readJsonSafe(response);
  return normalizeStatsPayload(json || { animeId: safeAnimeId }, {
    animeId: safeAnimeId,
    epNum: options.epNum ?? 0,
    views: options.fallbackViews ?? 0,
    episodeViews: options.fallbackEpisodeViews ?? 0,
    likes: options.fallbackLikes ?? 0,
    collections: options.fallbackCollections ?? 0,
  });
}

export async function toggleAnimeLikeEdge(animeId, uid, options = {}) {
  const safeAnimeId = normalizeAnimeId(animeId);
  const safeUid = String(uid || "").trim();
  const viewerId = getAnonymousViewerId();

  if (!safeAnimeId || (!safeUid && !viewerId)) {
    return normalizeStatsPayload(
      { animeId: safeAnimeId, liked: false },
      { animeId: safeAnimeId, likes: options.fallbackLikes ?? 0 },
    );
  }

  const response = await fetch(buildStatsUrl(), {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "toggle_like",
      animeId: safeAnimeId,
      uid: safeUid || null,
      viewerId: viewerId,
      fallbackViews: options.fallbackViews ?? 0,
      fallbackLikes: options.fallbackLikes ?? 0,
      fallbackCollections: options.fallbackCollections ?? 0,
    }),
  });

  const json = await readJsonSafe(response);
  return normalizeStatsPayload(json || { animeId: safeAnimeId }, {
    animeId: safeAnimeId,
    views: options.fallbackViews ?? 0,
    likes: options.fallbackLikes ?? 0,
    collections: options.fallbackCollections ?? 0,
  });
}

export async function getAnimeLikeState(animeId, uid, options = {}) {
  const stats = await fetchAnimeStats(animeId, {
    ...options,
    uid: uid || null,
    viewerId: getAnonymousViewerId(),
  });
  return stats?.liked === true;
}

export function subscribeToAnimeStatsEdge(animeId, callback, options = {}) {
  const safeAnimeId = normalizeAnimeId(animeId);
  if (!safeAnimeId || typeof callback !== "function") return () => {};

  let disposed = false;
  let channel = null;
  let listener = null;

  const initialFallback = {
    animeId: safeAnimeId,
    views: options.fallbackViews ?? 0,
    likes: options.fallbackLikes ?? 0,
    collections: options.fallbackCollections ?? 0,
  };

  Promise.resolve()
    .then(() => fetchAnimeStats(safeAnimeId, options))
    .then((stats) => {
      if (disposed || !stats) return;
      callback(normalizeStatsPayload(stats, initialFallback));
    })
    .catch(() => {});

  Promise.resolve()
    .then(() => getAblyClient())
    .then((client) => {
      if (disposed || !client) return;

      channel = client.channels.get(`anime:stats:${safeAnimeId}`);
      listener = (message) => {
        const next = normalizeStatsPayload(message?.data, {
          animeId: safeAnimeId,
        });
        if (!next.animeId || next.animeId !== safeAnimeId) return;
        callback(next);
      };
      channel.subscribe("stats.update", listener);
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (channel && listener) {
      channel.unsubscribe("stats.update", listener);
    }
  };
}
