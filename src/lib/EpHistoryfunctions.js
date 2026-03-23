const STORAGE_KEY = "arise_watch_history";

function getStore() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveStore(store) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

// Key: `${username}::${aniId}::${epNum}`
function makeKey(username, aniId, epNum) {
  return `${username}::${aniId}::${epNum}`;
}

export const getWatchHistory = async (username) => {
  if (!username || typeof window === "undefined") return [];
  const store = getStore();
  return Object.values(store).filter((item) => item.userName === username);
};

export const createWatchEp = async (aniId, epNum, username) => {
  if (!username || typeof window === "undefined") return null;
  const store = getStore();
  const key = makeKey(username, aniId, epNum);
  if (store[key]) return null; // already exists
  store[key] = {
    userName: username,
    aniId: String(aniId),
    epNum: Number(epNum),
    createdAt: new Date().toISOString(),
  };
  saveStore(store);
  return store[key];
};

export const getEpisode = async (aniId, epNum, username) => {
  if (!username || typeof window === "undefined") return undefined;
  const store = getStore();
  const key = makeKey(username, aniId, epNum);
  const item = store[key];
  return item ? [item] : undefined;
};

export const updateEp = async (
  {
    aniId,
    aniTitle,
    epTitle,
    image,
    epId,
    epNum,
    timeWatched,
    duration,
    provider,
    nextepId,
    nextepNum,
    subtype,
    genres,
    isAdult,
  },
  username
) => {
  if (!username || typeof window === "undefined") return;
  const store = getStore();
  const key = makeKey(username, aniId, epNum);
  store[key] = {
    ...(store[key] || {}),
    userName: username,
    aniId: String(aniId) || null,
    aniTitle: aniTitle || null,
    epTitle: epTitle || null,
    image: image || null,
    epId: epId || null,
    epNum: Number(epNum) || null,
    timeWatched: timeWatched || null,
    duration: duration || null,
    provider: provider || null,
    nextepId: nextepId || null,
    nextepNum: nextepNum || null,
    subtype: subtype || "sub",
    genres: Array.isArray(genres) ? genres : [],
    isAdult: Boolean(isAdult),
    createdAt: store[key]?.createdAt || new Date().toISOString(),
  };
  saveStore(store);
};

export const deleteEpisodes = async (data, username) => {
  if (!username || typeof window === "undefined") return;
  const store = getStore();
  let deletedCount = 0;

  if (data.epId) {
    // Delete by epId
    for (const key of Object.keys(store)) {
      if (store[key].userName === username && store[key].epId === data.epId) {
        delete store[key];
        deletedCount++;
        break;
      }
    }
  } else if (data.aniId) {
    // Delete all episodes for an anime
    for (const key of Object.keys(store)) {
      if (
        store[key].userName === username &&
        store[key].aniId === String(data.aniId)
      ) {
        delete store[key];
        deletedCount++;
      }
    }
  } else {
    return { message: "Invalid request, provide epId or aniId" };
  }

  saveStore(store);
  const remainingData = Object.values(store).filter(
    (item) => item.userName === username
  );
  return {
    message: "Removed anime from history",
    remainingData,
    deletedData: { deletedCount },
  };
};
