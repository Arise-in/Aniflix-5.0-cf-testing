/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { assistantBrand, assistantSkillDefinitions } from "@/lib/ai/assistantSkills";
import MarkdownRenderer from "@/components/ai/MarkdownRenderer";

const quickPrompts = [
  "Show me today's best action comedy anime",
  "Need dark psychological thriller anime with Hindi options",
  "Give me cozy slice of life anime for tonight",
  "Find this anime scene for me",
];

function ResultCard({ card }) {
  return (
    <article className="overflow-hidden rounded-[26px] border border-white/10 bg-white/[0.04]">
      <div className="relative aspect-[1.4] overflow-hidden bg-white/5">
        {card.posterImage ? (
          <img
            src={card.posterImage}
            alt={card.title}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs uppercase tracking-[0.24em] text-white/30">
            No art
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/10 to-transparent" />
        <div className="absolute left-3 top-3 rounded-full border border-primary/20 bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">
          {card.sourceLabel}
        </div>
        {card.hindiReady && (
          <div className="absolute right-3 top-3 rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100">
            Hindi ready
          </div>
        )}
      </div>

      <div className="space-y-3 p-4">
        <div>
          <p className="text-lg font-semibold text-white">{card.title}</p>
          <p className="mt-1 text-[12px] text-white/46">{card.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2 text-[11px] text-white/62">
          {card.format && <span>{card.format}</span>}
          {card.score && <span>{card.score}/10</span>}
          {card.episodes && <span>{card.episodes} eps</span>}
          {card.status && <span>{card.status}</span>}
        </div>

        {card.description && (
          <p className="line-clamp-3 text-sm leading-relaxed text-white/64">
            {card.description}
          </p>
        )}

        {card.genres?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {card.genres.map((genre) => (
              <span
                key={genre}
                className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-medium text-white/62"
              >
                {genre}
              </span>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <Link
            href={card.infoHref}
            className="inline-flex flex-1 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.05] px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
          >
            View info
          </Link>
          <Link
            href={card.watchHref}
            className="inline-flex flex-1 items-center justify-center rounded-2xl border border-primary/20 bg-primary px-3 py-2 text-sm font-semibold text-white transition hover:brightness-110"
            style={{ boxShadow: "0 18px 42px -24px rgba(var(--primary-color), 0.85)" }}
          >
            Start
          </Link>
        </div>
      </div>
    </article>
  );
}

function SceneMatchPanel({ sceneMatch }) {
  if (!sceneMatch) return null;

  return (
    <div className="overflow-hidden rounded-[24px] border border-white/10 bg-black/30">
      <div className="grid gap-4 p-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-[20px] border border-white/8 bg-white/5">
          {sceneMatch.previewVideo ? (
            <video
              src={sceneMatch.previewVideo}
              autoPlay
              muted
              loop
              playsInline
              className="h-full w-full object-cover"
            />
          ) : sceneMatch.previewImage ? (
            <img
              src={sceneMatch.previewImage}
              alt={sceneMatch.animeTitle || "Scene preview"}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full min-h-[160px] items-center justify-center text-xs uppercase tracking-[0.24em] text-white/26">
              Scene
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-primary/76">
              Scene match
            </p>
            <p className="mt-2 text-xl font-semibold text-white">
              {sceneMatch.animeTitle || "Potential anime match"}
            </p>
          </div>

          <div className="flex flex-wrap gap-3 text-[12px] text-white/62">
            {sceneMatch.similarity && <span>Similarity: {sceneMatch.similarity}</span>}
            {sceneMatch.episode && <span>Episode: {sceneMatch.episode}</span>}
            {sceneMatch.timestamp && <span>Timestamp: {sceneMatch.timestamp}</span>}
          </div>

          {sceneMatch.usedVisionFallback && (
            <div className="rounded-2xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-100">
              Scene confidence was weak, so visual fallback mode also checked the image as a poster/key visual.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ message }) {
  const isAssistant = message.role === "assistant";

  return (
    <div className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[92%] rounded-[28px] px-4 py-4 md:max-w-[82%] ${
          isAssistant
            ? "border border-white/10 bg-white/[0.045] text-white"
            : "border border-primary/20 bg-primary text-white"
        }`}
        style={isAssistant ? undefined : { boxShadow: "0 16px 38px -24px rgba(var(--primary-color), 0.85)" }}
      >
        <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em]">
          <span className={isAssistant ? "text-primary/78" : "text-white/75"}>
            {isAssistant ? assistantBrand.name : "You"}
          </span>
          {message.engine?.label && isAssistant && (
            <span className="rounded-full border border-white/10 bg-black/25 px-2 py-1 text-white/45">
              {message.engine.label}
            </span>
          )}
        </div>

        {isAssistant ? (
          <MarkdownRenderer
            content={message.content}
            className="prose prose-invert max-w-none text-sm leading-7 prose-headings:mb-3 prose-headings:mt-4 prose-p:my-3 prose-strong:text-white prose-a:text-primary prose-code:rounded prose-code:bg-white/[0.08] prose-code:px-1.5 prose-code:py-0.5 prose-pre:overflow-x-auto prose-pre:rounded-2xl prose-pre:bg-black/40 prose-blockquote:border-primary/30 prose-blockquote:text-white/68"
          />
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-7">{message.content}</p>
        )}

        {message.sceneMatch && <div className="mt-4"><SceneMatchPanel sceneMatch={message.sceneMatch} /></div>}

        {message.cards?.length > 0 && (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {message.cards.map((card) => (
              <ResultCard key={card.key} card={card} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AIConsole() {
  const [prompt, setPrompt] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [sceneSearch, setSceneSearch] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      content: [
        `# ${assistantBrand.name}`,
        assistantBrand.subheading,
        "",
        "- Ask for genres or moods and I will pull AniList matches, then mark Aniflix/Hindi-ready titles.",
        "- Turn on scene mode and upload an anime frame or poster.",
        "- Responses render in markdown and link into your existing anime pages.",
      ].join("\n"),
      cards: [],
      sceneMatch: null,
      engine: {
        label: "Ready",
      },
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return undefined;
    }

    const preview = URL.createObjectURL(imageFile);
    setImagePreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [imageFile]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, isLoading]);

  const skillNames = useMemo(
    () => assistantSkillDefinitions.map((skill) => skill.name),
    [],
  );

  const clearAttachment = () => {
    setImageFile(null);
    setImagePreview("");
    setImageUrl("");
  };

  const handleFileChange = (event) => {
    const nextFile = event.target.files?.[0] || null;
    if (!nextFile) return;
    if (nextFile.size > 6 * 1024 * 1024) {
      setError("Please keep uploads under 6MB.");
      return;
    }
    setError("");
    setImageFile(nextFile);
    setSceneSearch(true);
  };

  const sendPrompt = async (overridePrompt = null) => {
    const finalPrompt = String(overridePrompt ?? prompt).trim();

    if (!finalPrompt && !imageFile && !imageUrl) {
      setError("Write a prompt or attach an image first.");
      return;
    }

    const nextUserMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: finalPrompt || (sceneSearch ? "Find this anime scene." : "Use this image."),
    };

    setMessages((current) => [...current, nextUserMessage]);
    setPrompt("");
    setError("");
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.append("prompt", finalPrompt);
      formData.append("sceneSearch", String(sceneSearch));
      formData.append("imageUrl", imageUrl.trim());
      formData.append(
        "history",
        JSON.stringify(
          messages
            .filter((item) => item.role === "user" || item.role === "assistant")
            .map((item) => ({ role: item.role, content: item.content })),
        ),
      );
      if (imageFile) {
        formData.append("image", imageFile);
      }

      const response = await fetch("/api/ai", {
        method: "POST",
        body: formData,
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(json?.error || "AI request failed.");
      }

      setMessages((current) => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: json?.reply || "No response returned.",
          cards: Array.isArray(json?.cards) ? json.cards : [],
          sceneMatch: json?.sceneMatch || null,
          engine: json?.engine || null,
        },
      ]);
      clearAttachment();
    } catch (sendError) {
      setError(sendError?.message || "Something went wrong.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-70px)] overflow-hidden bg-[#050507] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(var(--primary-color),0.26),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.08),transparent_22%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[linear-gradient(180deg,rgba(255,255,255,0.05),transparent)]" />

      <div className="relative mx-auto grid min-h-[calc(100vh-70px)] max-w-[1500px] gap-8 px-4 pb-10 pt-24 md:px-6 lg:grid-cols-[0.92fr_minmax(0,1.08fr)] lg:px-8">
        <section className="flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.26em] text-primary/80">
              New mode
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              AI concierge
            </div>

            <h1 className="mt-6 max-w-[11ch] text-[clamp(3rem,6vw,6.2rem)] font-semibold leading-[0.96] tracking-[-0.05em]">
              {assistantBrand.name}
            </h1>
            <p className="mt-4 max-w-[28rem] text-lg leading-8 text-white/66">
              {assistantBrand.slogan}
            </p>
            <p className="mt-4 max-w-[34rem] text-sm leading-7 text-white/54">
              Ask for genres, moods, direct title search, or turn on scene mode and upload an image. The assistant checks AniList first, then marks what actually connects back into Aniflix.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              {skillNames.map((skill) => (
                <div
                  key={skill}
                  className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[11px] font-medium text-white/68"
                >
                  {skill}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 space-y-4 rounded-[30px] border border-white/10 bg-white/[0.04] p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-primary/78">
                  Quick launch
                </p>
                <p className="mt-2 text-sm text-white/58">
                  Start with one of these prompts and refine from there.
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {quickPrompts.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPrompt(item)}
                  className="rounded-[24px] border border-white/10 bg-black/25 px-4 py-4 text-left text-sm leading-6 text-white/74 transition hover:border-primary/20 hover:bg-primary/10"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="flex min-h-[72vh] flex-col overflow-hidden rounded-[34px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/42">
                Conversation
              </p>
              <p className="mt-1 text-sm text-white/60">
                Markdown replies, linked anime cards, and optional scene search.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-3 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/62">
              <input
                type="checkbox"
                checked={sceneSearch}
                onChange={(event) => setSceneSearch(event.target.checked)}
                className="h-4 w-4 accent-[rgb(var(--primary-color))]"
              />
              Scene mode
            </label>
          </div>

          <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4 md:px-5">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}

            <AnimatePresence>
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  className="flex justify-start"
                >
                  <div className="rounded-[28px] border border-white/10 bg-white/[0.045] px-4 py-4">
                    <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-primary/78">
                      {assistantBrand.name}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary" />
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary/70 [animation-delay:120ms]" />
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary/40 [animation-delay:240ms]" />
                      <span className="ml-2 text-sm text-white/58">Thinking through AniList, Aniflix, and scene data...</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="border-t border-white/10 p-4 md:p-5">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[12px] font-medium text-white/68">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                Upload image
              </label>

              {sceneSearch && (
                <input
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  placeholder="Or paste an image URL for scene search"
                  className="min-w-[240px] flex-1 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white outline-none placeholder:text-white/30"
                />
              )}

              {(imagePreview || imageUrl) && (
                <button
                  type="button"
                  onClick={clearAttachment}
                  className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[12px] font-medium text-white/62 transition hover:bg-white/[0.08]"
                >
                  Clear image
                </button>
              )}
            </div>

            {(imagePreview || imageUrl) && (
              <div className="mb-3 flex items-center gap-3 rounded-[24px] border border-white/10 bg-black/25 p-3">
                <div className="h-16 w-16 overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                  {imagePreview ? (
                    <img src={imagePreview} alt="Upload preview" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] uppercase tracking-[0.22em] text-white/38">
                      URL
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">
                    {imageFile?.name || "Remote image attached"}
                  </p>
                  <p className="mt-1 truncate text-[12px] text-white/48">
                    {imageUrl || "Scene search is armed for this upload."}
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-[28px] border border-white/10 bg-black/25 p-3">
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (!isLoading) {
                      sendPrompt();
                    }
                  }
                }}
                placeholder="Ask for a genre stack, a title search, or turn on scene mode and drop in an image..."
                className="min-h-[130px] w-full resize-none bg-transparent px-2 py-2 text-[15px] leading-7 text-white outline-none placeholder:text-white/30"
              />

              <div className="mt-3 flex flex-col gap-3 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-[12px] text-white/45">
                  Enter to send. Shift + Enter for a new line.
                </div>
                <button
                  type="button"
                  onClick={() => sendPrompt()}
                  disabled={isLoading}
                  className="inline-flex items-center justify-center rounded-2xl border border-primary/20 bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
                  style={{ boxShadow: "0 22px 50px -28px rgba(var(--primary-color), 0.92)" }}
                >
                  {isLoading ? "Thinking..." : "Send to Aniflix AI"}
                </button>
              </div>
            </div>

            {error && (
              <div className="mt-3 rounded-2xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
                {error}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
