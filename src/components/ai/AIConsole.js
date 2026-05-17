/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { assistantBrand } from "@/lib/ai/assistantSkills";
import { useSpeechSupport } from "@/components/ai/useSpeechSupport";
import {
  MessageBubble,
  ResultPill,
  ThinkingPanel,
  VoiceButton,
} from "@/components/ai/AIConsoleParts";

const quickPrompts = [
  "Need an action comedy for tonight",
  "Find dark mystery anime with Hindi options",
  "Show comforting slice of life anime",
  "Identify this anime scene",
];

const capabilityCards = [
  {
    title: "Mood picks",
    text: "Describe a vibe and Sense will turn it into sharp anime picks.",
  },
  {
    title: "Scene search",
    text: "Drop a frame, poster, or image URL and let Sense trace it back.",
  },
  {
    title: "Watch-ready routes",
    text: "Sense keeps AniList discovery and Aniflix availability clearly separated.",
  },
];

const headingStyle = {
  fontFamily: "var(--font-space-grotesk), Inter, sans-serif",
  fontWeight: 700,
};

export default function AIConsole() {
  const [prompt, setPrompt] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [sceneSearch, setSceneSearch] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeVoiceMessageId, setActiveVoiceMessageId] = useState(null);
  const [lastAutoSpokenId, setLastAutoSpokenId] = useState(null);
  const conversationRef = useRef(null);

  const {
    speechSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useSpeechSupport({
    onTranscript: (transcript, isFinal) => {
      if (!isFinal) return;
      setPrompt((current) =>
        current ? `${current.trim()} ${transcript}` : transcript,
      );
      setError("");
    },
  });

  const hasConversation = messages.length > 0;
  const latestAssistantMessage = useMemo(
    () =>
      [...messages].reverse().find((message) => message.role === "assistant") ||
      null,
    [messages],
  );

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return undefined;
    }

    const preview = URL.createObjectURL(imageFile);
    setImagePreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [imageFile]);

  // Modern chat flow doesn't force scroll past the header, so we let the layout animation pull messages up naturally.

  useEffect(() => {
    if (
      !autoSpeak ||
      !latestAssistantMessage ||
      latestAssistantMessage.id === lastAutoSpokenId ||
      !ttsSupported
    )
      return;

    speak(
      latestAssistantMessage.content,
      latestAssistantMessage.responseLanguage?.code || "en",
    );
    setActiveVoiceMessageId(latestAssistantMessage.id);
    setLastAutoSpokenId(latestAssistantMessage.id);
  }, [
    autoSpeak,
    lastAutoSpokenId,
    latestAssistantMessage,
    speak,
    ttsSupported,
  ]);

  useEffect(() => {
    setMessages((current) =>
      current.map((message) => ({
        ...message,
        isSpeaking: message.id === activeVoiceMessageId && isSpeaking,
      })),
    );
  }, [activeVoiceMessageId, isSpeaking]);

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

  const handleSpeakMessage = (message) => {
    if (!ttsSupported) return;

    if (activeVoiceMessageId === message.id && isSpeaking) {
      stopSpeaking();
      setActiveVoiceMessageId(null);
      return;
    }

    setActiveVoiceMessageId(message.id);
    speak(message.content, message.responseLanguage?.code || "en");
  };

  const sendPrompt = async (overridePrompt = null) => {
    const finalPrompt = String(overridePrompt ?? prompt).trim();
    const userContent =
      finalPrompt ||
      (sceneSearch ? "Find this anime scene." : "Use this image.");

    if (!finalPrompt && !imageFile && !imageUrl) {
      setError("Write a prompt or attach an image first.");
      return;
    }

    const nextUserMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: userContent,
    };

    const historyPayload = [
      ...messages
        .filter((item) => item.role === "user" || item.role === "assistant")
        .map((item) => ({ role: item.role, content: item.content })),
      { role: "user", content: userContent },
    ];

    setMessages((current) => [...current, nextUserMessage]);
    setPrompt("");
    setError("");
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.append("prompt", finalPrompt);
      formData.append("sceneSearch", String(sceneSearch));
      formData.append("imageUrl", imageUrl.trim());
      formData.append("history", JSON.stringify(historyPayload));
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
          presentation: json?.presentation || null,
          responseLanguage: json?.responseLanguage || {
            code: "en",
            label: "English",
          },
          isSpeaking: false,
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
    <div className="relative flex flex-col min-h-[calc(100dvh-70px)] bg-[#0a0a0a] text-white">
      {/* BACKGROUND GRADIENTS */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(var(--primary-color),0.12),transparent_25%),radial-gradient(circle_at_18%_34%,rgba(var(--primary-color),0.10),transparent_30%),radial-gradient(circle_at_82%_28%,rgba(var(--primary-color),0.08),transparent_25%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(rgba(var(--primary-color),0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(var(--primary-color),0.02)_1px,transparent_1px)] [background-size:32px_32px]" />
      <div className="pointer-events-none absolute left-1/2 top-[22rem] h-[28rem] w-[72rem] -translate-x-1/2 rounded-[999px] bg-[radial-gradient(circle_at_center,rgba(var(--primary-color),0.15),transparent_65%)] blur-3xl opacity-50" />

      {/* MAIN VIEWPORT */}
      <div className="flex-1 flex flex-col w-full" ref={conversationRef}>
        <div className="mx-auto flex flex-col min-h-full w-full max-w-[940px] px-4 md:px-6">
          {/* HEADER SPACE */}
          <motion.div
            layout
            className={`flex flex-col items-center justify-center w-full transition-all duration-700 ease-in-out ${
              hasConversation || isLoading
                ? "mt-4 md:mt-8 mb-6 md:mb-8"
                : "mt-auto mb-10"
            }`}
          >
            {!hasConversation && !isLoading ? (
              <>
                <motion.h1
                  layout
                  className="mx-auto text-center text-[clamp(2.5rem,7vw,4.5rem)] md:text-[clamp(3.5rem,7vw,5rem)] font-bold leading-[1.05] tracking-tight text-white mb-2"
                  style={headingStyle}
                >
                  Where ideas begin
                </motion.h1>
                <motion.p
                  layout
                  className="mx-auto text-center text-[15px] sm:text-[17px] leading-relaxed text-[#a1a1aa] px-4"
                >
                  Bring anime to life in seconds or discover your next binge.
                </motion.p>

                {/* CAPABILITY CARDS */}
                <motion.div
                  layout
                  className="w-full max-w-[880px] mt-10 grid gap-3 sm:gap-4 md:grid-cols-3"
                >
                  {capabilityCards.map((card) => (
                    <div
                      key={card.title}
                      className="rounded-[18px] sm:rounded-[20px] border border-white/5 bg-white/[0.02] p-4 transition-colors hover:border-primary/20 hover:bg-primary/[0.03]"
                    >
                      <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-widest text-primary/80">
                        {card.title}
                      </div>
                      <p className="mt-2 text-[13px] sm:text-sm leading-relaxed text-[#a1a1aa]">
                        {card.text}
                      </p>
                    </div>
                  ))}
                </motion.div>
              </>
            ) : (
              <motion.div
                layout
                className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-black/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-primary/85 backdrop-blur-xl"
              >
                {assistantBrand.name}{" "}
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
              </motion.div>
            )}
          </motion.div>

          {/* MESSAGES LIST */}
          <AnimatePresence>
            {(hasConversation || isLoading) && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col gap-6 w-full max-w-[880px] mx-auto mb-auto pb-4"
              >
                {messages.map((message) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    onSpeak={handleSpeakMessage}
                  />
                ))}
                {isLoading && (
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                  >
                    <ThinkingPanel />
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* PROMPT CONTAINER NATIVE PLACEMENT */}
          <motion.div
            layout
            className={`w-full max-w-[880px] mx-auto shrink-0 sticky bottom-0 z-20 pb-6 pt-2 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/95 to-transparent transition-[margin] duration-700 ease-in-out flex flex-col items-center ${
              hasConversation || isLoading ? "mt-auto mb-0" : "mt-0 mb-[12vh]"
            }`}
          >
            {/* THE TEXTAREA BOX */}
            <div className="flex flex-col w-full rounded-[20px] sm:rounded-[24px] border border-white/10 bg-[#161616]/90 shadow-[0_15px_50px_-15px_rgba(0,0,0,0.5)] focus-within:border-primary/40 focus-within:bg-[#1a1a1c]/95 focus-within:shadow-[0_20px_60px_-10px_rgba(var(--primary-color),0.2)] backdrop-blur-2xl transition-all p-3 sm:p-4">
              {/* Top controls (Scene, voice) inside the box */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2 px-1">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#a1a1aa]">
                  Sense Engine
                </div>
                <div className="flex items-center gap-2">
                  <VoiceButton
                    active={sceneSearch}
                    onClick={() => setSceneSearch((cur) => !cur)}
                  >
                    Scene
                  </VoiceButton>
                  <VoiceButton
                    active={isListening}
                    onClick={() =>
                      isListening ? stopListening() : startListening()
                    }
                    disabled={!speechSupported}
                  >
                    {isListening ? "Listening" : "Voice"}
                  </VoiceButton>
                  <VoiceButton
                    active={autoSpeak}
                    onClick={() => setAutoSpeak((cur) => !cur)}
                    disabled={!ttsSupported}
                  >
                    {autoSpeak ? "Speak on" : "Speak off"}
                  </VoiceButton>
                </div>
              </div>

              {/* Previews */}
              {(imagePreview || imageUrl) && (
                <div className="mb-3 flex items-center gap-3 rounded-[16px] border border-primary/15 bg-primary/[0.04] p-2 text-left w-max pr-4 max-w-full">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-primary/20 bg-black/40">
                    {imagePreview ? (
                      <img
                        src={imagePreview}
                        alt="Upload preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[9px] uppercase tracking-[0.2em] text-primary/50">
                        URL
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white/90 max-w-[120px] sm:max-w-[200px]">
                      {imageFile?.name || "Image attached"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearAttachment}
                    className="ml-1 rounded-full bg-white/5 p-1.5 text-white/50 hover:bg-white/10 hover:text-white transition shrink-0"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>
                </div>
              )}

              <div className="relative flex items-end sm:items-center">
                <textarea
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      if (!isLoading) sendPrompt();
                    }
                  }}
                  placeholder="Ask for a vibe, a title, a scene, or what to watch right now..."
                  className="w-full resize-none bg-transparent px-2 py-2 text-[15px] sm:text-base leading-relaxed text-white outline-none focus:ring-0 placeholder:text-[#a1a1aa] scrollbar-none min-h-[44px] max-h-[200px]"
                  rows={
                    prompt.split("\n").length > 1
                      ? Math.min(prompt.split("\n").length, 8)
                      : 1
                  }
                />

                {/* Bottom right action button */}
                <button
                  type="button"
                  onClick={() => sendPrompt()}
                  disabled={
                    isLoading || (!prompt.trim() && !imageFile && !imageUrl)
                  }
                  className="shrink-0 mb-1 sm:mb-0 ml-2 flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-primary text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:bg-primary/50 disabled:text-white/50"
                >
                  {isLoading ? (
                    <svg
                      className="animate-spin h-5 w-5"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                  ) : (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="translate-x-[1px]"
                    >
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                      <polyline points="12 5 19 12 12 19"></polyline>
                    </svg>
                  )}
                </button>
              </div>

              {/* Bottom toolbar (Upload, URL) */}
              <div className="mt-2 flex flex-wrap items-center gap-2 px-1 pt-2 border-t border-white/5">
                <label
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#a1a1aa] hover:bg-white/10 hover:text-white transition"
                  title="Upload Image"
                >
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
                  </svg>
                </label>
                {sceneSearch && (
                  <input
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Image URL..."
                    className="h-8 w-[140px] sm:w-[200px] rounded-full bg-transparent px-3 text-xs text-white outline-none focus:bg-white/5 transition flex-1 sm:flex-none border border-transparent focus:border-white/10"
                  />
                )}
                <span className="ml-auto text-[10px] text-[#71717a] hidden sm:block tracking-wide">
                  Use{" "}
                  <kbd className="font-sans font-semibold text-[#a1a1aa]">
                    Enter
                  </kbd>{" "}
                  to send •{" "}
                  <kbd className="font-sans font-semibold text-[#a1a1aa]">
                    Shift + Enter
                  </kbd>{" "}
                  for new line
                </span>
              </div>
            </div>

            {/* OUTSIDE THE BOX EXTRAS */}
            {!hasConversation && !isLoading && (
              <motion.div
                layout
                className="mt-6 flex flex-col items-center gap-4 w-full"
              >
                <div className="flex flex-wrap justify-center gap-2 px-2 w-full max-w-[800px]">
                  {quickPrompts.map((item) => (
                    <button
                      key={item}
                      onClick={() => setPrompt(item)}
                      className="rounded-full border border-white/5 bg-white/[0.02] px-3 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-[12px] text-[#a1a1aa] transition hover:border-primary/20 hover:bg-primary/[0.04] hover:text-white"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
            {error && (
              <div className="mt-4 w-full rounded-[16px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-200 shadow-xl backdrop-blur-md">
                {error}
              </div>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
