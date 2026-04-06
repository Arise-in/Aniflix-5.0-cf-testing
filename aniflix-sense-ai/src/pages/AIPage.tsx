import React, { useState, useCallback, useRef } from 'react';
import { Settings } from 'lucide-react';
import ChatInput from '@/components/ChatInput';
import MessageThread from '@/components/MessageThread';
import type { Message } from '@/components/MessageThread';
import SettingsPanel from '@/components/SettingsPanel';
import { useAniflix } from '@/context/AniflixContext';
import { ThinkingPhase } from '@/components/ThinkingIndicator';
import { preParseIntent } from '@/skills/intentParser';
import { getCatalogContext, findByAnilistId, findByName } from '@/skills/aniflixSearch';
import { sendToAI } from '@/skills/geminiClient';
import type { AIResponse } from '@/skills/geminiClient';
import { fetchAniListById, fetchMultipleAniList } from '@/skills/anilistQuery';
import type { AniListMedia } from '@/skills/anilistQuery';
import { searchBySceneFile, formatTimestamp } from '@/skills/traceMoe';
import { getTopAiring, getUpcoming, GENRE_IDS, getByGenre } from '@/skills/jikanClient';
import type { JikanAnime } from '@/skills/jikanClient';

const TRENDING_KEYWORDS = ['trending', 'popular', 'top', 'best', 'airing', 'current', 'right now', 'this season', 'hot'];
const UPCOMING_KEYWORDS = ['upcoming', 'next season', 'coming soon', 'future'];

function isTrendingQuery(text: string): boolean {
  const lower = text.toLowerCase();
  return TRENDING_KEYWORDS.some(k => lower.includes(k));
}

function isUpcomingQuery(text: string): boolean {
  const lower = text.toLowerCase();
  return UPCOMING_KEYWORDS.some(k => lower.includes(k));
}

function jikanToContext(items: JikanAnime[]): string {
  return JSON.stringify(items.map(a => ({
    mal_id: a.mal_id,
    name: a.title_english || a.title,
    jname: a.title_japanese,
    score: a.score,
    episodes: a.episodes,
    status: a.status,
    year: a.year,
    season: a.season,
    genres: a.genres?.map(g => g.name).join(', '),
    studio: a.studios?.[0]?.name,
  })));
}

const AIPage: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasStarted, setHasStarted] = useState(false);
  const [heroExiting, setHeroExiting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { catalog } = useAniflix();
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;

  const addMessage = useCallback((msg: Message) => {
    setMessages(prev => [...prev, msg]);
  }, []);

  const updateAssistant = useCallback((id: string, updates: Partial<Message>) => {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, ...updates } : m));
  }, []);

  const setPhase = useCallback((id: string, phase: ThinkingPhase) => {
    updateAssistant(id, { thinkingPhase: phase });
  }, [updateAssistant]);

  const speakIfEnabled = (text: string) => {
    if (localStorage.getItem('aniflix_tts') !== 'true') return;
    window.speechSynthesis?.cancel();
    const clean = text.replace(/[*#_`]/g, '').replace(/\[.*?\]\(.*?\)/g, '');
    if (clean.length > 0 && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(clean.slice(0, 500));
      window.speechSynthesis.speak(utter);
    }
  };

  const startChat = useCallback(() => {
    if (!hasStarted) {
      setHeroExiting(true);
      setTimeout(() => {
        setHasStarted(true);
        setHeroExiting(false);
      }, 320);
    }
  }, [hasStarted]);

  const handleClearConversation = useCallback(() => {
    setMessages([]);
    setHasStarted(false);
  }, []);

  const handleSend = useCallback(async (text: string) => {
    startChat();

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text };
    setTimeout(() => addMessage(userMsg), hasStarted ? 0 : 340);

    const assistantId = (Date.now() + 1).toString();
    setTimeout(() => {
      addMessage({ id: assistantId, role: 'assistant', content: '', isThinking: true, thinkingPhase: 'thinking' });
    }, hasStarted ? 0 : 360);

    try {
      const parsed = preParseIntent(text);

      await delay(hasStarted ? 100 : 500);
      setPhase(assistantId, 'searching');

      // Fetch Jikan data for trending/upcoming queries
      let jikanContext = '';
      if (isTrendingQuery(text)) {
        try {
          const trending = await getTopAiring();
          jikanContext = `\n\n## JIKAN_DATA (currently airing/trending):\n${jikanToContext(trending)}`;
        } catch {}
      } else if (isUpcomingQuery(text)) {
        try {
          const upcoming = await getUpcoming();
          jikanContext = `\n\n## JIKAN_DATA (upcoming):\n${jikanToContext(upcoming)}`;
        } catch {}
      }

      // For genre searches, also fetch from Jikan
      if (parsed.genres && parsed.genres.length > 0) {
        const genreId = GENRE_IDS[parsed.genres[0].toLowerCase()];
        if (genreId) {
          try {
            const genreResults = await getByGenre(genreId);
            jikanContext += `\n\n## JIKAN_GENRE_DATA:\n${jikanToContext(genreResults)}`;
          } catch {}
        }
      }

      const catalogContext = getCatalogContext(catalog, parsed.genres) + jikanContext;

      const history = [...messagesRef.current.filter(m => !m.isThinking && !m.isPending), userMsg]
        .slice(-14)
        .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));

      setPhase(assistantId, 'fetching');
      const aiResponse = await sendToAI(history, catalogContext);

      setPhase(assistantId, 'building');

      if (aiResponse.type === 'anime_results' && aiResponse.results) {
        const anilistIds = aiResponse.results.map(r => r.anilist_id).filter(Boolean).map(Number);
        const anilistMap = anilistIds.length > 0 ? await fetchMultipleAniList(anilistIds) : new Map<number, AniListMedia>();

        const resultItems = aiResponse.results.map(r => {
          const anilistData = anilistMap.get(Number(r.anilist_id)) || null;
          const catalogItem = findByAnilistId(catalog, r.anilist_id) || findByName(catalog, r.name) || { name: r.name };
          return { anime: catalogItem, anilistData, reason: r.reason, flavorText: r.flavor_text };
        });

        updateAssistant(assistantId, {
          content: aiResponse.message || '',
          isThinking: false,
          results: resultItems,
          flavor: aiResponse.flavor,
        });
        speakIfEnabled(aiResponse.message || '');

      } else if (aiResponse.type === 'title_detail') {
        const anilistData = aiResponse.anilist_id ? await fetchAniListById(aiResponse.anilist_id) : null;
        const catalogItem = aiResponse.anilist_id
          ? findByAnilistId(catalog, aiResponse.anilist_id) || findByName(catalog, aiResponse.name || '') || { name: aiResponse.name }
          : { name: aiResponse.name };

        updateAssistant(assistantId, {
          content: aiResponse.message || '',
          isThinking: false,
          results: [{ anime: catalogItem, anilistData, reason: aiResponse.highlight, flavorText: aiResponse.flavor_text }],
        });
        speakIfEnabled(aiResponse.message || '');

      } else if (aiResponse.type === 'relations_result') {
        updateAssistant(assistantId, {
          content: aiResponse.message || '',
          isThinking: false,
          relations: aiResponse.relations,
        });
        speakIfEnabled(aiResponse.message || '');

      } else if (aiResponse.type === 'dub_result') {
        updateAssistant(assistantId, {
          content: aiResponse.message || '',
          isThinking: false,
          dubInfo: {
            name: aiResponse.name || '',
            dubbed: aiResponse.dubbed || false,
            sources: aiResponse.sources || [],
          },
        });
        speakIfEnabled(aiResponse.message || '');

      } else if (aiResponse.type === 'scene_match') {
        // Handle new scene_match format with top_match + other_matches
        const topMatch = aiResponse.top_match;
        const topAnilistId = topMatch?.anilist_id || aiResponse.anilist_id;
        const anilistData = topAnilistId ? await fetchAniListById(topAnilistId) : null;
        const catalogItem = topAnilistId ? findByAnilistId(catalog, topAnilistId) : undefined;

        // Fetch other matches
        const otherMatches = [];
        if (aiResponse.other_matches) {
          for (const om of aiResponse.other_matches) {
            const omAnilist = om.anilist_id ? await fetchAniListById(om.anilist_id) : null;
            const omCatalog = om.anilist_id ? findByAnilistId(catalog, om.anilist_id) : undefined;
            otherMatches.push({
              anime: omCatalog,
              anilistData: omAnilist,
              episode: om.episode,
              similarity: om.similarity ? om.similarity / 100 : undefined,
            });
          }
        }

        updateAssistant(assistantId, {
          content: aiResponse.message || '',
          isThinking: false,
          sceneResult: {
            anime: catalogItem,
            anilistData,
            episode: topMatch?.episode || aiResponse.episode,
            timestamp: topMatch?.timestamp || aiResponse.timestamp,
            similarity: topMatch?.similarity ? topMatch.similarity / 100 : (aiResponse.similarity_percent ? aiResponse.similarity_percent / 100 : undefined),
            flavorText: topMatch?.flavor_text || aiResponse.flavor_text,
            otherMatches: otherMatches.length > 0 ? otherMatches : undefined,
          },
        });
        speakIfEnabled(aiResponse.message || '');

      } else {
        updateAssistant(assistantId, {
          content: aiResponse.rawText || aiResponse.message || '',
          isThinking: false,
          isStreaming: true,
        });
        speakIfEnabled(aiResponse.rawText || aiResponse.message || '');
      }

    } catch {
      updateAssistant(assistantId, {
        content: 'Something went wrong. Please try again.',
        isThinking: false,
      });
    }
  }, [hasStarted, catalog, addMessage, updateAssistant, setPhase, startChat]);

  const handleImageUpload = useCallback(async (file: File) => {
    startChat();

    setTimeout(() => addMessage({ id: Date.now().toString(), role: 'user', content: '🖼️ Uploaded an image for scene identification' }), hasStarted ? 0 : 340);

    const assistantId = (Date.now() + 1).toString();
    setTimeout(() => addMessage({ id: assistantId, role: 'assistant', content: '', isThinking: true, thinkingPhase: 'thinking' }), hasStarted ? 0 : 360);

    try {
      setPhase(assistantId, 'searching');
      const sceneResults = await searchBySceneFile(file);

      if (!sceneResults || sceneResults.length === 0) {
        updateAssistant(assistantId, { content: "I couldn't identify that scene. Try a clearer screenshot.", isThinking: false });
        return;
      }

      setPhase(assistantId, 'fetching');
      
      // Fetch AniList data for top 3 results
      const enrichedResults = await Promise.all(
        sceneResults.map(async (r) => {
          const anilistData = await fetchAniListById(r.anilistId);
          const catalogItem = findByAnilistId(catalog, r.anilistId);
          const title = anilistData?.title?.english || anilistData?.title?.romaji || 'Unknown';
          return { ...r, anilistData, catalogItem, title };
        })
      );

      setPhase(assistantId, 'building');

      // Send enriched data to AI
      const sceneSearchData = enrichedResults.map(r => ({
        anilist_id: r.anilistId,
        name: r.title,
        episode: r.episode,
        timestamp: formatTimestamp(r.from),
        similarity: Math.round(r.similarity * 100),
      }));

      const history = [{
        role: 'user' as const,
        content: `SCENE_SEARCH_DATA:\n${JSON.stringify(sceneSearchData)}\n\nThe user uploaded an anime screenshot. Based on the trace.moe matches above, respond with type "scene_match". For the top match describe the scene in 2-3 sentences like a fan who knows this moment. Be confident even at 70%+ similarity.`,
      }];

      let aiMessage = `**Scene identified!** This looks like **${enrichedResults[0].title}** (Episode ${enrichedResults[0].episode || '?'}) at ${formatTimestamp(enrichedResults[0].from)} with ${Math.round(enrichedResults[0].similarity * 100)}% confidence.`;
      let topFlavorText: string | undefined;
      let otherMatchesFromAI: AIResponse['other_matches'] | undefined;

      try {
        const aiResponse = await sendToAI(history);
        if (aiResponse.type === 'scene_match') {
          if (aiResponse.message) aiMessage = aiResponse.message;
          topFlavorText = aiResponse.top_match?.flavor_text || aiResponse.flavor_text;
          otherMatchesFromAI = aiResponse.other_matches;
        }
      } catch {}

      const otherMatches = enrichedResults.slice(1).map((r, i) => ({
        anime: r.catalogItem || undefined,
        anilistData: r.anilistData,
        episode: r.episode,
        similarity: r.similarity,
      }));

      updateAssistant(assistantId, {
        content: aiMessage,
        isThinking: false,
        sceneResult: {
          anime: enrichedResults[0].catalogItem || undefined,
          anilistData: enrichedResults[0].anilistData,
          episode: enrichedResults[0].episode,
          timestamp: formatTimestamp(enrichedResults[0].from),
          similarity: enrichedResults[0].similarity,
          flavorText: topFlavorText,
          videoUrl: enrichedResults[0].video,
          otherMatches: otherMatches.length > 0 ? otherMatches : undefined,
        },
      });
      speakIfEnabled(aiMessage);

    } catch {
      updateAssistant(assistantId, { content: 'Scene search failed. Please try again.', isThinking: false });
    }
  }, [hasStarted, catalog, addMessage, updateAssistant, setPhase, startChat]);

  return (
    <div className="scene-bg min-h-screen flex flex-col relative">
      <header className="relative z-10 px-6 py-5 flex items-center justify-between">
        <div className="logo-enter">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            <span className="text-foreground">Aniflix</span>
            <span className="text-primary"> Sense</span>
          </h1>
          <p className="text-xs font-body mt-0.5" style={{ color: 'rgba(255,255,255,0.4)', fontSize: '14px' }}>
            Your anime universe, decoded.
          </p>
        </div>
        <button
          onClick={() => setSettingsOpen(true)}
          className="p-2.5 rounded-xl text-muted-foreground hover:text-foreground transition-colors"
        >
          <Settings size={20} />
        </button>
      </header>

      {!hasStarted ? (
        <main className={`relative z-10 flex-1 flex flex-col items-center justify-center px-6 ${heroExiting ? 'hero-exit' : ''}`}>
          <div className="text-center mb-8" style={{ gap: '32px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <h2 className="hero-heading-enter font-display text-4xl sm:text-5xl md:text-[60px] font-bold text-foreground leading-tight">
              What are you watching next?
            </h2>
            <p className="hero-sub-enter text-base font-body max-w-md mx-auto" style={{ color: 'rgba(255,255,255,0.45)', fontSize: '16px' }}>
              Ask by genre, mood, title, or drop a screenshot.
            </p>
          </div>
          <ChatInput onSend={handleSend} onImageUpload={handleImageUpload} isLanding />
        </main>
      ) : (
        <>
          <main className="relative z-10 flex-1 flex flex-col max-w-3xl mx-auto w-full fade-in">
            <MessageThread messages={messages} />
          </main>
          <ChatInput
            onSend={handleSend}
            onImageUpload={handleImageUpload}
            disabled={messages.some(m => m.isThinking)}
          />
        </>
      )}

      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} onClearConversation={handleClearConversation} />
    </div>
  );
};

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export default AIPage;
