const FIRESTORE_PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "arise-crew";
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents`;
const MAX_SAMPLE_ITEMS = 6;
const MAX_COLLECTION_ITEMS = 18;

function buildFirestorePath(segments) {
  return segments.map((segment) => encodeURIComponent(String(segment))).join("/");
}

function parseFirestoreValue(value) {
  if (!value || typeof value !== "object") return null;

  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return Boolean(value.booleanValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("referenceValue" in value) return value.referenceValue;

  if ("arrayValue" in value) {
    return Array.isArray(value.arrayValue?.values)
      ? value.arrayValue.values.map((entry) => parseFirestoreValue(entry))
      : [];
  }

  if ("mapValue" in value) {
    const fields = value.mapValue?.fields || {};
    return Object.fromEntries(
      Object.entries(fields).map(([key, entry]) => [key, parseFirestoreValue(entry)]),
    );
  }

  return null;
}

function parseFirestoreDocument(document) {
  if (!document?.name) return null;

  const fields = document.fields || {};
  return {
    id: String(document.name).split("/").pop() || "",
    ...Object.fromEntries(
      Object.entries(fields).map(([key, value]) => [key, parseFirestoreValue(value)]),
    ),
  };
}

async function fetchFirestoreJson(path, idToken, searchParams = "") {
  const separator = searchParams ? `?${searchParams}` : "";
  const response = await fetch(`${FIRESTORE_BASE_URL}/${path}${separator}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error?.message || "Could not read user library context.");
  }

  return response.json();
}

async function fetchDocument(path, idToken) {
  const json = await fetchFirestoreJson(path, idToken);
  return parseFirestoreDocument(json);
}

async function fetchCollection(path, idToken, pageSize = MAX_COLLECTION_ITEMS) {
  const json = await fetchFirestoreJson(path, idToken, `pageSize=${pageSize}`);
  return Array.isArray(json?.documents) ? json.documents.map((entry) => parseFirestoreDocument(entry)).filter(Boolean) : [];
}

function extractTitle(entry) {
  const nestedAnime = entry?.animeData || entry?.media || {};
  return (
    entry?.title ||
    entry?.name ||
    nestedAnime?.title ||
    nestedAnime?.name ||
    nestedAnime?.english ||
    nestedAnime?.romaji ||
    nestedAnime?.userPreferred ||
    ""
  );
}

function extractGenres(entry) {
  const nestedAnime = entry?.animeData || entry?.media || {};
  const directGenres = entry?.genres || entry?.genre || nestedAnime?.genres || nestedAnime?.genre || [];
  if (!Array.isArray(directGenres)) return [];
  return directGenres
    .map((genre) => String(genre || "").trim())
    .filter(Boolean);
}

function extractFormat(entry) {
  const nestedAnime = entry?.animeData || entry?.media || {};
  return entry?.format || entry?.type || nestedAnime?.format || nestedAnime?.type || null;
}

function extractImage(entry) {
  const nestedAnime = entry?.animeData || entry?.media || {};
  return (
    entry?.coverImage ||
    entry?.posterImage ||
    entry?.image ||
    nestedAnime?.coverImage ||
    nestedAnime?.posterImage ||
    nestedAnime?.image ||
    null
  );
}

function extractDate(entry) {
  return (
    entry?.updatedAt ||
    entry?.addedAt ||
    entry?.lastWatched ||
    entry?.startedAt ||
    entry?.createdAt ||
    null
  );
}

function toSampleEntry(entry) {
  const title = String(extractTitle(entry) || "").trim();
  if (!title) return null;

  return {
    id: entry?.animeId || entry?.id || title,
    title,
    status: entry?.status || null,
    genres: extractGenres(entry),
    format: extractFormat(entry),
    score: Number(entry?.score) || null,
    image: extractImage(entry),
    updatedAt: extractDate(entry),
    progress: Number(entry?.progress) || null,
    episodesWatched: Number(entry?.episodesWatched) || null,
  };
}

function sortByMostRecent(left, right) {
  const leftTime = Date.parse(extractDate(left) || "") || 0;
  const rightTime = Date.parse(extractDate(right) || "") || 0;
  return rightTime - leftTime;
}

function sliceSamples(items) {
  return items
    .slice()
    .sort(sortByMostRecent)
    .map((entry) => toSampleEntry(entry))
    .filter(Boolean)
    .slice(0, MAX_SAMPLE_ITEMS);
}

function collectTopGenres(groups) {
  const frequency = new Map();

  groups
    .flat()
    .forEach((entry) => {
      extractGenres(entry).forEach((genre) => {
        const key = String(genre || "").trim();
        if (!key) return;
        frequency.set(key, (frequency.get(key) || 0) + 1);
      });
    });

  return [...frequency.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([genre]) => genre);
}

function findStatusItems(statusDocs, status) {
  return statusDocs.filter((entry) => String(entry?.status || "").toLowerCase() === status);
}

export async function getUserLibraryContext({ idToken, uid, requester = null }) {
  if ((!idToken || !uid) && process.env.NODE_ENV === "development") {
    // Local dev context injection fallback when auth fails
    return {
      userId: "local-dev",
      userName: "Dev User",
      stats: {
        watching: 2,
        planned: 5,
        completed: 100,
        dropped: 0,
      },
      topGenres: ["Action", "Fantasy", "Shounen"],
      recentlyWatched: [
        { name: "Solo Leveling", episodes: 12 },
        { name: "Jujutsu Kaisen", episodes: 47 }
      ],
      favorites: ["Naruto", "Attack on Titan", "One Piece"]
    };
  }

  if (!idToken || !uid) return null;

  try {
    const userPath = buildFirestorePath(["users", uid]);
    const [profile, animeStatusDocs, watchlistDocs, favoritesDocs, watchHistoryDocs] = await Promise.all([
      fetchDocument(userPath, idToken),
      fetchCollection(buildFirestorePath(["users", uid, "animeStatus"]), idToken),
      fetchCollection(buildFirestorePath(["users", uid, "watchlist"]), idToken),
      fetchCollection(buildFirestorePath(["users", uid, "favorites"]), idToken),
      fetchCollection(buildFirestorePath(["users", uid, "watchHistory"]), idToken),
    ]);

    const watching = findStatusItems(animeStatusDocs, "watching");
    const planned = findStatusItems(animeStatusDocs, "planned");
    const completed = findStatusItems(animeStatusDocs, "completed");
    const paused = findStatusItems(animeStatusDocs, "paused");
    const dropped = findStatusItems(animeStatusDocs, "dropped");
    const rewatching = findStatusItems(animeStatusDocs, "rewatching");
    const topGenres = collectTopGenres([
      animeStatusDocs,
      watchlistDocs,
      favoritesDocs,
      watchHistoryDocs,
    ]);

    return {
      profile: {
        uid,
        username: profile?.username || null,
        displayName:
          profile?.name ||
          profile?.displayName ||
          requester?.displayName ||
          requester?.email?.split("@")?.[0] ||
          "you",
        email: requester?.email || profile?.email || null,
      },
      counts: {
        watchlist: watchlistDocs.length,
        favorites: favoritesDocs.length,
        watchHistory: watchHistoryDocs.length,
        watching: watching.length,
        planned: planned.length,
        completed: completed.length,
        paused: paused.length,
        dropped: dropped.length,
        rewatching: rewatching.length,
      },
      interests: {
        topGenres,
      },
      shelves: {
        watchlist: sliceSamples(watchlistDocs),
        favorites: sliceSamples(favoritesDocs),
        watching: sliceSamples(watching),
        planned: sliceSamples(planned),
        completed: sliceSamples(completed),
        paused: sliceSamples(paused),
        dropped: sliceSamples(dropped),
        rewatching: sliceSamples(rewatching),
        recentHistory: sliceSamples(watchHistoryDocs),
      },
    };
  } catch (error) {
    console.error("[userLibraryContext]", error);
    return null;
  }
}
