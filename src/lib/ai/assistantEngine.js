import { AdvancedSearch, AnimeInfoAnilist } from "@/lib/Anilistfunctions";
import { genreOptions, moodOptions, tagsOptions } from "@/components/catalogcomponent/options";
import { buildWatchUrl } from "@/utils/watchUrl";
import { getAniflixData } from "@/utils/aniflixFetcher";
import { buildAssistantSystemPrompt, assistantBrand, assistantSkillDefinitions } from "@/lib/ai/assistantSkills";

const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const MAX_CARD_COUNT = 8;
const TRACE_MOE_MIN_CONFIDENCE = 0.86;
const MODEL_HISTORY_LIMIT = 6;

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
  if (/\b(best|highest rated|top rated|masterpiece|top)\b/.test(text)) return "SCORE_DESC";
  if (/\b(today|tonight|trending|hot|new|right now|currently)\b/.test(text)) return "TRENDING_DESC";
  return "POPULARITY_DESC";
}

function detectGenres(prompt) {
  const text = normalizeSearchText(prompt);
  const matches = [];

  for (const [normalized, value] of genreLookup.entries()) {
    if (!normalized) continue;
    const matcher = new RegExp(`(^| )${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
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
    const matcher = new RegExp(`(^| )${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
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

function inferIntent({ prompt, hasImage, sceneSearch }) {
  if (hasImage || sceneSearch) return "scene-search";

  const text = normalizeSearchText(prompt);
  const genres = detectGenres(prompt);
  const tags = detectTags(prompt);
  const moods = detectMoodSignals(prompt);

  if (
    genres.length > 0 ||
    tags.length > 0 ||
    moods.length > 0 ||
    /\b(recommend|suggest|what should i watch|what to watch|i want|show me|give me|today|tonight|mood)\b/.test(text)
  ) {
    return "recommend";
  }

  return "search";
}

function extractSearchCore(prompt) {
  const raw = String(prompt || "").trim();
  if (!raw) return "";

  const withoutGeneric = raw
    .replace(/\b(show|find|search|recommend|suggest|give|watch|anime|please|me|i|want|need|today|tonight|something|with|for|top|best)\b/gi, " ")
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
  const animeId = aniflixMatch ? `a${aniflixMatch.aid}` : String(media?.id || "");
  const watchAnimeId = aniflixMatch ? `a${aniflixMatch.aid}` : String(media?.id || "");
  const score = Number(media?.averageScore) ? (Number(media.averageScore) / 10).toFixed(1) : null;
  const description = stripHtml(media?.description);

  return {
    key: animeId,
    title: titleFromMedia(media),
    subtitle: aniflixMatch ? "AniList + Aniflix" : "AniList",
    posterImage: media?.coverImage?.extraLarge || media?.coverImage?.large || null,
    bannerImage: media?.bannerImage || null,
    description: description ? description.slice(0, 220) : "",
    genres: Array.isArray(media?.genres) ? media.genres.slice(0, 4) : [],
    format: media?.format || null,
    episodes: Number(media?.episodes) || null,
    status: media?.status || null,
    score,
    anilistId: String(media?.id || ""),
    aniflixAid: aniflixMatch ? String(aniflixMatch.aid) : null,
    infoHref: aniflixMatch ? `/anime/info/a${aniflixMatch.aid}` : `/anime/info/${media?.id}`,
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

function dedupeCards(cards) {
  const seen = new Set();
  const output = [];
  for (const card of cards) {
    const key = card?.aniflixAid ? `a:${card.aniflixAid}` : `i:${card?.anilistId || card?.title}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(card);
  }
  return output;
}

async function fetchCatalogCards({ prompt, aniflixData, preferHindi }) {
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

  const searchResult = await AdvancedSearch("", null, null, format, filterList, sortby, 1);
  const media = Array.isArray(searchResult?.media) ? searchResult.media.slice(0, count) : [];
  const indexes = buildAniflixIndexes(aniflixData);

  let cards = media.map((item) => {
    const directMatch = indexes.byAnilistId.get(String(item?.id || ""));
    return createAniListCard(item, directMatch || null);
  });

  const aniflixOnlyFiltered = aniflixData.filter((item) => {
    if (item?.anilist_id !== null) return false;
    const itemGenres = Array.isArray(item?.genre) ? item.genre.map((entry) => normalizeSearchText(entry)) : [];
    if (enrichedGenres.length > 0 && !enrichedGenres.every((genre) => itemGenres.includes(normalizeSearchText(genre)))) {
      return false;
    }
    if (format && normalizeSearchText(item?.type || "") !== normalizeSearchText(format.replace("_", " "))) {
      return false;
    }
    return true;
  });

  const extraCards = aniflixOnlyFiltered
    .sort((left, right) => (Number(right?.imdb_rating) || 0) - (Number(left?.imdb_rating) || 0))
    .slice(0, 2)
    .map(createAniflixOnlyCard);

  cards = dedupeCards([...cards, ...extraCards]);
  if (preferHindi) {
    cards.sort((left, right) => Number(Boolean(right.hindiReady)) - Number(Boolean(left.hindiReady)));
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

async function fetchSearchCards({ prompt, aniflixData, preferHindi }) {
  const query = extractSearchCore(prompt);
  const count = detectRequestedCount(prompt);
  const indexes = buildAniflixIndexes(aniflixData);
  const result = await AdvancedSearch(query);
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
    .filter((item) => item?._nameLower.includes(queryLower) || item?._jnameLower.includes(queryLower))
    .slice(0, 3)
    .map(createAniflixOnlyCard);

  const cards = dedupeCards([...aniListCards, ...aniflixExtras]);
  if (preferHindi) {
    cards.sort((left, right) => Number(Boolean(right.hindiReady)) - Number(Boolean(left.hindiReady)));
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

  const response = await fetch(url, imageUrl ? {} : {
    method: "POST",
    body: fileBytes,
    headers: {
      "Content-Type": contentType || "image/jpeg",
    },
  });

  if (!response.ok) {
    throw new Error(`trace.moe lookup failed (${response.status})`);
  }

  const json = await response.json();
  return {
    top: Array.isArray(json?.result) ? json.result[0] || null : null,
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
            "You identify anime posters, key visuals, and scene stills. Return compact JSON only: {\"title\": string|null, \"confidence\": number, \"reason\": string}. If unsure, set title to null and confidence to 0.",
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

async function buildSceneSearchResult({ prompt, fileBytes, contentType, imageUrl, aniflixData }) {
  const imageDataUrl = fileBytes ? arrayBufferToDataUrl(fileBytes, contentType || "image/jpeg") : imageUrl;
  let sceneLookup = null;
  let topResult = null;

  try {
    sceneLookup = await traceMoeLookup({ fileBytes, contentType, imageUrl });
    topResult = sceneLookup.top;
  } catch (error) {
    sceneLookup = { error: error?.message || "Scene search failed", raw: null };
  }

  let media = null;
  let usedVisionFallback = false;
  let visionGuess = null;

  if (topResult?.anilist && Number(topResult.similarity) >= TRACE_MOE_MIN_CONFIDENCE) {
    media = await AnimeInfoAnilist(String(topResult.anilist));
  }

  if (!media && imageDataUrl) {
    visionGuess = await identifyImageWithModel({ imageDataUrl, prompt });
    if (visionGuess?.title && Number(visionGuess?.confidence || 0) >= 0.45) {
      usedVisionFallback = true;
      const searchResult = await AdvancedSearch(visionGuess.title);
      media = searchResult?.media?.[0] || null;
    }
  }

  if (!media) {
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
        sceneLookupError: sceneLookup?.error || null,
      },
    };
  }

  const aniflixMatch = aniflixData.find((item) => item?.anilist_id === String(media?.id)) || null;
  const card = createAniListCard(media, aniflixMatch);

  return {
    cards: [card],
    sceneMatch: {
      animeTitle: card.title,
      similarity: topResult ? toPercent(topResult.similarity) : null,
      episode: topResult?.episode || null,
      timestamp: topResult ? formatTimestamp(topResult.at) : null,
      previewImage: topResult?.image || null,
      previewVideo: topResult?.video || null,
      confidence: Number(topResult?.similarity) || 0,
      filename: topResult?.filename || null,
      usedVisionFallback,
      visionGuess,
    },
    meta: {
      usedVisionFallback,
      visionGuess,
      sceneLookupError: sceneLookup?.error || null,
    },
  };
}

function buildFallbackReply({ intent, prompt, cards, sceneMatch, meta, preferHindi }) {
  if (intent === "scene-search") {
    if (!cards.length) {
      const note = meta?.usedVisionFallback && meta?.visionGuess?.title
        ? `I got a weak visual guess around **${meta.visionGuess.title}**, but not enough to lock it in confidently.`
        : "I could not get a confident anime match from that image.";

      return [
        "## Scene search",
        note,
        sceneMatch?.similarity
          ? `- Best trace.moe similarity: **${sceneMatch.similarity}**`
          : "- No confident trace.moe hit was available.",
        "Try a cleaner frame, avoid heavy subtitles, or upload a full poster with model vision enabled.",
      ].join("\n");
    }

    return [
      "## Scene search",
      `I matched the image to **${cards[0].title}**.`,
      sceneMatch?.similarity ? `- Similarity: **${sceneMatch.similarity}**` : null,
      sceneMatch?.episode ? `- Episode: **${sceneMatch.episode}**` : null,
      sceneMatch?.timestamp ? `- Timestamp: **${sceneMatch.timestamp}**` : null,
      cards[0].hindiReady ? "- Direct Aniflix route is available." : "- AniList detail match is ready.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (!cards.length) {
    return [
      "## No strong match yet",
      `I could not find a solid result for **${prompt || "that request"}**.`,
      "Try a cleaner title, add a genre like `Action` or `Comedy`, or ask for a mood-based stack.",
    ].join("\n");
  }

  const intro = intent === "recommend"
    ? "## Watch picks"
    : "## Search results";

  const detailLine = meta?.genres?.length
    ? `I checked AniList for **${meta.genres.join(", ")}** and then cross-checked direct Aniflix support.`
    : `I searched AniList and then checked which matches are ready inside Aniflix.`;

  const lines = cards.slice(0, 4).map((card) => {
    const parts = [
      `- **${card.title}**`,
      card.format || null,
      card.score ? `${card.score}/10` : null,
      card.hindiReady ? "Hindi ready" : "AniList first",
    ].filter(Boolean);
    return parts.join(" - ");
  });

  return [
    intro,
    detailLine,
    preferHindi ? "I also pushed Hindi-ready matches upward where possible." : null,
    ...lines,
  ]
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

async function generateModelReply({ prompt, history, context }) {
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
          content: buildAssistantSystemPrompt(),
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
  return json?.choices?.[0]?.message?.content || null;
}

export async function runAssistantRequest({
  prompt,
  history = [],
  sceneSearch = false,
  imageUrl = "",
  imageFile = null,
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
  const aniflixData = await getAniflixData();

  let cards = [];
  let sceneMatch = null;
  let meta = {};

  if (intent === "scene-search") {
    const sceneResult = await buildSceneSearchResult({
      prompt: textPrompt,
      fileBytes,
      contentType,
      imageUrl: cleanedImageUrl,
      aniflixData,
    });
    cards = sceneResult.cards || [];
    sceneMatch = sceneResult.sceneMatch || null;
    meta = sceneResult.meta || {};
  } else if (intent === "recommend") {
    const result = await fetchCatalogCards({
      prompt: textPrompt,
      aniflixData,
      preferHindi,
    });
    cards = result.cards || [];
    meta = result.meta || {};
  } else {
    const result = await fetchSearchCards({
      prompt: textPrompt,
      aniflixData,
      preferHindi,
    });
    cards = result.cards || [];
    meta = result.meta || {};
  }

  const context = {
    brand: assistantBrand.name,
    intent,
    preferHindi,
    prompt: textPrompt,
    meta,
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
    prompt: textPrompt || (intent === "scene-search" ? "Identify this anime image." : "Help me find anime."),
    history,
    context,
  });

  const reply =
    String(modelReply || "").trim() ||
    buildFallbackReply({
      intent,
      prompt: textPrompt,
      cards,
      sceneMatch,
      meta,
      preferHindi,
    });

  return {
    ok: true,
    intent,
    reply,
    cards,
    sceneMatch,
    engine: {
      label: process.env.OPENAI_API_KEY ? "Hybrid AI + retrieval" : "Retrieval mode",
      model: process.env.OPENAI_API_KEY ? OPENAI_MODEL : null,
      skills: assistantSkillDefinitions.map((skill) => ({
        id: skill.id,
        name: skill.name,
      })),
    },
  };
}
