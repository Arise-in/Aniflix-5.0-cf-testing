const BUFFER_KEY = "aniflix_sense_history_v2";
const MAX_BUFFER = 500; // Increased significantly for 'unlimited' feel while staying within localStorage limits

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function saveToBuffer(threadMessages, metadata = {}) {
  if (!canUseStorage() || !threadMessages?.length) return;

  const cleanThread = threadMessages.filter(m => !m.isThinking && (m.content || m.imageUrl || m.sceneResult || m.results));
  if (!cleanThread.length) return;

  const buffer = getBuffer();
  
  const firstUser = cleanThread.find(m => m.role === "user");
  if (!firstUser) return;

  // Use a stable session ID if provided, or the timestamp of the first message
  const sessionId = metadata.sessionId || `session-${cleanThread[0].id || Date.now()}`;
  
  const existingIndex = buffer.findIndex(e => e.id === sessionId);

  const sessionEntry = {
    id: sessionId,
    subject: firstUser.content || "Image Search",
    messages: cleanThread,
    userGenres: Array.isArray(metadata.userGenres) ? metadata.userGenres : [],
    ts: Date.now(),
  };

  if (existingIndex !== -1) {
    buffer[existingIndex] = sessionEntry;
  } else {
    buffer.push(sessionEntry);
  }

  if (buffer.length > MAX_BUFFER) {
    buffer.splice(0, buffer.length - MAX_BUFFER);
  }

  localStorage.setItem(BUFFER_KEY, JSON.stringify(buffer));
}

export function getBuffer() {
  if (!canUseStorage()) return [];

  try {
    return JSON.parse(localStorage.getItem(BUFFER_KEY) || "[]");
  } catch {
    return [];
  }
}

export function getRecentContext(n = 6) {
  const buffer = getBuffer();
  const lastSession = buffer[buffer.length - 1];
  if (!lastSession) return "";

  return lastSession.messages
    .slice(-n)
    .map(
      (m) =>
        `${m.role === "user" ? "User" : "Aniflix Sense"}: ${m.content}`,
    )
    .join("\n\n");
}

export function getUserPreferences() {
  const buffer = getBuffer();
  const genres = buffer.flatMap((entry) => entry.userGenres || []);
  const frequency = genres.reduce((accumulator, genre) => {
    const key = String(genre || "").trim();
    if (!key) return accumulator;
    return { ...accumulator, [key]: (accumulator[key] || 0) + 1 };
  }, {});

  return Object.entries(frequency)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([genre]) => genre);
}
