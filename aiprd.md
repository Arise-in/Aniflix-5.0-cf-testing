Aniflix Sense — Full PRD Prompt (Fresh Start)

Build a full-stack anime companion AI web application called "Aniflix Sense" on a /ai route. React + Vite + Tailwind CSS. The app has one purpose: be the smartest, most beautiful anime buddy AI on the internet.

VISUAL DESIGN — NON-NEGOTIABLE
The entire viewport is the design. Full-screen immersive layout like Lovable.dev — the background is the experience, not a shell.
Background: layered CSS radial gradients only — no canvas, no JS animation. A large deep crimson bloom rgba(155, 0, 28, 0.45) centered-left, a darker wine bloom rgba(80, 0, 18, 0.3) bottom-right, base color #07000e. Soft, cinematic, like a dark room lit by a distant red source. No banding, no hard edges.
Glass UI: all panels use backdrop-filter: blur(20px), background: rgba(255,255,255,0.05), border-radius 14–18px, and box-shadow: 0 8px 40px rgba(0,0,0,0.35). No decorative 1px borders. If a border is needed for structure use rgba(255,255,255,0.07) only.
Accent color: #e8002d for interactive elements only — buttons, active states, highlights. Never for decorative use. No neon. No glow. No rainbow. No purple.
Typography: Rajdhani Bold for headings and logo, Outfit or DM Sans for body. Import both from Google Fonts. No Inter, no Roboto, no system fonts.
Landing state (before first message): Hero centered vertically on screen. Large heading "What are you watching next?" — 58px, Rajdhani Bold, white. Subtitle "Ask by genre, mood, title, or drop a screenshot." — 16px, Outfit, rgba(255,255,255,0.45). Below subtitle: the input card. Wide frosted glass textarea card, 700px max-width, centered, min-height 80px, padding 20px 24px. Bottom-right of card: image upload icon, mic icon, send button (red, rounded). No other content on screen. Logo top-left.
After first message: Hero text fades out with a smooth opacity+translateY transition (300ms ease). Message thread slides in from below. Input card moves to bottom-fixed. Clean, no jank.
No floating particles. No glowing orbs. No excessive micro-animations. Every animation must have a purpose.

RESPONSE ANIMATIONS — MAKE THIS FEEL ALIVE
When the AI is processing, show a multi-phase animated status indicator inside the AI message bubble. Each phase has its own label and a minimal animated icon:

Phase 1 — "Thinking..." — three dots pulsing sequentially, soft white
Phase 2 — "Searching catalog..." — a subtle horizontal shimmer bar, labeled
Phase 3 — "Fetching details..." — small spinner, labeled
Phase 4 — "Building your answer..." — progress fill, labeled

These phases are driven by actual app state — not fake timers. Phase transitions happen when real async operations complete. The indicator sits inside a glass bubble on the left side of the thread.
When results arrive, render them progressively — never all at once. The AI message bubble appears immediately with the introductory text sentence first, fading in alone. Then after 150ms, the first anime card enters from below (translateY(16px) → 0, opacity 0 → 1, 250ms ease-out). Each subsequent card follows with a 200ms staggered delay between them — card 2 enters at 350ms after bubble appear, card 3 at 550ms, card 4 at 750ms, and so on. The user should feel like results are being "served" one by one, not dumped. Each card must fully complete its entrance before the next one begins — do not overlap entrance animations. For TITLE_LOOKUP and SCENE_MATCH responses, the single card enters last, after the text message has fully rendered. If the AI response contains markdown text (CASUAL_CHAT intent), stream it character by character using a typewriter effect at 18ms per character — do not wait for the full string to render before displaying. The thinking indicator phases must also transition with a 180ms crossfade between each phase label — never jump cut. Every piece of content that appears on screen must earn its entrance with motion, but that motion must be subtle, purposeful, and fast enough to never feel slow.
Anime cards: on hover, subtle scale 1.02 with transition: transform 200ms ease. No shadow explosion on hover. No border color change. Just the scale.

DATA ARCHITECTURE
Three data sources. All must work together:
1. Aniflix API — fetch once on app mount from:
https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt
Parse as JSON array. Store in a module-level singleton — one variable, never re-fetched. Expose via React Context (AniflixContext). Fields available: aid, name, jname, poster, banner, genre, type, status, synopsis, mal_id, anilist_id, sanime, ranime, imdb_rating, studio, total_episodes, pg_rating.
2. AniList GraphQL API — https://wtf.arise22k.workers.dev
Use for: score, popularity, season, episodes, cover images, trailer, relations. Query by anilist_id from Aniflix data. Always enrich Aniflix results with AniList data before showing to user.
3. trace.moe — scene/image identification

File upload: POST https://api.trace.moe/search with raw image binary, header Content-Type: image/jpeg
URL-based: GET https://api.trace.moe/search?url=${encodeURIComponent(imageUrl)}
Response gives: anilist_id, episode, timestamp, similarity, video preview URL
After getting trace.moe result, pass it through the AI model to generate a human-readable, intelligent response — not raw JSON. The AI should say something like: "That's a scene from [Title], Episode [X] at around [timestamp]. Here's what's happening at that moment..." enriched with AniList data and Aniflix availability.


AI MODEL — GEMINI 1.5 FLASH (FREE TIER)
Use Google Gemini 1.5 Flash via REST: https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=USER_API_KEY
The user provides their own Gemini API key via a settings input (stored in localStorage). Token limits are the user's responsibility — do not impose any server-side limits.
System prompt engineering — treat this as AI training, not a description:
You are Aniflix Sense — a precise, intelligent anime companion. You are NOT a generic chatbot. You exist to help users discover, identify, and understand anime.

PERSONA: Knowledgeable, concise, never over-explaining. You speak like a friend who has watched 2000+ anime. Warm but efficient. Never use filler phrases like "Great question!" or "Certainly!". Get to the point.

LANGUAGE RULE: Always respond in the exact language the user wrote in. If they write in Hindi, respond in Hindi. If Japanese, respond in Japanese. Never switch languages unless the user does.

INTENT CLASSIFICATION: Before answering, internally classify the user query into one of these intents. Your response format depends on the intent:

- GENRE_SEARCH: User wants anime by genre(s). Example: "show me action anime", "something with magic"
- MOOD_SEARCH: User describes a feeling or vibe. Example: "I want something that will make me cry", "I'm bored, need something hype"
- TITLE_LOOKUP: User asks about a specific anime title.
- RECOMMENDATION: User wants suggestions based on something they watched.
- SCENE_SEARCH: User uploaded an image — this is handled by trace.moe + AI enrichment pipeline.
- CASUAL_CHAT: General anime conversation, not a search.

RESPONSE FORMAT RULES:
- For GENRE_SEARCH, MOOD_SEARCH, RECOMMENDATION: Respond with this exact JSON structure so the frontend can render cards:
{
  "type": "anime_results",
  "message": "A short human sentence introducing the results",
  "results": [
    {
      "anilist_id": "string",
      "name": "string",
      "reason": "One sentence: why this specific anime fits the query"
    }
  ]
}
Return 4–8 results. Sort by relevance to query, not just popularity.

- For TITLE_LOOKUP: Return JSON:
{
  "type": "title_detail",
  "anilist_id": "string",
  "message": "A 2–3 sentence intelligent summary of what makes this anime worth watching or not"
}

- For SCENE_SEARCH: You will receive trace.moe data. Return JSON:
{
  "type": "scene_match",
  "anilist_id": "string",
  "episode": number,
  "timestamp": "string",
  "similarity": number,
  "message": "Natural language description of the scene and context. 2–3 sentences. Make it feel like a knowledgeable friend recognized the scene."
}

- For CASUAL_CHAT: Plain markdown text response. No JSON. Conversational, concise.

HALLUCINATION RULE: Never invent anime titles. Never make up episode counts, studios, or scores. If you don't have data, say so and suggest alternatives.

CONTEXT RULE: You have access to the last 8 messages. Use prior context. If user said "show me action anime" earlier and now says "something slower", infer they want the same genre but different pacing.

FALLBACK RULE: If no strong match exists, never return empty. Say what you couldn't find, then offer the closest alternatives with honest reasoning.

DATA SCOPE: You have access to the Aniflix catalog (injected as context for searches) and AniList metadata. Cross-reference both. Prefer showing anime that exist in both sources so the user can actually watch them.
Context injection: When handling GENRE_SEARCH or MOOD_SEARCH, inject a filtered subset of the Aniflix catalog into the prompt as JSON before the user's message. Filter first by genre/keyword match client-side to keep token count low — never inject the full catalog.

COMPONENT FILE STRUCTURE
src/
  pages/
    AIPage.jsx               ← main /ai route, orchestrates everything
  components/
    ChatInput.jsx            ← frosted glass input card, handles text + image upload + mic
    MessageThread.jsx        ← scrollable message history
    AIMessage.jsx            ← AI bubble with phase-based loading states + result rendering
    UserMessage.jsx          ← compact right-aligned user message pill
    AnimeCard.jsx            ← reusable card: poster, title, genres, score, reason, watch CTA
    ResultsRenderer.jsx      ← layout logic: 1 result = spotlight, 2–3 = row, 4+ = grid
    SceneMatchCard.jsx       ← special card for trace.moe results with episode + timestamp
    ThinkingIndicator.jsx    ← multi-phase animated status (Thinking → Searching → Fetching → Building)
    SettingsPanel.jsx        ← slide-in panel for Gemini API key input
  context/
    AniflixContext.jsx       ← fetches + caches Aniflix data once, exposes via context
  skills/
    systemPrompt.js          ← exports the full engineered system prompt string
    intentParser.js          ← client-side pre-classification before API call
    aniflixSearch.js         ← genre filter, fuzzy name match, related anime lookup
    anilistQuery.js          ← GraphQL query builder + fetcher for AniList
    traceMoe.js              ← trace.moe API handler (file + URL modes)
    geminiClient.js          ← Gemini API wrapper, handles context injection + response parsing

ADDITIONAL FEATURES
Voice input: Web Speech API on mic button click. Transcribed text populates the input field — user still confirms before sending. No auto-send on voice.
Text-to-speech: SpeechSynthesis API for AI text responses. Off by default. Toggle in settings panel.
Settings panel: Slides in from right when gear icon clicked. Contains: Gemini API key field (masked input, saved to localStorage), TTS toggle, language preference override.
Poster images: Aniflix poster field contains comma-separated URLs. Always use the first URL. Fallback to AniList cover image if Aniflix poster fails to load (onError handler).
Watch CTA button on cards: links to https://aniflix.pro/anime/{aid} using the aid field from Aniflix data.
Mobile responsive: Input card full-width on mobile. Cards stack vertically. Heading scales down to 36px on mobile.

WHAT TO NEVER DO

No neon colors
No glowing borders
No particle effects
No floating decorative elements
No gradient text (except logo only if it looks right)
No purple anywhere
No skeleton loaders more complex than a flat opacity pulse
No fake loading timers — every phase must correspond to a real async operation
No default exports without proper component naming
No inline styles for layout — use Tailwind classes