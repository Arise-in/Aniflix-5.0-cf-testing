const GENRE_KEYWORDS = [
  "action",
  "romance",
  "comedy",
  "horror",
  "thriller",
  "drama",
  "fantasy",
  "sci-fi",
  "mystery",
  "adventure",
  "slice of life",
  "mecha",
  "sports",
  "shounen",
  "shoujo",
  "isekai",
  "supernatural",
  "magic",
  "school",
  "military",
  "seinen",
  "josei",
  "psychological",
];

const MOOD_KEYWORDS = [
  "sad",
  "happy",
  "dark",
  "uplifting",
  "cozy",
  "exciting",
  "scary",
  "emotional",
  "chill",
  "intense",
  "feel good",
  "heartwarming",
  "depressing",
  "mind-bending",
  "nostalgic",
  "hype",
  "bored",
  "cry",
  "laugh",
  "relaxing",
  "adrenaline",
  "serious",
  "mature",
  "fun",
];

const RECOMMEND_KEYWORDS = [
  "recommend",
  "suggest",
  "what should",
  "give me",
  "similar to",
  "like",
  "best anime",
  "top anime",
  "good anime",
  "show me",
];

const SEASON_KEYWORDS = [
  "season",
  "sequel",
  "prequel",
  "continuation",
  "next season",
  "part 2",
  "watch order",
  "what order",
  "how many seasons",
];

const DUB_KEYWORDS = [
  "dub",
  "dubbed",
  "english dub",
  "hindi dub",
  "sub or dub",
  "available in english",
  "dub available",
];

export function preParseIntent(message) {
  const lower = String(message || "").toLowerCase();

  if (
    lower.includes("scene") ||
    lower.includes("screenshot") ||
    lower.includes("identify") ||
    lower.includes("what anime is this")
  ) {
    return { intent: "SCENE_SEARCH", confidence: 0.8, genres: [] };
  }

  if (DUB_KEYWORDS.some((keyword) => lower.includes(keyword))) {
    return { intent: "DUB_QUERY", confidence: 0.8, genres: [] };
  }

  if (SEASON_KEYWORDS.some((keyword) => lower.includes(keyword))) {
    return { intent: "SEASON_QUERY", confidence: 0.8, genres: [] };
  }

  const matchedGenres = GENRE_KEYWORDS.filter((keyword) =>
    lower.includes(keyword),
  );

  // Specific Mood Mapping to provide better search results
  if (
    lower.includes("emotional") ||
    lower.includes("cry") ||
    lower.includes("sad") ||
    lower.includes("depressing") ||
    lower.includes("make it hurt")
  ) {
    if (!matchedGenres.includes("drama")) matchedGenres.push("drama");
  } else if (lower.includes("laugh") || lower.includes("funny")) {
    if (!matchedGenres.includes("comedy")) matchedGenres.push("comedy");
  } else if (lower.includes("scary") || lower.includes("horror")) {
    if (!matchedGenres.includes("horror")) matchedGenres.push("horror");
  }

  if (matchedGenres.length > 0) {
    return { intent: "GENRE_SEARCH", confidence: 0.72, genres: matchedGenres };
  }

  if (MOOD_KEYWORDS.some((keyword) => lower.includes(keyword))) {
    return { intent: "MOOD_SEARCH", confidence: 0.7, genres: matchedGenres };
  }

  if (RECOMMEND_KEYWORDS.some((keyword) => lower.includes(keyword))) {
    return { intent: "RECOMMENDATION", confidence: 0.7, genres: matchedGenres };
  }

  if (
    lower.startsWith("what is") ||
    lower.startsWith("tell me about") ||
    lower.startsWith("info on") ||
    lower.startsWith("who is")
  ) {
    return { intent: "TITLE_LOOKUP", confidence: 0.6, genres: matchedGenres };
  }

  return { intent: "CASUAL_CHAT", confidence: 0.5, genres: matchedGenres };
}

export function estimateIntent(text) {
  return preParseIntent(text).intent;
}
