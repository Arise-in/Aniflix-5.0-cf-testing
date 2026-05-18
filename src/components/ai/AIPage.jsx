"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bookmark,
  Heart,
  History,
  LogIn,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAniflixData } from "@/lib/ai/context/AniflixContext";
import { useAuth } from "@/components/providers/AuthContext";
import { SenseIcon } from "@/lib/SvgIcons";
import { useSpeechSupport } from "./useSpeechSupport";
import ChatInput from "./ChatInput";
import MessageThread from "./MessageThread";
import SettingsPanel from "./SettingsPanel";
import { defaultPersonaId, getPersonaAvatar, getPersonaName } from "@/lib/ai/personas";
import { preParseIntent } from "@/lib/ai/skills/intentParser";
import { findByAnilistId, findByName } from "@/lib/ai/skills/aniflixSearch";
import {
  fetchAniListById,
  fetchMultipleAniList,
  searchAniListByTitle,
} from "@/lib/ai/skills/anilistQuery";
import {
  ddgSearch,
  GENRE_IDS,
  getTrending,
  getUpcoming,
  searchByGenre,
} from "@/skills/webSearch";
import {
  getBuffer,
  getRecentContext,
  getUserPreferences,
  saveToBuffer,
} from "@/skills/responseBuffer";
import styles from "./AIPage.module.css";

const TRENDING_KEYWORDS = [
  "trending",
  "popular",
  "top",
  "best",
  "airing",
  "current",
  "right now",
  "this season",
  "hot",
];
const UPCOMING_KEYWORDS = ["upcoming", "next season", "coming soon", "future"];
const WEB_SEARCH_KEYWORDS = [
  "latest",
  "news",
  "today",
  "now",
  "current",
  "recent",
  "update",
  "trending",
  "upcoming",
  "top",
];
const HERO_SENTENCES = [
  "What are you into now?",
  "What are you watching now?",
  "What are you streaming now?",
  "What are you watching today?",
  "What are you streaming today?",
  "What are you exploring today?",
  "What are you watching next?",
  "What are you streaming next?",
  "What are you binging next?",
  "What are you enjoying right now?",
  "What are you exploring right now?",
  "What are you discovering right now?",
  "What are you curious about today?",
  "What are you looking to explore today?",
  "What are you drawn to watching today?",
  "What are you planning to watch next?",
  "What are you ready to dive into next?",
  "What are you in the mood for today?",
];

const STICKY_FRAMES = [
  "https://images.alphacoders.com/605/605592.webp",
  "https://images.alphacoders.com/132/1327170.png",
  "https://images.alphacoders.com/131/1310183.png",
];

const ParallaxBackground = () => {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-[0.08] saturate-50">
      {STICKY_FRAMES.map((src, i) => (
        <motion.div
          key={src}
          className="absolute rounded-3xl overflow-hidden"
          style={{
            width: "30vw",
            height: "40vh",
            left: i === 0 ? "-5%" : i === 1 ? "75%" : "35%",
            top: i === 0 ? "10%" : i === 1 ? "45%" : "-15%",
            filter: "blur(40px)",
          }}
          animate={{
            y: [0, -20, 0],
            x: [0, i % 2 === 0 ? 15 : -15, 0],
            scale: [1, 1.05, 1],
          }}
          transition={{
            duration: 12 + i * 4,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          <img src={src} alt="" className="w-full h-full object-cover" />
        </motion.div>
      ))}
    </div>
  );
};

function formatHistoryStamp(ts) {
  if (!ts) return "";

  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getHistoryPreview(entry) {
  if (!entry) return "";
  if (typeof entry === "string") return entry;

  if (entry.content) return String(entry.content);
  if (entry.message) return String(entry.message);
  if (entry.sceneResult?.anime?.name)
    return `Scene match: ${entry.sceneResult.anime.name}`;
  if (entry.results?.[0]?.anime?.name)
    return `Picked for you: ${entry.results[0].anime.name}`;
  if (entry.relations?.[0]?.name)
    return `Related entry: ${entry.relations[0].name}`;
  if (entry.dubInfo?.name) return `Dub info: ${entry.dubInfo.name}`;

  return "Saved Sense reply.";
}

function includesKeyword(input, keywords) {
  const lower = String(input || "").toLowerCase();
  return keywords.some((keyword) => lower.includes(keyword));
}

function isTrendingQuery(input) {
  return includesKeyword(input, TRENDING_KEYWORDS);
}

function isUpcomingQuery(input) {
  return includesKeyword(input, UPCOMING_KEYWORDS);
}

function shouldUseWebSearch(input) {
  return includesKeyword(input, WEB_SEARCH_KEYWORDS);
}

function normalizeSimilarity(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  if (numeric > 1 && numeric <= 100) return numeric / 100;
  return numeric;
}

function isTtsEnabled() {
  if (typeof window === "undefined") return false;
  return (
    localStorage.getItem("aniflix_tts") === "true" ||
    localStorage.getItem("aniflix_tts_enabled") === "true"
  );
}

function mapJikanItem(item, catalog) {
  const displayName =
    item?.title_english ||
    item?.title ||
    item?.title_japanese ||
    "Unknown anime";
  const catalogMatch =
    findByName(catalog, displayName) ||
    findByName(catalog, item?.title) ||
    findByName(catalog, item?.title_japanese) ||
    null;

  return {
    mal_id: item?.mal_id,
    name: displayName,
    jname: item?.title_japanese || "",
    anilist_id: catalogMatch?.anilist_id || null,
    aid: catalogMatch?.aid || null,
    score: item?.score || null,
    episodes: item?.episodes || null,
    season: item?.season || null,
    year: item?.year || null,
    status: item?.status || null,
    genres: (item?.genres || []).map((genre) => genre.name),
    synopsis: item?.synopsis || "",
    studio: item?.studios?.[0]?.name || "",
  };
}

function buildLiveFallbackResults(liveContext) {
  const items = liveContext?.jikan?.items?.length
    ? liveContext.jikan.items
    : liveContext?.genre?.items || [];

  return items.slice(0, 6).map((item) => ({
    anilist_id: item.anilist_id || "",
    name: item.name,
    reason: item.score
      ? `Live data has this sitting around ${item.score}/10 right now.`
      : "Live data is pushing this one up right now.",
    flavor_text: item.genres?.length ? item.genres.slice(0, 2).join(" / ") : "",
  }));
}

function hasGoogleProvider(user) {
  return (
    Array.isArray(user?.providerData) &&
    user.providerData.some((provider) => provider?.providerId === "google.com")
  );
}

function mapServerCardToResult(card) {
  const score = Number(card?.score);
  const poster = card?.posterImage || "";

  return {
    anime: {
      aid: card?.aniflixAid || null,
      anilist_id: card?.anilistId || null,
      name: card?.title || "Unknown anime",
      genre: Array.isArray(card?.genres) ? card.genres.join(", ") : "",
      synopsis: card?.description || "",
      status: card?.status || null,
      studio: null,
    },
    anilistData: {
      id: card?.anilistId ? Number(card.anilistId) : undefined,
      title: {
        english: card?.title || "Unknown anime",
        romaji: card?.title || "Unknown anime",
      },
      coverImage: {
        extraLarge: poster,
        large: poster,
        medium: poster,
      },
      bannerImage: card?.bannerImage || "",
      description: card?.description || "",
      genres: Array.isArray(card?.genres) ? card.genres : [],
      format: card?.format || null,
      episodes: card?.episodes || null,
      status: card?.status || null,
      averageScore: Number.isFinite(score) ? Math.round(score * 10) : undefined,
      studios: {
        nodes: [],
      },
    },
    reason: card?.sourceLabel || "A strong match worth opening next.",
    flavorText: card?.subtitle || "",
  };
}

function mapServerSceneResult(sceneMatch, cards) {
  const structuredCards = Array.isArray(cards)
    ? cards.map((card) => mapServerCardToResult(card))
    : [];
  const seedCard = structuredCards[0] || null;
  const alternateMatches = Array.isArray(sceneMatch?.otherMatches)
    ? sceneMatch.otherMatches.map((match, index) => {
        const fallbackCard = structuredCards[index + 1] || null;
        return {
          anime: fallbackCard?.anime || {
            name: match?.animeTitle || match?.title || "Unknown anime",
            synopsis: "",
          },
          anilistData: fallbackCard?.anilistData || null,
          episode: match?.episode ?? null,
          similarity: normalizeSimilarity(
            match?.confidence ?? match?.similarity,
          ),
        };
      })
    : structuredCards.slice(1).map((card) => ({
        anime: card.anime,
        anilistData: card.anilistData,
      }));

  return {
    anime: seedCard?.anime || {
      name: sceneMatch?.animeTitle || "Unknown anime",
      synopsis: "",
    },
    anilistData: seedCard?.anilistData || null,
    episode: sceneMatch?.episode ?? null,
    timestamp: sceneMatch?.timestamp || "",
    similarity: normalizeSimilarity(sceneMatch?.confidence),
    flavorText:
      sceneMatch?.flavorText ||
      (sceneMatch?.filename ? `Matched from ${sceneMatch.filename}` : ""),
    videoUrl: sceneMatch?.previewVideo || "",
    otherMatches: alternateMatches,
  };
}

async function hydrateResultItem(seed, catalog, prefetchedMap = new Map()) {
  let catalogMatch = seed?.anilist_id
    ? findByAnilistId(catalog, seed.anilist_id)
    : findByName(catalog, seed?.name);
  let anilistData = seed?.anilist_id
    ? prefetchedMap.get(Number(seed.anilist_id)) || null
    : null;

  if (!anilistData && catalogMatch?.anilist_id) {
    anilistData =
      prefetchedMap.get(Number(catalogMatch.anilist_id)) ||
      (await fetchAniListById(catalogMatch.anilist_id));
  }

  if (!anilistData && seed?.name) {
    anilistData = await searchAniListByTitle(seed.name);
  }

  if (
    !catalogMatch &&
    (anilistData?.title?.english || anilistData?.title?.romaji)
  ) {
    catalogMatch = findByName(
      catalog,
      anilistData.title.english || anilistData.title.romaji,
    );
  }

  return {
    anime: catalogMatch || {
      name: seed?.name,
      genre: anilistData?.genres?.join(", "),
      synopsis: anilistData?.description || "",
    },
    anilistData,
    reason: seed?.reason,
    flavorText: seed?.flavor_text,
  };
}

export default function AIPage() {
  const { animeData, isLoading: isCatalogLoading } = useAniflixData();
  const { user, loading: authLoading, signInWithGoogle, signOut, googleAccessToken } = useAuth();
  const [messages, setMessages] = useState([]);
  const [activePersonaId, setActivePersonaId] = useState(defaultPersonaId);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      setActivePersonaId(
        localStorage.getItem("aniflix_ai_persona") || defaultPersonaId,
      );
    }
  }, []);

  const handlePersonaChange = useCallback((newPersonaId) => {
    setActivePersonaId(newPersonaId);
  }, []);
  const [prompt, setPrompt] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imageUrl, setImageUrl] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [historyItems, setHistoryItems] = useState([]);
  const [historySearch, setHistorySearch] = useState("");
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const messagesRef = useRef(messages);
  const isGoogleUser = hasGoogleProvider(user);
  const canUseSense = Boolean(user && isGoogleUser);
  const hasConversation = hasStarted || messages.length > 0 || isLoading;
  const showAuthGate = !authLoading && !canUseSense;
  const viewerName = String(user?.displayName || "")
    .trim()
    .split(" ")
    .filter(Boolean)[0];
  const introMessage = canUseSense
    ? `Hey${viewerName ? ` ${viewerName}` : ""}. Tell me the vibe, a title, or ask what is sitting in your saved shelf. I can read your watchlist, favorites, and recent cues before I answer, so this feels more like talking to a friend who already knows your taste.`
    : "Tell me the vibe, a title, or drop a screenshot. Sense keeps recent cues in view and lines up answers like someone who actually watches this stuff.";

  const {
    speechSupported,
    ttsSupported,
    isListening,
    speak,
    stopSpeaking,
    startListening,
    stopListening,
  } = useSpeechSupport({
    onTranscript: (transcript, isFinal) => {
      if (isFinal) {
        setPrompt((current) => `${current} ${transcript}`.trim());
      }
    },
  });

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    setHistoryItems(getBuffer().slice().reverse());
  }, [messages.length]);

  useEffect(() => {
    if (authLoading || showAuthGate || hasConversation) return undefined;

    const intervalId = setInterval(() => {
      setSentenceIndex((prev) => (prev + 1) % HERO_SENTENCES.length);
    }, 3000);

    return () => clearInterval(intervalId);
  }, [authLoading, hasConversation, showAuthGate]);

  const updateAssistant = useCallback((id, updates) => {
    setMessages((current) =>
      current.map((message) =>
        message.id === id ? { ...message, ...updates } : message,
      ),
    );
  }, []);

  const setPhase = useCallback(
    (id, phase) => {
      updateAssistant(id, { thinkingPhase: phase });
    },
    [updateAssistant],
  );

  const gatherLiveContext = useCallback(
    async (content, parsed) => {
      const context = {};
      const tasks = [];

      if (isUpcomingQuery(content)) {
        tasks.push(
          getUpcoming()
            .then((items) => {
              context.jikan = {
                mode: "upcoming",
                items: items.map((item) => mapJikanItem(item, animeData)),
              };
            })
            .catch(() => {}),
        );
      } else if (isTrendingQuery(content)) {
        tasks.push(
          getTrending()
            .then((items) => {
              context.jikan = {
                mode: "trending",
                items: items.map((item) => mapJikanItem(item, animeData)),
              };
            })
            .catch(() => {}),
        );
      }

      const liveGenre = (parsed?.genres || []).find(
        (genre) => GENRE_IDS[String(genre).toLowerCase()],
      );
      if (liveGenre) {
        tasks.push(
          searchByGenre(GENRE_IDS[String(liveGenre).toLowerCase()])
            .then((items) => {
              context.genre = {
                name: liveGenre,
                items: items.map((item) => mapJikanItem(item, animeData)),
              };
            })
            .catch(() => {}),
        );
      }

      if (shouldUseWebSearch(content)) {
        tasks.push(
          ddgSearch(content)
            .then((web) => {
              if (
                web?.abstract ||
                web?.abstractText ||
                web?.relatedTopics?.length
              ) {
                context.web = { query: content, ...web };
              }
            })
            .catch(() => {}),
        );
      }

      await Promise.allSettled(tasks);
      return context;
    },
    [animeData],
  );

  const handleGoogleAccess = useCallback(async () => {
    if (isSigningIn) return;

    setIsSigningIn(true);
    try {
      if (user && !isGoogleUser) {
        await signOut();
      }

      const result = await signInWithGoogle();
      if (result?.success === false) {
        throw new Error(result.error || "Google sign-in failed.");
      }
    } catch (error) {
      toast.error(error?.message || "Could not start Google sign-in.");
    } finally {
      setIsSigningIn(false);
    }
  }, [isGoogleUser, isSigningIn, signInWithGoogle, signOut, user]);

  const handleClearConversation = useCallback(() => {
    if (messages.length > 0) {
      saveToBuffer(messages);
    }
    stopSpeaking();
    setMessages([]);
    setPrompt("");
    setImageFile(null);
    setImageUrl("");
    setHasStarted(false);
    setIsLoading(false);
    setCurrentSessionId(null);
    setHistoryItems(getBuffer().slice().reverse());
  }, [messages, stopSpeaking]);

  const handleSend = useCallback(
    async (overridePrompt = null) => {
      if (isLoading) return;

      if (!canUseSense || typeof user?.getIdToken !== "function") {
        toast.error("Continue with Google to use Aniflix Sense.");
        return;
      }

      const content = String(overridePrompt ?? prompt).trim();
      const trimmedImageUrl = imageUrl.trim();
      const hasAttachment = Boolean(imageFile || trimmedImageUrl);

      if (!content && !hasAttachment) return;

      if (!hasStarted) {
        setHasStarted(true);
      }

      const visibleUserContent = content || "Identify this anime scene.";
      const previewUrl = imageFile
        ? URL.createObjectURL(imageFile)
        : trimmedImageUrl;
      const assistantId = `ai-${Date.now() + 1}`;

      setMessages((current) => [
        ...current,
        {
          id: `u-${Date.now()}`,
          role: "user",
          content: visibleUserContent,
          imageUrl: previewUrl || undefined,
          personaId: activePersonaId,
        },
        {
          id: assistantId,
          role: "assistant",
          content: "",
          isThinking: true,
          thinkingPhase: "thinking",
          personaId: activePersonaId,
        },
      ]);

      setPrompt("");
      if (!currentSessionId) {
        setCurrentSessionId(`session-${Date.now()}`);
      }
      setImageFile(null);
      setImageFile(null);
      setImageUrl("");
      setIsLoading(true);

      try {
        const parsed = preParseIntent(visibleUserContent);
        const finalPrompt = visibleUserContent;
        let liveContext = {};
        const idToken = await user.getIdToken();

        setPhase(assistantId, "searching");

        if (!hasAttachment) {
          liveContext = await gatherLiveContext(visibleUserContent, parsed);
        }

        const history = [
          ...messagesRef.current
            .filter((message) => !message.isThinking)
            .slice(-8)
            .map((message) => ({
              role: message.role,
              content: message.content,
            })),
          { role: "user", content: finalPrompt },
        ];
        const conversationMemory = getRecentContext();
        const userPreferences = getUserPreferences();
        const formData = new FormData();
        const personaId = activePersonaId;
        formData.append("prompt", finalPrompt);
        formData.append("sceneSearch", String(hasAttachment));
        formData.append("imageUrl", trimmedImageUrl);
        formData.append("history", JSON.stringify(history));
        formData.append("liveContext", JSON.stringify(liveContext));
        formData.append("conversationMemory", conversationMemory);
        formData.append("userPreferences", JSON.stringify(userPreferences));
        formData.append("personaId", personaId);
        if (imageFile) {
          formData.append("image", imageFile);
        }

        setPhase(assistantId, "building");
        const response = await fetch("/api/ai", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
            ...(googleAccessToken ? { "X-Google-Access-Token": googleAccessToken } : {}),
          },
          body: formData,
        });

        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(json?.error || "Sense could not respond right now.");
        }

        setPhase(assistantId, "fetching");
        let results = Array.isArray(json?.cards)
          ? json.cards.map((card) => mapServerCardToResult(card))
          : [];

        if (
          !json?.sceneMatch &&
          results.length === 0 &&
          (liveContext?.jikan?.items?.length ||
            liveContext?.genre?.items?.length)
        ) {
          const fallbackSeeds = buildLiveFallbackResults(liveContext);
          const prefetched = await fetchMultipleAniList(
            fallbackSeeds.map((item) => item?.anilist_id).filter(Boolean),
          );
          results = await Promise.all(
            fallbackSeeds
              .slice(0, 8)
              .map((item) => hydrateResultItem(item, animeData, prefetched)),
          );
        }

        const normalized = {
          content: json?.reply || "No response returned.",
          isStreaming: true,
          ...(json?.sceneMatch
            ? {
                sceneResult: mapServerSceneResult(json.sceneMatch, json.cards),
              }
            : results.length
              ? {
                  results,
                }
              : {}),
        };

        updateAssistant(assistantId, {
          ...normalized,
          isThinking: false,
        });

        setImageUrl("");
        setImageFile(null);

        if (isTtsEnabled() && normalized?.content) {
          speak(normalized.content);
        }

        // Auto-save the current thread to session history after every response
        // This ensures the current session is always reflected in the history drawer
        const currentThread = [...messagesRef.current];
        // The assistant message is already in state via updateAssistant, but we need the latest content
        const lastMsg = currentThread[currentThread.length - 1];
        if (lastMsg && lastMsg.id === assistantId) {
          lastMsg.content = normalized.content;
          if (normalized.sceneResult)
            lastMsg.sceneResult = normalized.sceneResult;
          if (normalized.results) lastMsg.results = normalized.results;
        }

        saveToBuffer(currentThread, {
          userGenres: parsed?.genres || [],
          sessionId: currentSessionId,
        });
        setHistoryItems(getBuffer().slice().reverse());
      } catch (error) {
        updateAssistant(assistantId, {
          isThinking: false,
          content: error?.message || "Something went wrong.",
          isStreaming: true,
        });
      } finally {
        setIsLoading(false);
      }
    },
    [
      activePersonaId,
      animeData,
      canUseSense,
      currentSessionId,
      gatherLiveContext,
      hasStarted,
      imageFile,
      imageUrl,
      isLoading,
      prompt,
      setPhase,
      speak,
      updateAssistant,
      user,
    ],
  );

  const isDrawerOpen = isSettingsOpen || isHistoryOpen;

  return (
    <div className={styles.page} data-lenis-prevent>
      <div className={`${styles.bloomOne} ${isDrawerOpen ? styles.bloomHidden : ""}`} />
      <div className={`${styles.bloomTwo} ${isDrawerOpen ? styles.bloomHidden : ""}`} />
      {!hasConversation && <ParallaxBackground />}

      <div className="relative z-10 grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] overflow-hidden">
        {hasConversation && !isHistoryOpen && !isSettingsOpen && (
          <div className="absolute right-4 top-3 z-50 flex items-center gap-1.5 md:right-6 md:top-5">
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className={`${styles.headerIconButton} ${styles.iconButton} rounded-full bg-white/5 p-1.5 md:p-2 backdrop-blur-md`}
              aria-label="Open Sense history"
            >
              <History size={18} />
            </button>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className={`${styles.headerIconButton} ${styles.iconButton} rounded-full bg-white/5 p-1.5 md:p-2 backdrop-blur-md`}
              aria-label="Open Sense settings"
            >
              <Settings2 size={18} />
            </button>
          </div>
        )}

        {mounted && typeof document !== "undefined" && createPortal(
          <SettingsPanel
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            onClearConversation={handleClearConversation}
            ttsSupported={ttsSupported}
            onPersonaChange={handlePersonaChange}
            signInWithGoogle={signInWithGoogle}
          />,
          document.body
        )}

        {mounted && typeof document !== "undefined" && createPortal(
          <AnimatePresence>
            {isHistoryOpen ? (
              <>
                <motion.button
                  type="button"
                  aria-label="Close history"
                  className={styles.drawerBackdrop}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsHistoryOpen(false)}
                />
                <motion.aside
                  className={`${styles.drawerPanel} ${styles.historyPanel}`}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className={styles.drawerHeader}>
                    <div>
                      <p className={styles.sectionTitle}>Recent chats</p>
                      <p className={styles.drawerHint}>
                        Pick up an older cue or reuse a prompt.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label="Close history"
                      onClick={() => setIsHistoryOpen(false)}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="mt-4">
                    <div className={styles.drawerField}>
                      <input
                        type="text"
                        className={styles.drawerInput}
                        placeholder="Search recent cues..."
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className={styles.historyList}>
                    {(() => {
                      const filtered = historyItems.filter((entry) => {
                        const query = historySearch.toLowerCase();
                        return (
                          entry.subject?.toLowerCase().includes(query) ||
                          entry.messages?.some((m) =>
                            m.content?.toLowerCase().includes(query),
                          )
                        );
                      });

                      if (filtered.length) {
                        return filtered.map((entry) => {
                          return (
                            <button
                              key={entry.id || `${entry.ts}-${entry.subject}`}
                              type="button"
                              className={styles.historyItem}
                              onClick={() => {
                                setMessages(entry.messages || []);
                                setCurrentSessionId(entry.id);
                                setHasStarted(true);
                                setIsHistoryOpen(false);
                              }}
                            >
                              <div className={styles.historyItemHead}>
                                <span className={styles.historyItemLabel}>
                                  Thread Subject
                                </span>
                                <span className={styles.historyStamp}>
                                  {formatHistoryStamp(entry.ts)}
                                </span>
                              </div>
                              <p className={styles.historyPrompt}>
                                {entry.subject}
                              </p>
                              <p className={styles.historySnippet}>
                                {(entry.messages || []).length} messages in this
                                vibe.
                              </p>
                            </button>
                          );
                        });
                      }

                      return (
                        <div className={styles.historyEmpty}>
                          <p className={styles.sectionTitle}>
                            {historySearch
                              ? "No matches found"
                              : "No saved chats yet"}
                          </p>
                          <p className={styles.drawerHint}>
                            {historySearch
                              ? "Try another keyword or vibe."
                              : "Once Sense answers, your recent conversations will show up here."}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                </motion.aside>
              </>
            ) : null}
          </AnimatePresence>,
          document.body
        )}

        {authLoading ? (
          <div className="flex min-h-0 items-center px-4 py-6 md:px-6 md:py-8">
            <div className="mx-auto w-full max-w-3xl">
              <div
                className={`${styles.shellSurface} rounded-[1.4rem] px-5 py-4`}
              >
                <span className={`${styles.metaPill} text-xs`}>
                  Checking your Google session...
                </span>
              </div>
            </div>
          </div>
        ) : showAuthGate ? (
          <div className="min-h-0 overflow-y-auto px-4 py-4 md:px-6 md:py-6">
            <div className="mx-auto flex min-h-full w-full max-w-3xl items-center">
              <div className={`${styles.authCard} ${styles.shellSurface}`}>
                <div className="space-y-5">
                  <div className="space-y-3">
                    <p
                      className={`${styles.bubbleMuted} text-[11px] uppercase tracking-[0.28em]`}
                    >
                      Google entry only
                    </p>
                    <h1
                      className={`${styles.heroTitle} text-[clamp(2.6rem,6vw,4.8rem)]`}
                    >
                      The room opens with Google.
                    </h1>
                    <p className={`${styles.heroSubtitle} text-sm md:text-lg`}>
                      Aniflix Sense is now tied to Google-authenticated
                      sessions. That keeps the AI off the browser key path and
                      lets this route stay member-only without opening it to
                      email logins.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={handleGoogleAccess}
                      disabled={isSigningIn}
                      className={`${styles.sendButton} min-h-[3rem] flex-1 gap-2 rounded-[1rem] px-5 text-sm font-semibold`}
                    >
                      <LogIn size={16} />
                      {isSigningIn
                        ? "Connecting..."
                        : user
                          ? "Switch to Google"
                          : "Continue with Google"}
                    </button>
                    {user && !isGoogleUser ? (
                      <button
                        type="button"
                        onClick={signOut}
                        className={`${styles.actionLink} justify-center`}
                      >
                        Use another account
                      </button>
                    ) : null}
                  </div>

                  <div
                    className={`${styles.surfaceSection} ${styles.authNote}`}
                  >
                    <p className="text-sm font-medium">
                      About the Google account request
                    </p>
                    <p className={`${styles.sectionBody} mt-2 text-sm`}>
                      This page now requires a Google-authenticated app session.
                      A true per-user Gemini OAuth flow would need a separate
                      Google Cloud OAuth client and Generative Language scopes,
                      which is different from the normal Firebase sign-in you
                      already use.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex h-full min-h-0 flex-col overflow-hidden">
              <AnimatePresence mode="wait">
                {!hasConversation ? (
                  <motion.div
                    key="hero"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    className="flex h-full min-h-0 flex-col items-center justify-start overflow-y-auto px-4 pb-6 pt-5 md:px-6 md:pt-7"
                  >
                    <div
                      className={`mx-auto flex w-full max-w-5xl flex-col items-stretch ${styles.stageShift}`}
                    >
                      <div
                        className={`${styles.introHeader} ${styles.shellSurface} mb-4 w-full rounded-[1.3rem] px-5 py-4`}
                      >
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.38,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className={styles.routeMark}
                        >
                          <motion.span
                            className={styles.routeIconShell}
                            animate={{
                              rotate: [0, -3, 0, 3, 0],
                              scale: [1, 1.04, 1],
                            }}
                            transition={{
                              duration: 5.6,
                              repeat: Infinity,
                              ease: "easeInOut",
                            }}
                            aria-hidden="true"
                          >
                            <SenseIcon className={styles.routeIcon} />
                          </motion.span>
                          <div className={styles.routeCopy}>
                            <p className={styles.routeEyebrow}>
                              {activePersonaId === "aniflix-oracle"
                                ? "Aniflix Sense"
                                : `${getPersonaAvatar(activePersonaId)} ${getPersonaName(activePersonaId)}`}
                            </p>
                            <p className={styles.routeTagline}>
                              {activePersonaId === "aniflix-oracle"
                                ? "Your anime universe, decoded."
                                : "Active Character Companion"}
                            </p>
                          </div>
                        </motion.div>

                        <div className={styles.introUtilities}>
                          <button
                            onClick={() => setIsHistoryOpen(true)}
                            className={`${styles.featurePill} hover:bg-white/10 transition-colors cursor-pointer`}
                          >
                            <History size={13} />
                            History
                          </button>
                          <button
                            onClick={() => setIsSettingsOpen(true)}
                            className={`${styles.featurePill} hover:bg-white/10 transition-colors cursor-pointer`}
                          >
                            <Settings2 size={13} />
                            Settings
                          </button>
                          <span className={styles.featurePill}>
                            <Bookmark size={13} />
                            Saved lists
                          </span>
                          <span className={styles.featurePill}>
                            <Heart size={13} />
                            Favorites
                          </span>
                        </div>
                      </div>

                      <div className="flex w-full flex-1 flex-col items-center justify-center py-[2vh] text-center">
                        <div className={`${styles.introBubbleMeta} mb-6`}></div>
                        <h2
                          className={styles.landingTitle}
                          style={{
                            display: "flex",
                            flexWrap: "nowrap",
                            justifyContent: "center",
                            columnGap: "0.22em",
                          }}
                        >
                          {HERO_SENTENCES[sentenceIndex]
                            .split(" ")
                            .map((word, index) => (
                              <span
                                key={`${index}-${word}`}
                                className="inline-flex"
                              >
                                <AnimatePresence mode="popLayout">
                                  <motion.span
                                    key={word}
                                    initial={{
                                      opacity: 0,
                                      filter: "blur(12px)",
                                      scale: 0.95,
                                      y: 5,
                                    }}
                                    animate={{
                                      opacity: 1,
                                      filter: "blur(0px)",
                                      scale: 1,
                                      y: 0,
                                    }}
                                    exit={{
                                      opacity: 0,
                                      filter: "blur(12px)",
                                      scale: 1.05,
                                      y: -5,
                                    }}
                                    transition={{
                                      duration: 0.6,
                                      ease: "easeOut",
                                    }}
                                    className="inline-block relative z-10"
                                    style={{ whiteSpace: "pre" }}
                                  >
                                    {word}
                                  </motion.span>
                                </AnimatePresence>
                              </span>
                            ))}
                        </h2>
                        <motion.p
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.8, duration: 1 }}
                          className={`${styles.heroSecondaryLine} mt-4`}
                        >
                          I read your taste before I recommend. Give me a vibe,
                          I'll find your next obsession.
                        </motion.p>
                      </div>

                      {isCatalogLoading ? (
                        <div className="pb-3 text-center">
                          <span className={`${styles.metaPill} text-xs`}>
                            Warming the catalog context...
                          </span>
                        </div>
                      ) : null}

                      <div className="mt-4 w-full">
                        <ChatInput
                          prompt={prompt}
                          setPrompt={setPrompt}
                          onSend={handleSend}
                          isLoading={isLoading}
                          imageFile={imageFile}
                          setImageFile={setImageFile}
                          imageUrl={imageUrl}
                          setImageUrl={setImageUrl}
                          isListening={isListening}
                          onToggleListen={() =>
                            isListening ? stopListening() : startListening()
                          }
                          speechSupported={speechSupported}
                          isLanding={true}
                        />
                      </div>
                      {historyItems.length ? (
                        <div className={styles.historyPreview}>
                          <div className={styles.historyPreviewHeader}>
                            <div>
                              <p className={styles.historyPreviewTitle}>
                                Recent cues
                              </p>
                              <p className={styles.historyPreviewCopy}>
                                Resume a question or pull one back into the box.
                              </p>
                            </div>
                            <button
                              type="button"
                              className={styles.actionLink}
                              onClick={() => setIsHistoryOpen(true)}
                            >
                              <History size={13} />
                              Full history
                            </button>
                          </div>
                          <div className={styles.historyPreviewList}>
                            {historyItems.slice(0, 3).map((entry) => (
                              <button
                                key={entry.id || `${entry.ts}-${entry.subject}`}
                                type="button"
                                className={styles.historyPreviewItem}
                                onClick={() => setPrompt(entry.subject || "")}
                              >
                                <span className={styles.historyPreviewPrompt}>
                                  {entry.subject || "Scene Match"}
                                </span>
                                <span className={styles.historyStamp}>
                                  {formatHistoryStamp(entry.ts)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="thread"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="mx-auto flex h-full w-full max-w-5xl min-h-0 flex-1 flex-col px-4 md:px-6"
                  >
                    <MessageThread messages={messages} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {hasConversation ? (
              <div className="mx-auto w-full max-w-5xl shrink-0">
                <ChatInput
                  prompt={prompt}
                  setPrompt={setPrompt}
                  onSend={handleSend}
                  isLoading={isLoading}
                  imageFile={imageFile}
                  setImageFile={setImageFile}
                  imageUrl={imageUrl}
                  setImageUrl={setImageUrl}
                  isListening={isListening}
                  onToggleListen={() =>
                    isListening ? stopListening() : startListening()
                  }
                  speechSupported={speechSupported}
                  isLanding={false}
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
