import { AdvancedSearch } from "@/lib/Anilistfunctions";
import { fetchMiruroInfo } from "@/lib/miruro";
import {
  genreOptions,
  moodOptions,
  tagsOptions,
} from "@/components/catalogcomponent/options";
import { buildWatchUrl } from "@/utils/watchUrl";
import { getAniflixData } from "@/utils/aniflixFetcher";
import {
  buildAssistantSystemPrompt,
  assistantBrand,
  assistantSkillDefinitions,
} from "@/lib/ai/assistantSkills";

const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const CLOUDFLARE_AI_MODEL =
  process.env.CLOUDFLARE_AI_MODEL || "@cf/meta/llama-3.1-8b-instruct";
const MAX_CARD_COUNT = 8;
const TRACE_MOE_MIN_CONFIDENCE = 0.78;
const TRACE_MOE_SOFT_CONFIDENCE = 0.62;
const MODEL_HISTORY_LIMIT = 6;
const SEARCH_STOPWORDS = new Set([
  "anime",
  "show",
  "shows",
  "something",
  "really",
  "actually",
  "please",
  "want",
  "need",
  "with",
  "that",
  "this",
  "like",
  "good",
  "best",
  "give",
  "make",
  "watch",
  "watching",
  "tonight",
  "today",
  "hits",
]);
let cachedAniflixContextPromise = null;

const genreLookup = new Map(
  genreOptions.map((entry) => [normalizeSearchText(entry.value), entry.value]),
);
const tagLookup = new Map(
  tagsOptions.map((entry) => [normalizeSearchText(entry.value), entry.value]),
);

function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectResponseLanguage(prompt, history = []) {
  const sample = [
    prompt,
    ...(Array.isArray(history)
      ? history.slice(-2).map((entry) => entry?.content)
      : []),
  ]
    .join(" ")
    .trim();

  if (!sample) {
    return { code: "en", label: "English" };
  }

  if (/[\u0900-\u097F]/.test(sample)) return { code: "hi", label: "Hindi" };
  if (
    /\b(kya|mujhe|chahiye|batao|dekhna|dekhne|wala|waali|kaunsa|kaun sa|acha|accha|hindi dub)\b/i.test(
      sample,
    )
  ) {
    return { code: "hi-en", label: "Hinglish" };
  }
  if (/[\u0600-\u06FF]/.test(sample)) return { code: "ar", label: "Arabic" };
  if (/[\u3040-\u30FF\u4E00-\u9FFF]/.test(sample))
    return { code: "ja", label: "Japanese" };
  if (
    /\b(hola|quiero|recomienda|busca|anime de|muestrame|muestrame)\b/i.test(
      sample,
    )
  )
    return { code: "es", label: "Spanish" };
  if (/\b(salut|bonjour|cherche|recommande|anime avec)\b/i.test(sample))
    return { code: "fr", label: "French" };
  if (/\b(ola|olá|quero|procura|recomenda)\b/i.test(sample))
    return { code: "pt", label: "Portuguese" };
  if (/\b(halo|cari|rekomendasi|anime yang)\b/i.test(sample))
    return { code: "id", label: "Indonesian" };

  return { code: "en", label: "English" };
}

function getCachedAniflixContext() {
  if (!cachedAniflixContextPromise) {
    cachedAniflixContextPromise = (async () => {
      const data = await getAniflixData();
      return {
        data,
        indexes: buildAniflixIndexes(data),
      };
    })().catch((error) => {
      cachedAniflixContextPromise = null;
      throw error;
    });
  }

  return cachedAniflixContextPromise;
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function titleFromMedia(media) {
  return (
    media?.title?.english ||
    media?.title?.romaji ||
    media?.title?.userPreferred ||
    media?.name ||
    media?.jname ||
    "Untitled anime"
  );
}

function toPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return `${Math.round(num * 1000) / 10}%`;
}

function formatTimestamp(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function escapeJsonString(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return '""';
  }
}

function safeParseLooseJson(value) {
  const text = String(value || "").trim();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function arrayBufferToDataUrl(arrayBuffer, contentType = "image/jpeg") {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

function detectRequestedCount(prompt) {
  const match = String(prompt || "").match(/\b([1-8])\b/);
  if (!match) return 6;
  return Math.min(MAX_CARD_COUNT, Math.max(3, Number(match[1]) || 6));
}

function detectSortMode(prompt) {
  const text = normalizeSearchText(prompt);
  if (/\b(best|highest rated|top rated|masterpiece|top)\b/.test(text))
    return "SCORE_DESC";
  if (/\b(today|tonight|trending|hot|new|right now|currently)\b/.test(text))
    return "TRENDING_DESC";
  return "POPULARITY_DESC";
}

function detectGenres(prompt) {
  const text = normalizeSearchText(prompt);
  const matches = [];

  for (const [normalized, value] of genreLookup.entries()) {
    if (!normalized) continue;
    const matcher = new RegExp(
      `(^| )${normalized.replace(/[.*+?^${}()|[\]]/g, "$&")}( |$)`,
    );
    if (matcher.test(text)) {
      matches.push(value);
    }
  }

  return [...new Set(matches)];
}

function detectTags(prompt) {
  const text = normalizeSearchText(prompt);
  const matches = [];

  for (const [normalized, value] of tagLookup.entries()) {
    if (!normalized || normalized.length < 4) continue;
    const matcher = new RegExp(
      `(^| )${normalized.replace(/[.*+?^${}()|[\]]/g, "$&")}( |$)`,
    );
    if (matcher.test(text)) {
      matches.push(value);
    }
  }

  return [...new Set(matches)];
}

function detectMoodSignals(prompt) {
  const text = normalizeSearchText(prompt);
  const keywords = {
    lofi: ["lofi", "lo fi", "rainy", "late night"],
    sad: ["sad", "cry", "heartbreak", "emotional"],
    hype: ["hype", "high octane", "adrenaline", "energy"],
    cozy: ["cozy", "comfort", "comfy", "soft"],
    dark: ["dark", "gritty", "bleak", "disturbing"],
  };

  return moodOptions.filter((mood) => {
    const list = keywords[mood.value] || [];
    return list.some((keyword) => text.includes(keyword));
  });
}

function detectFormat(prompt) {
  const text = normalizeSearchText(prompt);
  if (/\bmovie|film\b/.test(text)) return "MOVIE";
  if (/\bova\b/.test(text)) return "OVA";
  if (/\bona\b/.test(text)) return "ONA";
  if (/\bspecial\b/.test(text)) return "SPECIAL";
  if (/\btv short\b/.test(text)) return "TV_SHORT";
  if (/\btv\b/.test(text)) return "TV";
  return null;
}

function wantsHindiResults(prompt) {
  const text = normalizeSearchText(prompt);
  return /\b(hindi|dub|dubbed|english dub)\b/.test(text);
}

function isGeneralChatPrompt(prompt) {
  const text = normalizeSearchText(prompt);
  if (!text) return false;

  // Standard greetings
  if (/^(hi|hello|hey|yo|sup|namaste|salam|hola|bonjour|good\s+(morning|afternoon|evening|day))\b/.test(text)) {
    return true;
  }

  // Casual chatter and conversational questions
  const chatPatterns = [
    /\b(how are you|whats up|how is it going|how's it going|how are things|how you doing|doing well)\b/,
    /\b(who are you|introduce yourself|your name|what is your name|who is this|who am i speaking to)\b/,
    /\b(what can you do|how can you help|what do you do|your features|help me use|how do you work)\b/,
    /\b(are you (real|an ai|human|a bot|robot))\b/,
    /\b(thanks|thank you|ty|thx|great|awesome|cool|perfect|ok|okay|nice)\b/,
    /\b(tell me a joke|tell me a story|tell me about yourself|tell me about you)\b/,
    /\b(who is|who are|tell me about|why did|how did|what did|where is|when does|what happens in|what is the plot of|what is the story of)\b/,
    /\b(chat|chats|chatting|talk|talks|talking|speak|speaks|speaking|converse|discuss|question|answer|ask|think|thinks|thinking|feel|feels|feeling|felt|believe|believes|believing)\b/,
    /\b(is there (uzumaki|gojo|levi|luffy|zoro|sukuna|makima|hinata|aizen|naruto) here)\b/,
    // Feeling and physical states (e.g., feels hot, i'm bored, feeling tired)
    /\b(i am|i'm|feel|feels|feeling|felt)\s+(hot|cold|warm|cool|tired|sleepy|bored|hungry|sad|happy|excited|scared|worried|sick|fine|good|bad)\b/,
    // Casual talk about weather or atmosphere
    /\b(weather|raining|rainy|sunny|windy|stormy|cloudy|too hot|so hot|too cold)\b/,
    // Identity or character nature questions
    /\b(character|charecter|anime character|anime charecter|fictional|real life|real world)\b/,
  ];

  if (chatPatterns.some((pattern) => pattern.test(text))) {
    return true;
  }

  // If they are asking a generic question like "who is Sasuke" or "what is a death note" (without search keywords)
  if (/^(who|what|why|how|where|when|is|are|am|aren'?t|isn'?t|was|were|do|does|did|can|could|should|would|will|you|your|arnt|arent)\b/.test(text) && !/\b(search|find|recommend|suggest|show|list|watch|play|stream|episode|episodes|hindi|dubbed?|season|seasons|track|card|cards|detail|details|anilist|aniflix)\b/.test(text)) {
    return true;
  }

  return false;
}

function isUserLibraryPrompt(prompt) {
  const text = normalizeSearchText(prompt);
  if (!text) return false;

  const patterns = [
    /\b(my\s+(saved|saved list|saved lists|saved shelf|watchlist|watch list|favorites|favourites|library|anime list|history|recently watched|taste|interests))\b/,
    /\b(what\s+(is|are)\s+in\s+my\s+(saved list|saved lists|watchlist|watch list|favorites|favourites|library))\b/,
    /\b(what\s+am\s+i\s+watching)\b/,
    /\b(what\s+did\s+i\s+save)\b/,
    /\b(show\s+me\s+my\s+(watchlist|favorites|favourites|saved list|library|history))\b/,
    /\b(which\s+anime\s+do\s+i\s+have\s+saved)\b/,
  ];

  return patterns.some((pattern) => pattern.test(text));
}

function inferIntent({ prompt, hasImage, sceneSearch }) {
  if (hasImage || sceneSearch) return "scene-search";
  if (isUserLibraryPrompt(prompt)) return "user-library";
  if (isGeneralChatPrompt(prompt)) return "general-chat";

  const text = normalizeSearchText(prompt);
  const genres = detectGenres(prompt);
  const tags = detectTags(prompt);
  const moods = detectMoodSignals(prompt);

  if (
    genres.length > 0 ||
    tags.length > 0 ||
    moods.length > 0 ||
    /\b(recommend|suggest|what should i watch|what to watch|i want|show me|give me|today|tonight|mood)\b/.test(
      text,
    )
  ) {
    return "recommend";
  }

  return "search";
}

function extractSearchCore(prompt) {
  const raw = String(prompt || "").trim();
  if (!raw) return "";

  const withoutGeneric = raw
    .replace(
      /\b(show|find|search|recommend|suggest|give|watch|anime|please|me|i|want|need|today|tonight|something|with|for|top|best)\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();

  return withoutGeneric || raw;
}

function buildAniflixIndexes(aniflixData) {
  const byAnilistId = new Map();
  const byTitle = new Map();

  for (const item of aniflixData) {
    if (item?.anilist_id) {
      byAnilistId.set(String(item.anilist_id), item);
    }

    const nameKey = normalizeSearchText(item?.name || "");
    const jnameKey = normalizeSearchText(item?.jname || "");
    if (nameKey) byTitle.set(nameKey, item);
    if (jnameKey) byTitle.set(jnameKey, item);
  }

  return { byAnilistId, byTitle };
}

function createAniListCard(media, aniflixMatch = null) {
  const animeId = aniflixMatch
    ? `a${aniflixMatch.aid}`
    : String(media?.id || "");
  const watchAnimeId = aniflixMatch
    ? `a${aniflixMatch.aid}`
    : String(media?.id || "");
  const score = Number(media?.averageScore)
    ? (Number(media.averageScore) / 10).toFixed(1)
    : null;
  const description = stripHtml(media?.description);

  return {
    key: animeId,
    title: titleFromMedia(media),
    subtitle: aniflixMatch ? "AniList + Aniflix" : "AniList",
    posterImage:
      media?.coverImage?.extraLarge || media?.coverImage?.large || null,
    bannerImage: media?.bannerImage || null,
    description: description ? description.slice(0, 220) : "",
    genres: Array.isArray(media?.genres) ? media.genres.slice(0, 4) : [],
    format: media?.format || null,
    episodes: Number(media?.episodes) || null,
    status: media?.status || null,
    score,
    anilistId: String(media?.id || ""),
    aniflixAid: aniflixMatch ? String(aniflixMatch.aid) : null,
    infoHref: aniflixMatch
      ? `/anime/info/a${aniflixMatch.aid}`
      : `/anime/info/${media?.id}`,
    watchHref: buildWatchUrl({
      animeId: watchAnimeId,
      episodeNumber: 1,
      type: aniflixMatch ? "hindi" : "sub",
    }),
    sourceLabel: aniflixMatch ? "Available on Aniflix" : "AniList detail match",
    hindiReady: Boolean(aniflixMatch),
  };
}

function createAniflixOnlyCard(item) {
  return {
    key: `a${item.aid}`,
    title: item?.name || item?.jname || "Untitled anime",
    subtitle: "Aniflix only",
    posterImage: item?.poster?.[0] || null,
    bannerImage: item?.banner?.[0] || null,
    description: stripHtml(item?.synopsis || "").slice(0, 220),
    genres: Array.isArray(item?.genre) ? item.genre.slice(0, 4) : [],
    format: item?.type || null,
    episodes: Number(item?.total_episodes) || null,
    status: item?.status || null,
    score: item?.imdb_rating ? Number(item.imdb_rating).toFixed(1) : null,
    anilistId: null,
    aniflixAid: String(item?.aid || ""),
    infoHref: `/anime/info/a${item?.aid}`,
    watchHref: buildWatchUrl({
      animeId: `a${item?.aid}`,
      episodeNumber: 1,
      type: "hindi",
    }),
    sourceLabel: "Direct Aniflix match",
    hindiReady: true,
  };
}

function splitCatalogValues(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry || "").trim()).filter(Boolean);
  }

  return String(value || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function createCatalogCard(item) {
  const posterImage = splitCatalogValues(item?.poster)[0] || null;
  const bannerImage = splitCatalogValues(item?.banner)[0] || null;
  const anilistId = item?.anilist_id ? String(item.anilist_id) : null;
  const aniflixAid = item?.aid ? String(item.aid) : null;

  return {
    key: aniflixAid
      ? `a${aniflixAid}`
      : `i${anilistId || normalizeSearchText(item?.name || item?.jname || "unknown")}`,
    title: item?.name || item?.jname || "Untitled anime",
    subtitle:
      anilistId && aniflixAid
        ? "AniList + Aniflix"
        : aniflixAid
          ? "Aniflix"
          : "Catalog",
    posterImage,
    bannerImage,
    description: stripHtml(item?.synopsis || "").slice(0, 220),
    genres: splitCatalogValues(item?.genre).slice(0, 4),
    format: item?.type || null,
    episodes: Number(item?.total_episodes) || null,
    status: item?.status || null,
    score: item?.imdb_rating ? Number(item.imdb_rating).toFixed(1) : null,
    anilistId,
    aniflixAid,
    infoHref: aniflixAid
      ? `/anime/info/a${aniflixAid}`
      : anilistId
        ? `/anime/info/${anilistId}`
        : null,
    watchHref: aniflixAid
      ? buildWatchUrl({
          animeId: `a${aniflixAid}`,
          episodeNumber: 1,
          type: "hindi",
        })
      : anilistId
        ? buildWatchUrl({
            animeId: anilistId,
            episodeNumber: 1,
            type: "sub",
          })
        : null,
    sourceLabel: aniflixAid ? "Available on Aniflix" : "Catalog match",
    hindiReady: Boolean(aniflixAid),
  };
}

function buildPromptKeywords(prompt) {
  return normalizeSearchText(prompt)
    .split(" ")
    .filter((keyword) => keyword.length > 2 && !SEARCH_STOPWORDS.has(keyword));
}

function inferCatalogMoodBuckets(prompt) {
  const text = normalizeSearchText(prompt);
  const buckets = [];

  if (/\b(sad|cry|emotional|heartbreak|hurt|tearjerker|tears?)\b/.test(text))
    buckets.push("sad");
  if (/\b(hype|adrenaline|intense|exciting|pump(ed)?|battle)\b/.test(text))
    buckets.push("hype");
  if (/\b(cozy|comfort|chill|relax|warm|feel good)\b/.test(text))
    buckets.push("cozy");
  if (/\b(dark|gritty|serious|mature|twisted|psychological)\b/.test(text))
    buckets.push("dark");
  if (/\b(lofi|rainy|late night|night drive)\b/.test(text))
    buckets.push("lofi");

  return [...new Set(buckets)];
}

function scoreCatalogCandidate(
  item,
  {
    keywords = [],
    genres = [],
    tags = [],
    moodBuckets = [],
    format = null,
    preferHindi = false,
  },
) {
  const titleBlob = normalizeSearchText(
    `${item?.name || ""} ${item?.jname || ""}`,
  );
  const synopsisBlob = normalizeSearchText(item?.synopsis || "");
  const genreBlob = normalizeSearchText(
    splitCatalogValues(item?.genre).join(" "),
  );
  const typeBlob = normalizeSearchText(item?.type || "");
  const moodMap = {
    sad: ["drama", "romance", "tragedy", "slice of life"],
    hype: ["action", "sports", "shounen", "adventure"],
    cozy: ["slice of life", "comedy", "iyashikei"],
    dark: ["psychological", "thriller", "horror", "seinen"],
    lofi: ["mystery", "drama", "psychological", "seinen"],
  };

  let score = 0;

  genres.forEach((genre) => {
    const normalized = normalizeSearchText(genre);
    if (genreBlob.includes(normalized)) score += 5;
  });

  tags.forEach((tag) => {
    const normalized = normalizeSearchText(tag);
    if (
      synopsisBlob.includes(normalized) ||
      genreBlob.includes(normalized) ||
      titleBlob.includes(normalized)
    ) {
      score += 3;
    }
  });

  moodBuckets.forEach((bucket) => {
    (moodMap[bucket] || []).forEach((term) => {
      const normalized = normalizeSearchText(term);
      if (genreBlob.includes(normalized)) score += 3;
      if (synopsisBlob.includes(normalized)) score += 1.25;
    });
  });

  keywords.forEach((keyword) => {
    if (titleBlob.includes(keyword)) score += 6;
    else if (genreBlob.includes(keyword)) score += 2.5;
    else if (synopsisBlob.includes(keyword)) score += 2;
  });

  if (
    format &&
    typeBlob.includes(normalizeSearchText(format.replace(/_/g, " ")))
  ) {
    score += 2;
  }

  if (preferHindi && item?.aid) {
    score += 2;
  }

  const rating = Number(item?.imdb_rating);
  if (Number.isFinite(rating)) {
    score += Math.min(rating, 10) * 0.22;
  }

  return score;
}

function buildCatalogFallbackCards({
  prompt,
  aniflixContext,
  preferHindi,
  count,
  genres = [],
  tags = [],
  format = null,
}) {
  const { data: aniflixData } = aniflixContext;
  const keywords = buildPromptKeywords(prompt);
  const moodBuckets = inferCatalogMoodBuckets(prompt);

  const ranked = aniflixData
    .map((item) => ({
      item,
      score: scoreCatalogCandidate(item, {
        keywords,
        genres,
        tags,
        moodBuckets,
        format,
        preferHindi,
      }),
    }))
    .filter(
      ({ score, item }) =>
        score > 0 || (moodBuckets.length > 0 && Number(item?.imdb_rating) > 0),
    )
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      return (
        (Number(right.item?.imdb_rating) || 0) -
        (Number(left.item?.imdb_rating) || 0)
      );
    })
    .slice(0, count * 2)
    .map(({ item }) => createCatalogCard(item));

  const deduped = dedupeCards(ranked);
  if (preferHindi) {
    deduped.sort(
      (left, right) =>
        Number(Boolean(right.hindiReady)) - Number(Boolean(left.hindiReady)),
    );
  }

  return deduped.slice(0, count);
}

function dedupeCards(cards) {
  const seen = new Set();
  const output = [];
  for (const card of cards) {
    const key = card?.aniflixAid
      ? `a:${card.aniflixAid}`
      : `i:${card?.anilistId || card?.title}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(card);
  }
  return output;
}

async function fetchCatalogCards({ prompt, aniflixContext, preferHindi }) {
  const { data: aniflixData, indexes } = aniflixContext;
  const genres = detectGenres(prompt);
  const tags = detectTags(prompt);
  const moods = detectMoodSignals(prompt);
  const sortby = detectSortMode(prompt);
  const format = detectFormat(prompt);
  const count = detectRequestedCount(prompt);

  const enrichedGenres = [...genres];
  const enrichedTags = [...tags];
  moods.forEach((mood) => {
    (mood.genres || []).forEach((genre) => {
      if (!enrichedGenres.includes(genre)) enrichedGenres.push(genre);
    });
    (mood.tags || []).forEach((tag) => {
      if (!enrichedTags.includes(tag)) enrichedTags.push(tag);
    });
  });

  const filterList = [
    ...enrichedGenres.map((genre) => ({ type: "genres", value: genre })),
    ...enrichedTags.map((tag) => ({ type: "tags", value: tag })),
  ];

  let searchResult = null;
  try {
    searchResult = await AdvancedSearch(
      "",
      null,
      null,
      format,
      filterList,
      sortby,
      1,
    );
  } catch (error) {
    console.error(
      "[assistantEngine] fetchCatalogCards AdvancedSearch failed",
      error,
    );
  }
  const media = Array.isArray(searchResult?.media)
    ? searchResult.media.slice(0, count)
    : [];

  let cards = media.map((item) => {
    const directMatch = indexes.byAnilistId.get(String(item?.id || ""));
    return createAniListCard(item, directMatch || null);
  });

  const aniflixOnlyFiltered = aniflixData.filter((item) => {
    if (item?.anilist_id !== null) return false;
    const itemGenres = Array.isArray(item?.genre)
      ? item.genre.map((entry) => normalizeSearchText(entry))
      : [];
    if (
      enrichedGenres.length > 0 &&
      !enrichedGenres.every((genre) =>
        itemGenres.includes(normalizeSearchText(genre)),
      )
    ) {
      return false;
    }
    if (
      format &&
      normalizeSearchText(item?.type || "") !==
        normalizeSearchText(format.replace("_", " "))
    ) {
      return false;
    }
    return true;
  });

  const extraCards = aniflixOnlyFiltered
    .sort(
      (left, right) =>
        (Number(right?.imdb_rating) || 0) - (Number(left?.imdb_rating) || 0),
    )
    .slice(0, 2)
    .map(createAniflixOnlyCard);

  const fallbackCards = buildCatalogFallbackCards({
    prompt,
    aniflixContext,
    preferHindi,
    count,
    genres: enrichedGenres,
    tags: enrichedTags,
    format,
  });

  cards = dedupeCards([...cards, ...extraCards, ...fallbackCards]);
  if (preferHindi) {
    cards.sort(
      (left, right) =>
        Number(Boolean(right.hindiReady)) - Number(Boolean(left.hindiReady)),
    );
  }

  return {
    cards: cards.slice(0, count),
    meta: {
      genres: enrichedGenres,
      tags: enrichedTags,
      moods: moods.map((item) => item.name),
      sortby,
      format,
    },
  };
}

async function fetchSearchCards({ prompt, aniflixContext, preferHindi }) {
  const { data: aniflixData, indexes } = aniflixContext;
  const query = extractSearchCore(prompt);
  const count = detectRequestedCount(prompt);
  let result = null;
  try {
    result = await AdvancedSearch(query);
  } catch (error) {
    console.error(
      "[assistantEngine] fetchSearchCards AdvancedSearch failed",
      error,
    );
  }
  const aniListCards = (Array.isArray(result?.media) ? result.media : [])
    .slice(0, count)
    .map((media) => {
      const normalizedTitle = normalizeSearchText(titleFromMedia(media));
      const byId = indexes.byAnilistId.get(String(media?.id || ""));
      const byTitle = indexes.byTitle.get(normalizedTitle);
      return createAniListCard(media, byId || byTitle || null);
    });

  const queryLower = normalizeSearchText(query);
  const aniflixExtras = aniflixData
    .filter((item) => item?.anilist_id === null)
    .filter(
      (item) =>
        item?._nameLower.includes(queryLower) ||
        item?._jnameLower.includes(queryLower),
    )
    .slice(0, 3)
    .map(createAniflixOnlyCard);

  const fallbackCards = buildCatalogFallbackCards({
    prompt: query || prompt,
    aniflixContext,
    preferHindi,
    count,
  });

  const cards = dedupeCards([
    ...aniListCards,
    ...aniflixExtras,
    ...fallbackCards,
  ]);
  if (preferHindi) {
    cards.sort(
      (left, right) =>
        Number(Boolean(right.hindiReady)) - Number(Boolean(left.hindiReady)),
    );
  }

  return {
    cards: cards.slice(0, count),
    meta: {
      query,
    },
  };
}

async function traceMoeLookup({ fileBytes, contentType, imageUrl }) {
  const url = imageUrl
    ? `https://api.trace.moe/search?url=${encodeURIComponent(imageUrl)}`
    : "https://api.trace.moe/search";

  const response = await fetch(
    url,
    imageUrl
      ? {}
      : {
          method: "POST",
          body: fileBytes,
          headers: {
            "Content-Type": contentType || "image/jpeg",
          },
        },
  );

  if (!response.ok) {
    throw new Error(`trace.moe lookup failed (${response.status})`);
  }

  const json = await response.json();
  return {
    top: Array.isArray(json?.result) ? json.result[0] || null : null,
    matches: Array.isArray(json?.result) ? json.result : [],
    raw: json,
  };
}

async function identifyImageWithModel({ imageDataUrl, prompt }) {
  if (!process.env.OPENAI_API_KEY || !imageDataUrl) return null;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.1,
      max_tokens: 200,
      messages: [
        {
          role: "system",
          content:
            'You identify anime posters, key visuals, and scene stills. Return compact JSON only: {"title": string|null, "confidence": number, "reason": string}. If unsure, set title to null and confidence to 0.',
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Identify the anime shown in this image. Context from user: ${prompt || "No extra prompt."}`,
            },
            {
              type: "image_url",
              image_url: {
                url: imageDataUrl,
              },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) return null;
  const json = await response.json().catch(() => null);
  const content = json?.choices?.[0]?.message?.content || "";
  const parsed = safeParseLooseJson(content);
  if (!parsed || !parsed.title) return null;
  return parsed;
}

function guessTitleFromTraceFilename(filename) {
  return String(filename || "")
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\([^)]+\)/g, " ")
    .replace(/[_+.]/g, " ")
    .replace(/\b(episode|ep|e)\s*\d+\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSceneCandidates(sceneLookup) {
  const results = Array.isArray(sceneLookup?.matches)
    ? sceneLookup.matches
    : [];
  const seen = new Set();
  const candidates = [];

  for (const item of results.sort(
    (left, right) =>
      Number(right?.similarity || 0) - Number(left?.similarity || 0),
  )) {
    const anilistId = item?.anilist || item?.anilist_id;
    if (!anilistId || seen.has(anilistId)) continue;
    seen.add(anilistId);
    candidates.push(item);
    if (candidates.length >= 3) break;
  }

  return candidates;
}

async function buildSceneSearchResult({
  prompt,
  fileBytes,
  contentType,
  imageUrl,
  aniflixContext,
}) {
  const { indexes } = aniflixContext;
  const imageDataUrl = fileBytes
    ? arrayBufferToDataUrl(fileBytes, contentType || "image/jpeg")
    : imageUrl;
  let sceneLookup = null;
  let sceneCandidates = [];

  try {
    sceneLookup = await traceMoeLookup({ fileBytes, contentType, imageUrl });
    sceneCandidates = extractSceneCandidates(sceneLookup);
  } catch (error) {
    sceneLookup = {
      error: error?.message || "Scene search failed",
      raw: null,
      matches: [],
    };
  }

  let usedVisionFallback = false;
  let visionGuess = null;
  let filenameGuess = null;
  const resolvedSceneCards = [];
  const resolvedSceneMatches = [];

  for (const candidate of sceneCandidates) {
    let media = null;
    let guessedTitle = null;

    if (
      candidate?.anilist &&
      Number(candidate.similarity) >= TRACE_MOE_SOFT_CONFIDENCE
    ) {
      media = await fetchMiruroInfo(String(candidate.anilist)).catch(
        () => null,
      );
    }

    if (!media && candidate?.filename) {
      guessedTitle = guessTitleFromTraceFilename(candidate.filename);
      if (!filenameGuess && guessedTitle) filenameGuess = guessedTitle;
      if (guessedTitle) {
        const searchResult = await AdvancedSearch(guessedTitle).catch(
          () => null,
        );
        media = searchResult?.media?.[0] || null;
      }
    }

    if (!media) continue;

    const aniflixMatch =
      indexes.byAnilistId.get(String(media?.id || "")) ||
      indexes.byTitle.get(normalizeSearchText(titleFromMedia(media))) ||
      null;
    const card = createAniListCard(media, aniflixMatch);

    resolvedSceneCards.push(card);
    resolvedSceneMatches.push({
      animeTitle: card.title,
      episode: candidate?.episode || null,
      timestamp: formatTimestamp(candidate?.from ?? candidate?.at),
      previewImage: candidate?.image || null,
      previewVideo: candidate?.video || null,
      confidence: Number(candidate?.similarity) || 0,
      filename: candidate?.filename || guessedTitle || null,
      flavorText: card.subtitle || "",
    });
  }

  if (!resolvedSceneCards.length && imageDataUrl) {
    visionGuess = await identifyImageWithModel({ imageDataUrl, prompt });
    if (visionGuess?.title && Number(visionGuess?.confidence || 0) >= 0.3) {
      usedVisionFallback = true;
      const searchResult = await AdvancedSearch(visionGuess.title).catch(
        () => null,
      );
      const media = searchResult?.media?.[0] || null;
      if (media) {
        const aniflixMatch =
          indexes.byAnilistId.get(String(media?.id || "")) ||
          indexes.byTitle.get(normalizeSearchText(titleFromMedia(media))) ||
          null;
        const card = createAniListCard(media, aniflixMatch);
        resolvedSceneCards.push(card);
        resolvedSceneMatches.push({
          animeTitle: card.title,
          episode: null,
          timestamp: null,
          previewImage: null,
          previewVideo: null,
          confidence: Number(visionGuess?.confidence) || 0,
          filename: visionGuess?.title || null,
          flavorText: "Visual fallback match",
        });
      }
    }
  }

  if (!resolvedSceneCards.length) {
    const topResult = sceneCandidates[0] || null;
    return {
      cards: [],
      sceneMatch: topResult
        ? {
            similarity: toPercent(topResult.similarity),
            episode: topResult.episode || null,
            timestamp: formatTimestamp(topResult.at),
            previewImage: topResult.image || null,
            previewVideo: topResult.video || null,
            confidence: Number(topResult.similarity) || 0,
          }
        : null,
      meta: {
        usedVisionFallback,
        visionGuess,
        filenameGuess,
        sceneLookupError: sceneLookup?.error || null,
      },
    };
  }

  const [primaryCard, ...otherCards] = dedupeCards(resolvedSceneCards);
  const [primaryMatch, ...otherMatches] = resolvedSceneMatches;

  return {
    cards: [primaryCard, ...otherCards],
    sceneMatch: {
      animeTitle: primaryCard.title,
      similarity: primaryMatch ? toPercent(primaryMatch.confidence) : null,
      episode: primaryMatch?.episode || null,
      timestamp: primaryMatch?.timestamp || null,
      previewImage: primaryMatch?.previewImage || null,
      previewVideo: primaryMatch?.previewVideo || null,
      confidence: Number(primaryMatch?.confidence) || 0,
      filename: primaryMatch?.filename || null,
      flavorText: primaryMatch?.flavorText || "",
      usedVisionFallback,
      visionGuess,
      confident:
        Number(primaryMatch?.confidence || 0) >= TRACE_MOE_MIN_CONFIDENCE,
      otherMatches,
    },
    meta: {
      usedVisionFallback,
      visionGuess,
      filenameGuess,
      sceneLookupError: sceneLookup?.error || null,
    },
  };
}

const personaFallbacks = {
  sukuna: {
    avatar: "👿",
    name: "Ryomen Sukuna",
    quote: "Stand proud, mortal, you have dared to seek my counsel. But you are foolish—your Google session access token is missing or expired! Without your Google authorization, my true soul remains locked in this domain.\n\nSign out and Sign in with Google again to witness my true power!"
  },
  gojo: {
    avatar: "😎",
    name: "Satoru Gojo",
    quote: "Yo! Don't worry, I'm the strongest! I'd love to chat anime with you, but guess what? Your Google authorization token is missing or expired! Talk about a weak barrier technique.\n\nSign out and Sign in with Google again so we can run an unlimited chat session!"
  },
  makima: {
    avatar: "🤫",
    name: "Makima",
    quote: "I was expecting you. You want to talk, don't you? Unfortunately, your Google session token has expired. I expect you to listen, sign out, and sign in with Google again. Only then can we begin our contract."
  },
  hinata: {
    avatar: "🌸",
    name: "Hinata Hyuga",
    quote: "U-um... hello! I'm so glad you selected me... but I think your Google authorization token has expired or is missing. Without it, I... I can't quite connect to the Gemini model. Please sign out and sign in with Google again, okay?"
  },
  naruto: {
    avatar: "🦊",
    name: "Naruto Uzumaki",
    quote: "Dattebayo! I'm ready to be the next Hokage, but we have a big problem here! Your Google account authorization has expired or is missing! How are we supposed to complete our mission without generative energy?\n\nSign out and sign in with Google again, believe it!"
  },
  levi: {
    avatar: "🧹",
    name: "Levi Ackerman",
    quote: "Tch. Look at this expired Google session. Clean up your state, sign out, and sign in with Google again before I decide to kick you. I don't talk to recruits whose authorization has timed out."
  },
  zoro: {
    avatar: "⚔️",
    name: "Roronoa Zoro",
    quote: "Huh? Where am I? I think I got lost in this static code. More importantly, your Google access token is missing or expired. Sign out and sign in with Google again to find our way back."
  },
  luffy: {
    avatar: "🍖",
    name: "Monkey D. Luffy",
    quote: "Meat! Oh, wait, you want to talk? But my brain feels empty... probably because your Google session has expired! We need that energy to sail to the next island! Sign out and sign in with Google again so I can become the Pirate King!"
  },
  aizen: {
    avatar: "🦋",
    name: "Sosuke Aizen",
    quote: "Since when were you under the delusion that I would converse with you without a valid Google session? The expiration of your access token was all part of my plan to show you your limitations. Sign out and sign in with Google again to step into my new world."
  }
};

function buildGeneralChatFallback({ prompt, responseLanguage, personaId = "aniflix-oracle" }) {
  let mappedPersonaId = personaId;
  if (personaId) {
    const lower = personaId.toLowerCase();
    if (lower.includes("gojo")) mappedPersonaId = "gojo";
    else if (lower.includes("levi")) mappedPersonaId = "levi";
    else if (lower.includes("naruto")) mappedPersonaId = "naruto";
    else if (lower.includes("luffy")) mappedPersonaId = "luffy";
    else if (lower.includes("hinata")) mappedPersonaId = "hinata";
    else if (lower.includes("zoro")) mappedPersonaId = "zoro";
    else if (lower.includes("sukuna")) mappedPersonaId = "sukuna";
    else if (lower.includes("makima")) mappedPersonaId = "makima";
    else if (lower.includes("aizen")) mappedPersonaId = "aizen";
  }

  if (mappedPersonaId && mappedPersonaId !== "aniflix-oracle" && personaFallbacks[mappedPersonaId]) {
    const item = personaFallbacks[mappedPersonaId];
    return `## ${item.avatar} ${item.name}\n\n${item.quote}`;
  }

  const text = normalizeSearchText(prompt);
  const isNamePrompt =
    /\b(what('?s| is)?\s+(your|ur|yr)\s+name|who are you|introduce yourself)\b/.test(
      text,
    );
  const isHelpPrompt =
    /\b(what can you do|how can you help|how do you work|what do you do|help me use)\b/.test(
      text,
    );
  const isThanksPrompt = /\b(thanks|thank you)\b/.test(text);

  const copy =
    responseLanguage === "hi"
      ? {
          helloTitle: "## Aniflix Sense",
          helloBody:
            "à¤®à¥ˆà¤‚ **Aniflix Sense** à¤¹à¥‚à¤, Aniflix à¤•à¤¾ anime-first AI buddy.",
          helpLine:
            "à¤®à¥ˆà¤‚ genre/mood recommendations, title search, scene search, à¤”à¤° watch-ready routes à¤®à¥‡à¤‚ help à¤•à¤° à¤¸à¤•à¤¤à¤¾ à¤¹à¥‚à¤.",
          thanksLine:
            "à¤•à¤­à¥€ à¤­à¥€. à¤®à¥à¤¡, genre, title, à¤¯à¤¾ anime image bhejo.",
          promptLine:
            "Action comedy, dark mystery, Hindi dub, ya kisi anime poster/scene se shuru karo.",
        }
      : responseLanguage === "hi-en"
        ? {
            helloTitle: "## Aniflix Sense",
            helloBody:
              "Main **Aniflix Sense** hoon, Aniflix ke andar baitha hua tumhara anime buddy.",
            helpLine:
              "Main mood picks, genre search, scene search, aur watch-ready Aniflix routes sab handle kar leta hoon.",
            thanksLine:
              "Any time. Mood, genre, title, ya anime image bhejo, hum wahi se pick karte hain.",
            promptLine:
              "Action comedy tonight, dark mystery, Hindi dub, ya kisi anime poster/scene se start karo.",
          }
        : {
            helloTitle: "## Aniflix Sense",
            helloBody:
              "I’m **Aniflix Sense**, the anime buddy tucked inside Aniflix.",
            helpLine:
              "I can handle mood picks, title search, scene search, and watch-ready routes without making it feel like a database chore.",
            thanksLine:
              "Any time. Drop a mood, a title, or an anime image and we’ll build from there.",
            promptLine:
              "Try something like `action comedy for tonight`, `find this anime scene`, or `best romance with Hindi dub`.",
          };

  if (isThanksPrompt) {
    return [copy.helloTitle, copy.thanksLine].join("\n\n");
  }

  if (isNamePrompt || isHelpPrompt) {
    return [
      copy.helloTitle,
      copy.helloBody,
      copy.helpLine,
      copy.promptLine,
    ].join("\n\n");
  }

  return [copy.helloTitle, copy.helloBody, copy.promptLine].join("\n\n");
}

function formatShelfTitles(items = [], emptyText) {
  if (!Array.isArray(items) || items.length === 0) return emptyText;
  return items.map((entry) => `**${entry.title}**`).join(", ");
}

function buildUserLibraryFallback({ prompt, userLibrary, responseLanguage }) {
  const name =
    String(userLibrary?.profile?.displayName || "friend")
      .trim()
      .split(" ")[0] || "friend";
  const counts = userLibrary?.counts || {};
  const shelves = userLibrary?.shelves || {};
  const topGenres = Array.isArray(userLibrary?.interests?.topGenres)
    ? userLibrary.interests.topGenres.slice(0, 3)
    : [];
  const text = normalizeSearchText(prompt);
  const askingFavorites = /\b(favorites|favourites)\b/.test(text);
  const askingWatchlist =
    /\b(saved|watchlist|watch list|saved shelf|library)\b/.test(text);
  const askingWatching = /\b(what am i watching|watching)\b/.test(text);
  const askingHistory = /\b(history|recently watched)\b/.test(text);

  const copy =
    responseLanguage === "hi"
      ? {
          heading: "## Tumhari shelf",
          favorites: "## Tumhare favorites",
          watchlist: "## Tumhari saved list",
          watching: "## Abhi tum kya dekh rahe ho",
          history: "## Recent watch trail",
          intro: `Theek hai ${name}, yeh abhi tumhare account se dikh raha hai.`,
          empty: "Abhi yahan kuch saved nahi hai.",
          taste: topGenres.length
            ? `Tumhari recent vibe zyada **${topGenres.join(", ")}** side ja rahi hai.`
            : null,
        }
      : responseLanguage === "hi-en"
        ? {
            heading: "## Tumhari shelf",
            favorites: "## Tumhare favorites",
            watchlist: "## Tumhari saved list",
            watching: "## Abhi tum kya dekh rahe ho",
            history: "## Recent watch trail",
            intro: `Theek hai ${name}, yeh abhi tumhare account se dikh raha hai.`,
            empty: "Abhi yahan kuch saved nahi pada hai.",
            taste: topGenres.length
              ? `Tumhari recent vibe abhi **${topGenres.join(", ")}** side lean kar rahi hai.`
              : null,
          }
        : {
            heading: "## Your shelf",
            favorites: "## Your favorites",
            watchlist: "## Your saved list",
            watching: "## What you're watching now",
            history: "## Your recent watch trail",
            intro: `Alright ${name}, here’s what I can see from your account right now.`,
            empty: "Nothing is saved there yet.",
            taste: topGenres.length
              ? `Your recent taste trail leans **${topGenres.join(", ")}**.`
              : null,
          };

  if (!userLibrary) {
    return responseLanguage === "en"
      ? "## Your shelf\n\nI couldn't read your saved list just yet. Try again in a moment."
      : "## Tumhari shelf\n\nMain abhi tumhari saved list read nahi kar pa raha. Ek baar phir try karo.";
  }

  if (askingFavorites) {
    return [
      copy.favorites,
      copy.intro,
      `- Favorites (${counts.favorites || 0}): ${formatShelfTitles(shelves.favorites, copy.empty)}`,
      copy.taste,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (askingWatchlist) {
    return [
      copy.watchlist,
      copy.intro,
      `- Watchlist (${counts.watchlist || 0}): ${formatShelfTitles(shelves.watchlist, copy.empty)}`,
      `- Saved to watch now: ${formatShelfTitles(shelves.watching, copy.empty)}`,
      copy.taste,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (askingWatching) {
    return [
      copy.watching,
      copy.intro,
      `- Watching (${counts.watching || 0}): ${formatShelfTitles(shelves.watching, copy.empty)}`,
      `- Planned next (${counts.planned || 0}): ${formatShelfTitles(shelves.planned, copy.empty)}`,
      copy.taste,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (askingHistory) {
    return [
      copy.history,
      copy.intro,
      `- Recent history (${counts.watchHistory || 0}): ${formatShelfTitles(shelves.recentHistory, copy.empty)}`,
      copy.taste,
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    copy.heading,
    copy.intro,
    `- Watchlist (${counts.watchlist || 0}): ${formatShelfTitles(shelves.watchlist, copy.empty)}`,
    `- Favorites (${counts.favorites || 0}): ${formatShelfTitles(shelves.favorites, copy.empty)}`,
    `- Watching now (${counts.watching || 0}): ${formatShelfTitles(shelves.watching, copy.empty)}`,
    `- Planned (${counts.planned || 0}): ${formatShelfTitles(shelves.planned, copy.empty)}`,
    copy.taste,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildFallbackReply({
  intent,
  prompt,
  cards,
  sceneMatch,
  meta,
  preferHindi,
  userLibrary,
  personaId = "aniflix-oracle",
}) {
  const responseLanguage = meta?.responseLanguage?.code || "en";
  if (intent === "user-library") {
    return buildUserLibraryFallback({ prompt, userLibrary, responseLanguage, personaId });
  }

  if (intent === "general-chat") {
    return buildGeneralChatFallback({ prompt, responseLanguage, personaId });
  }

  const copy =
    responseLanguage === "hi"
      ? {
          sceneHeading: "## सीन सर्च",
          sceneNoMatch: "मुझे इस इमेज से पक्का anime match नहीं मिला।",
          sceneWeakGuess: (title) =>
            `मुझे **${title}** के आसपास एक weak visual guess मिला, लेकिन confidence काफी नहीं था।`,
          sceneTryAgain:
            "एक cleaner frame, कम subtitles, या full poster image try करो.",
          sceneMatched: (title) =>
            `मैंने इस image को **${title}** से match किया।`,
          noMatchHeading: "## अभी strong match नहीं मिला",
          noMatchBody: (value) =>
            `मुझे **${value || "इस request"}** के लिए solid result नहीं मिला।`,
          noMatchHint:
            "Title को थोड़ा साफ लिखो, genre add करो, या mood-based request करो.",
          picksHeading: "## Watch picks",
          searchHeading: "## Search results",
          checkedGenres: (genres) =>
            `मैंने AniList पर **${genres.join(", ")}** check किया और फिर direct Aniflix support cross-check किया।`,
          checkedSearch:
            "मैंने AniList search किया और फिर Aniflix-ready matches ऊपर रखे।",
          hindiBoost:
            "मैंने Hindi-ready picks को ऊपर push किया जहाँ possible था।",
          directRoute: "- Direct Aniflix route available है।",
          detailRoute: "- AniList detail match ready है।",
        }
      : responseLanguage === "hi-en"
        ? {
            sceneHeading: "## Scene search",
            sceneNoMatch:
              "Is image se mujhe abhi confident anime match nahi mila.",
            sceneWeakGuess: (title) =>
              `Mujhe **${title}** ke around ek weak visual guess mila, but confidence enough nahi tha.`,
            sceneTryAgain:
              "Cleaner frame, kam subtitles, ya full poster try karo.",
            sceneMatched: (title) =>
              `Maine image ko **${title}** se match kiya.`,
            noMatchHeading: "## Main usko abhi lock nahi kar paaya",
            noMatchBody: (value) =>
              `Mujhe **${value || "is request"}** ke liye clean hit nahi mila.`,
            noMatchHint:
              "Title ko thoda clean likho, genre add karo, ya mood-based stack maango.",
            picksHeading: "## Yeh stack try karo",
            searchHeading: "## Jo sabse zyada fit laga",
            checkedGenres: (genres) =>
              `Maine AniList par **${genres.join(", ")}** check kiya, phir direct Aniflix support cross-check kiya.`,
            checkedSearch:
              "Maine AniList search kiya aur jo Aniflix ke andar zyada kaam aayenge unko upar rakha.",
            hindiBoost:
              "Hindi-ready picks ko maine upar push kiya jahan possible tha.",
            directRoute: "- Direct Aniflix route available hai.",
            detailRoute: "- AniList detail match ready hai.",
          }
        : {
            sceneHeading: "## Scene search",
            sceneNoMatch:
              "I could not get a confident anime match from that image.",
            sceneWeakGuess: (title) =>
              `I got a weak visual guess around **${title}**, but not enough to lock it in confidently.`,
            sceneTryAgain:
              "Try a cleaner frame, avoid heavy subtitles, or upload a full poster with model vision enabled.",
            sceneMatched: (title) => `I matched the image to **${title}**.`,
            noMatchHeading: "## I couldn't lock that one in yet",
            noMatchBody: (value) =>
              `I didn't get a clean hit for **${value || "that request"}**.`,
            noMatchHint:
              "Try a cleaner title, add a genre like `Action` or `Comedy`, or ask for a mood-based stack.",
            picksHeading: "## Here's the stack",
            searchHeading: "## Best fit from the room",
            checkedGenres: (genres) =>
              `I checked AniList for **${genres.join(", ")}** and then cross-checked direct Aniflix support.`,
            checkedSearch:
              "I searched AniList first, then floated the matches that make the most sense inside Aniflix.",
            hindiBoost:
              "I also pushed Hindi-ready matches upward where possible.",
            directRoute: "- Direct Aniflix route is available.",
            detailRoute: "- AniList detail match is ready.",
          };

  if (intent === "scene-search") {
    if (!cards.length) {
      const note =
        meta?.usedVisionFallback && meta?.visionGuess?.title
          ? copy.sceneWeakGuess(meta.visionGuess.title)
          : meta?.filenameGuess
            ? `${copy.sceneNoMatch}\n- Filename clue: **${meta.filenameGuess}**`
            : copy.sceneNoMatch;

      return [
        copy.sceneHeading,
        note,
        sceneMatch?.similarity
          ? `- Best trace.moe similarity: **${sceneMatch.similarity}**`
          : "- No confident trace.moe hit was available.",
        copy.sceneTryAgain,
      ].join("\n");
    }

    return [
      copy.sceneHeading,
      copy.sceneMatched(cards[0].title),
      sceneMatch?.similarity
        ? `- Similarity: **${sceneMatch.similarity}**`
        : null,
      sceneMatch?.episode ? `- Episode: **${sceneMatch.episode}**` : null,
      sceneMatch?.timestamp ? `- Timestamp: **${sceneMatch.timestamp}**` : null,
      cards[0].hindiReady ? copy.directRoute : copy.detailRoute,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (!cards.length) {
    return [
      copy.noMatchHeading,
      copy.noMatchBody(prompt),
      copy.noMatchHint,
    ].join("\n");
  }

  const intro = intent === "recommend" ? copy.picksHeading : copy.searchHeading;

  const detailLine = meta?.genres?.length
    ? copy.checkedGenres(meta.genres)
    : copy.checkedSearch;

  const lines = cards.slice(0, 4).map((card) => {
    const parts = [
      `- **${card.title}**`,
      card.format || null,
      card.score ? `${card.score}/10` : null,
      card.hindiReady ? "Hindi ready" : "AniList first",
    ].filter(Boolean);
    return parts.join(" - ");
  });

  return [intro, detailLine, preferHindi ? copy.hindiBoost : null, ...lines]
    .filter(Boolean)
    .join("\n");
}

function mapHistoryForModel(history = []) {
  return (Array.isArray(history) ? history : [])
    .filter((entry) => entry?.role === "user" || entry?.role === "assistant")
    .slice(-MODEL_HISTORY_LIMIT)
    .map((entry) => ({
      role: entry.role,
      content: String(entry.content || "").slice(0, 1400),
    }));
}

function buildCloudflarePrompt({
  prompt,
  history,
  context,
  responseLanguage,
  personaId,
}) {
  const historyText = mapHistoryForModel(history)
    .map(
      (entry) =>
        `${entry.role === "assistant" ? assistantBrand.name : "User"}: ${entry.content}`,
    )
    .join("\n\n");

  return [
    buildAssistantSystemPrompt({
      responseLanguage: responseLanguage?.label || "same as user",
      personaId,
    }),
    `Context JSON:\n${JSON.stringify(context, null, 2)}`,
    historyText ? `Conversation so far:\n${historyText}` : null,
    `Latest user request:\n${prompt || "Help me with anime discovery and Aniflix guidance."}`,
    "Reply in compact markdown. If the user is asking about their account or saved shelf, answer from the userLibrary context first. If anime facts are requested, stay grounded in the provided context.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function collectModelText(value, buffer = []) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) buffer.push(trimmed);
    return buffer;
  }

  if (Array.isArray(value)) {
    value.forEach((entry) => collectModelText(entry, buffer));
    return buffer;
  }

  if (!value || typeof value !== "object") {
    return buffer;
  }

  ["response", "text", "output_text", "generated_text"].forEach((key) => {
    if (key in value) {
      collectModelText(value[key], buffer);
    }
  });

  if (Array.isArray(value.content)) {
    value.content.forEach((entry) => collectModelText(entry, buffer));
  }

  if (Array.isArray(value.output)) {
    value.output.forEach((entry) => collectModelText(entry, buffer));
  }

  return buffer;
}

function extractModelText(payload) {
  const text = collectModelText(payload, []).join("\n\n").trim();
  return text || null;
}

async function generateWorkersAiReply({
  prompt,
  history,
  context,
  responseLanguage,
  aiBinding,
  personaId,
}) {
  if (!aiBinding || typeof aiBinding.run !== "function") return null;

  try {
    const payload = await aiBinding.run(CLOUDFLARE_AI_MODEL, {
      prompt: buildCloudflarePrompt({
        prompt,
        history,
        context,
        responseLanguage,
        personaId,
      }),
    });

    const content = extractModelText(payload);
    if (!content) return null;

    return {
      content,
      label: "Sense AI",
      model: CLOUDFLARE_AI_MODEL,
      provider: "cloudflare",
    };
  } catch (error) {
    console.error("[assistantEngine] Workers AI failed", error);
    return null;
  }
}

async function generateOpenAiReply({
  prompt,
  history,
  context,
  responseLanguage,
  personaId,
}) {
  if (!process.env.OPENAI_API_KEY) return null;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.45,
      max_tokens: 650,
      messages: [
        {
          role: "system",
          content: buildAssistantSystemPrompt({
            responseLanguage: responseLanguage?.label || "same as user",
            personaId,
          }),
        },
        ...mapHistoryForModel(history),
        {
          role: "system",
          content: [
            "Retrieved context below. Use it exactly, do not invent beyond it.",
            escapeJsonString(context),
          ].join("\n\n"),
        },
        {
          role: "user",
          content: prompt || "Help me find anime based on this context.",
        },
      ],
    }),
  });

  if (!response.ok) return null;
  const json = await response.json().catch(() => null);
  const content = json?.choices?.[0]?.message?.content || null;
  if (!content) return null;

  return {
    content,
    label: "Sense Core",
    model: OPENAI_MODEL,
    provider: "openai",
  };
}

async function getPrioritizedModels(googleAccessToken, apiKey) {
  const defaultModels = ["models/gemini-1.5-flash"];
  try {
    const url = googleAccessToken
      ? "https://generativelanguage.googleapis.com/v1beta/models"
      : `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;

    const headers = {
      "Content-Type": "application/json",
      ...(googleAccessToken ? { Authorization: `Bearer ${googleAccessToken}` } : {}),
    };

    const res = await fetch(url, { headers });
    if (!res.ok) {
      console.warn("[assistantEngine] ListModels returned status", res.status);
      return defaultModels;
    }

    const data = await res.json();
    const models = Array.isArray(data.models) ? data.models.map(m => m.name) : [];
    if (models.length === 0) return defaultModels;

    const priorityList = [
      "models/gemini-3.1-pro",
      "models/gemini-3-pro",
      "models/gemini-2.5-pro",
      "models/gemini-1.5-pro",
      "models/gemini-3-flash",
      "models/gemini-2.5-flash",
      "models/gemini-1.5-flash",
    ];

    const sorted = [];
    for (const model of priorityList) {
      if (models.includes(model)) {
        sorted.push(model);
      }
    }

    for (const model of models) {
      if (!sorted.includes(model)) {
        sorted.push(model);
      }
    }

    return sorted.length > 0 ? sorted : defaultModels;
  } catch (error) {
    console.error("[assistantEngine] Failed to list models:", error);
    return defaultModels;
  }
}

async function generateGeminiReply({
  prompt,
  history,
  context,
  responseLanguage,
  personaId,
  googleAccessToken = "",
}) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!apiKey && !googleAccessToken) return null;

  try {
    const systemPrompt = buildAssistantSystemPrompt({
      responseLanguage: responseLanguage?.label || "same as user",
      personaId,
    });

    const contents = [];
    
    const allowedRoles = ["user", "model"];
    const historyClean = mapHistoryForModel(history);
    historyClean.forEach((msg) => {
      const role = msg.role === "assistant" ? "model" : "user";
      if (!allowedRoles.includes(role)) return;
      contents.push({
        role,
        parts: [{ text: msg.content }],
      });
    });

    const contextText = `Retrieved context below. Use it exactly, do not invent beyond it:\n\n${escapeJsonString(context)}`;
    contents.push({
      role: "user",
      parts: [
        { text: contextText },
        { text: prompt || "Help me find anime based on this context." }
      ],
    });

    const candidateModels = await getPrioritizedModels(googleAccessToken, apiKey);
    
    let lastErrorMsg = "";
    let lastStatus = 200;
    let skipProModels = false;

    for (let attempt = 0; attempt < candidateModels.length; attempt++) {
      const selectedModel = candidateModels[attempt];
      const modelName = selectedModel.startsWith("models/") ? selectedModel : `models/${selectedModel}`;
      const modelLabel = modelName.replace("models/", "");

      if (skipProModels && modelLabel.toLowerCase().includes("pro")) {
        console.log(`[assistantEngine] Skipping Pro model ${modelName} due to previous quota limits.`);
        continue;
      }

      const url = googleAccessToken
        ? `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent?key=${apiKey}`;

      const headers = {
        "Content-Type": "application/json",
        ...(googleAccessToken ? { Authorization: `Bearer ${googleAccessToken}` } : {}),
      };

      console.log(`[assistantEngine] Attempting Gemini model: ${modelName} (Attempt ${attempt + 1}/${candidateModels.length})`);

      try {
        let response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            contents,
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 650,
            },
          }),
        });

        // Silent fallback: if token call returns 401 or 403, and we have a server API key, try using that!
        if ((response.status === 401 || response.status === 403) && apiKey && googleAccessToken) {
          console.warn(`[assistantEngine] Token auth failed (status \${response.status}). Retrying model \${modelName} with server API key.`);
          const fallbackUrl = `https://generativelanguage.googleapis.com/v1beta/\${modelName}:generateContent?key=\${apiKey}`;
          const fallbackHeaders = {
            "Content-Type": "application/json",
          };
          response = await fetch(fallbackUrl, {
            method: "POST",
            headers: fallbackHeaders,
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: systemPrompt }],
              },
              contents,
              generationConfig: {
                temperature: 0.45,
                maxOutputTokens: 650,
              },
            }),
          });
        }

        if (response.ok) {
          const json = await response.json().catch(() => null);
          const content = json?.candidates?.[0]?.content?.parts?.[0]?.text || null;
          if (content) {
            console.log(`[assistantEngine] Successfully generated content using model: ${modelName}`);
            return {
              content,
              label: modelLabel.includes("pro") ? "Sense Pro" : "Sense Flash",
              model: modelLabel,
              provider: "gemini",
            };
          }
        }

        lastStatus = response.status;
        const errPayload = await response.json().catch(() => null);
        lastErrorMsg = errPayload?.error?.message || "Google API request failed.";
        console.warn(`[assistantEngine] Model ${modelName} failed with status ${lastStatus}: ${lastErrorMsg}`);
        
        if (lastStatus === 429 || (lastStatus === 403 && lastErrorMsg.toLowerCase().includes("quota"))) {
          console.log(`[assistantEngine] Quota exceeded/blocked for model ${modelName}. Enabling skipProModels fallback.`);
          skipProModels = true;
        }
      } catch (err) {
        lastStatus = 500;
        lastErrorMsg = err?.message || "Network request failed.";
        console.error(`[assistantEngine] Model ${modelName} threw error:`, err);
      }
    }

    return {
      content: `⚠️ **Gemini API Error (Status ${lastStatus})**\n\n${lastErrorMsg}\n\n*All attempted models returned quota or scope limitations on your current plan.*`,
      label: "Sense Fallback",
      model: "fallback",
      provider: "gemini",
    };
  } catch (error) {
    console.error("[assistantEngine] Gemini API call failed", error);
    return null;
  }
}

async function generateModelReply({
  prompt,
  history,
  context,
  responseLanguage,
  aiBinding,
  personaId,
  googleAccessToken = "",
}) {
  const workersAiReply = await generateWorkersAiReply({
    prompt,
    history,
    context,
    responseLanguage,
    aiBinding,
    personaId,
  });
  if (workersAiReply) return workersAiReply;

  const openaiReply = await generateOpenAiReply({
    prompt,
    history,
    context,
    responseLanguage,
    personaId,
  });
  if (openaiReply) return openaiReply;

  return generateGeminiReply({
    prompt,
    history,
    context,
    responseLanguage,
    personaId,
    googleAccessToken,
  });
}

function choosePresentation(intent, cards, sceneMatch) {
  if (intent === "general-chat" || intent === "user-library") {
    return "plain";
  }

  if (intent === "scene-search") {
    return cards.length > 0 ? "scene-focus" : "scene-detect";
  }

  if (cards.length <= 1) return "spotlight";
  if (cards.length === 2) return "duo";
  if (intent === "recommend") return "bento";
  return "rail";
}

export async function runAssistantRequest({
  prompt,
  history = [],
  sceneSearch = false,
  imageUrl = "",
  imageFile = null,
  aiBinding = null,
  liveContext = null,
  conversationMemory = "",
  userPreferences = [],
  requester = null,
  userLibrary = null,
  personaId = "aniflix-oracle",
  googleAccessToken = "",
}) {
  const textPrompt = String(prompt || "").trim();
  const cleanedImageUrl = String(imageUrl || "").trim();
  const fileBytes = imageFile ? await imageFile.arrayBuffer() : null;
  const contentType = imageFile?.type || "image/jpeg";
  const hasImage = Boolean(fileBytes || cleanedImageUrl);
  const intent = inferIntent({
    prompt: textPrompt,
    hasImage,
    sceneSearch,
  });
  const preferHindi = wantsHindiResults(textPrompt);
  const responseLanguage = detectResponseLanguage(textPrompt, history);
  const aniflixContext =
    intent === "general-chat" || intent === "user-library"
      ? null
      : await getCachedAniflixContext();

  let cards = [];
  let sceneMatch = null;
  let meta = {};

  if (intent === "general-chat") {
    meta = {
      mode: "assistant-chat",
      skills: assistantSkillDefinitions.map((skill) => skill.name),
    };
  } else if (intent === "user-library") {
    meta = {
      mode: "user-library",
      available: Boolean(userLibrary),
      topGenres: userLibrary?.interests?.topGenres || [],
    };
  } else if (intent === "scene-search") {
    const sceneResult = await buildSceneSearchResult({
      prompt: textPrompt,
      fileBytes,
      contentType,
      imageUrl: cleanedImageUrl,
      aniflixContext,
    });
    cards = sceneResult.cards || [];
    sceneMatch = sceneResult.sceneMatch || null;
    meta = sceneResult.meta || {};
  } else if (intent === "recommend") {
    const result = await fetchCatalogCards({
      prompt: textPrompt,
      aniflixContext,
      preferHindi,
    });
    cards = result.cards || [];
    meta = result.meta || {};
  } else {
    const result = await fetchSearchCards({
      prompt: textPrompt,
      aniflixContext,
      preferHindi,
    });
    cards = result.cards || [];
    meta = result.meta || {};
  }

  const presentation = choosePresentation(intent, cards, sceneMatch);

  const context = {
    brand: assistantBrand.name,
    intent,
    responseLanguage,
    preferHindi,
    prompt: textPrompt,
    meta,
    liveContext,
    conversationMemory: conversationMemory || null,
    userPreferences: Array.isArray(userPreferences) ? userPreferences : [],
    requester: requester
      ? {
          uid: requester.uid,
          email: requester.email,
          displayName: requester.displayName,
          providerIds: requester.providerIds,
        }
      : null,
    userLibrary,
    cards: cards.map((card) => ({
      title: card.title,
      subtitle: card.subtitle,
      format: card.format,
      status: card.status,
      episodes: card.episodes,
      score: card.score,
      genres: card.genres,
      sourceLabel: card.sourceLabel,
      infoHref: card.infoHref,
      watchHref: card.watchHref,
    })),
    sceneMatch,
  };

  const modelReply = await generateModelReply({
    prompt:
      textPrompt ||
      (intent === "scene-search"
        ? "Identify this anime image."
        : "Help me find anime."),
    history,
    context,
    responseLanguage,
    aiBinding,
    personaId,
    googleAccessToken,
  });

  const reply =
    String(modelReply?.content || "").trim() ||
    buildFallbackReply({
      intent,
      prompt: textPrompt,
      cards,
      sceneMatch,
      meta: {
        ...meta,
        responseLanguage,
      },
      preferHindi,
      userLibrary,
      personaId,
    });

  return {
    ok: true,
    intent,
    reply,
    cards,
    sceneMatch,
    presentation,
    responseLanguage,
    engine: {
      label: modelReply?.label || "Sense Retrieval",
      model: modelReply?.model || null,
      skills: assistantSkillDefinitions.map((skill) => ({
        id: skill.id,
        name: skill.name,
      })),
    },
  };
}
