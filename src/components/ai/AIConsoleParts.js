/* eslint-disable @next/next/no-img-element */
"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import MarkdownRenderer from "@/components/ai/MarkdownRenderer";
import { assistantBrand } from "@/lib/ai/assistantSkills";

function surfaceFontStyle(weight = 600) {
  return {
    fontFamily: "var(--font-space-grotesk), Inter, sans-serif",
    fontWeight: weight,
  };
}

function formatEngineLabel(engine, responseLanguage) {
  const parts = [];
  if (engine?.label) parts.push(engine.label);
  if (responseLanguage?.label) parts.push(responseLanguage.label);
  return parts.join(" / ");
}

export function ResultPill({ children, tone = "default", className = "" }) {
  const toneClass =
    tone === "accent"
      ? "border-primary/30 bg-primary/15 text-white shadow-[0_0_15px_-3px_rgba(var(--primary-color),0.4)]"
      : tone === "warm"
        ? "border-amber-500/30 bg-amber-500/15 text-amber-50"
        : "border-primary/20 bg-primary/[0.05] text-primary/80";

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] backdrop-blur-sm ${toneClass} ${className}`}
    >
      {children}
    </span>
  );
}

export function VoiceButton({ active, onClick, disabled, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center rounded-full border px-3 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] transition-all duration-300 ${
        active
          ? "border-primary/40 bg-primary/20 text-white shadow-[0_0_20px_-5px_rgba(var(--primary-color),0.5)] scale-105"
          : "border-primary/20 bg-primary/[0.04] text-primary/70 hover:bg-primary/[0.1] hover:border-primary/30"
      } disabled:cursor-not-allowed disabled:opacity-45 disabled:scale-100 disabled:shadow-none`}
    >
      {children}
    </button>
  );
}

function MediaMeta({ card }) {
  return (
    <div className="flex flex-wrap gap-2 text-[11px] text-white/58">
      {card.format && <span>{card.format}</span>}
      {card.score && <span>{card.score}/10</span>}
      {card.episodes && <span>{card.episodes} eps</span>}
      {card.status && <span>{card.status}</span>}
    </div>
  );
}

function SpotlightCard({ card, compact = false }) {
  return (
    <article
      className={`group relative overflow-hidden rounded-[24px] sm:rounded-[28px] border border-primary/20 bg-black/40 shadow-[0_10px_40px_-20px_rgba(var(--primary-color),0.15)] transition-all hover:border-primary/40 hover:shadow-[0_10px_40px_-15px_rgba(var(--primary-color),0.25)] ${compact ? "" : "min-h-[340px] sm:min-h-[360px]"}`}
    >
      <div className="absolute inset-0">
        {card.bannerImage || card.posterImage ? (
          <img
            src={card.bannerImage || card.posterImage}
            alt={card.title}
            className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.03] group-hover:opacity-80 opacity-60 mix-blend-luminosity"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(circle_at_top,rgba(var(--primary-color),0.25),transparent_60%)]" />
        )}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,4,6,0.2),rgba(4,4,6,0.75)_50%,rgba(4,4,6,0.98))]" />
        <div className="absolute inset-0 bg-primary/[0.03] opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
      </div>

      <div className="relative flex h-full flex-col justify-between p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <ResultPill tone="accent">
            {card.sourceLabel || "Sense pick"}
          </ResultPill>
          {card.hindiReady && <ResultPill tone="warm">Hindi ready</ResultPill>}
        </div>

        <div className="space-y-3">
          <div>
            <h3
              className={`${compact ? "text-xl" : "text-[clamp(1.65rem,3vw,2.6rem)]"} leading-[0.95] text-white`}
              style={surfaceFontStyle(700)}
            >
              {card.title}
            </h3>
            {card.subtitle && (
              <p className="mt-2 text-sm text-white/58">{card.subtitle}</p>
            )}
          </div>

          <MediaMeta card={card} />

          {card.description && (
            <p
              className={`${compact ? "line-clamp-3" : "line-clamp-4"} max-w-[48ch] text-sm leading-7 text-white/68`}
            >
              {card.description}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              href={card.infoHref}
              className="inline-flex flex-1 sm:flex-none items-center justify-center rounded-full border border-primary/20 bg-primary/[0.05] px-4 py-2 sm:py-2.5 text-sm font-semibold text-primary/90 backdrop-blur-md transition hover:bg-primary/[0.1] hover:border-primary/40"
            >
              Open info
            </Link>
            <Link
              href={card.watchHref}
              className="inline-flex flex-1 sm:flex-none items-center justify-center rounded-full border border-primary/30 bg-primary px-5 py-2 sm:py-2.5 text-sm font-semibold text-white transition hover:brightness-110 shadow-[0_0_20px_-5px_rgba(var(--primary-color),0.6)]"
            >
              Watch now
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

function CompactCard({ card }) {
  return (
    <article className="group overflow-hidden rounded-[20px] sm:rounded-[24px] border border-primary/15 bg-primary/[0.02] shadow-[0_5px_15px_-10px_rgba(var(--primary-color),0.1)] transition-all hover:border-primary/30 hover:bg-primary/[0.04]">
      <div className="relative aspect-[1.08] overflow-hidden bg-primary/5">
        {card.posterImage ? (
          <img
            src={card.posterImage}
            alt={card.title}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.05] group-hover:opacity-90 opacity-80 mix-blend-luminosity"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[10px] sm:text-[11px] uppercase tracking-[0.24em] text-primary/40 font-semibold bg-[radial-gradient(circle_at_center,rgba(var(--primary-color),0.15),transparent)]">
            NO ART
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
        <div className="absolute left-3 top-3">
          <ResultPill tone="accent">{card.sourceLabel || "Sense"}</ResultPill>
        </div>
      </div>

      <div className="space-y-3 p-3 sm:p-4">
        <div>
          <p
            className="text-[15px] sm:text-[17px] font-bold text-white leading-tight"
            style={surfaceFontStyle(700)}
          >
            {card.title}
          </p>
          {card.subtitle && (
            <p className="mt-1 text-[11px] sm:text-[12px] text-white/50 line-clamp-1">
              {card.subtitle}
            </p>
          )}
        </div>
        <MediaMeta card={card} />
        <div className="flex gap-2 pt-1">
          <Link
            href={card.infoHref}
            className="inline-flex flex-1 items-center justify-center rounded-[14px] border border-primary/20 bg-primary/[0.05] px-3 py-1.5 sm:py-2 text-[13px] sm:text-sm font-semibold text-primary/90 transition hover:bg-primary/[0.1] hover:border-primary/40"
          >
            Info
          </Link>
          <Link
            href={card.watchHref}
            className="inline-flex flex-1 items-center justify-center rounded-[14px] border border-primary/30 bg-primary px-3 py-1.5 sm:py-2 text-[13px] sm:text-sm font-semibold text-white transition hover:brightness-110 shadow-[0_0_15px_-5px_rgba(var(--primary-color),0.5)]"
          >
            Watch
          </Link>
        </div>
      </div>
    </article>
  );
}

function ScenePanel({ sceneMatch, card }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="overflow-hidden rounded-[20px] sm:rounded-[24px] border border-primary/30 bg-black/40 shadow-[0_0_30px_-10px_rgba(var(--primary-color),0.2)]">
        {sceneMatch?.previewVideo ? (
          <video
            src={sceneMatch.previewVideo}
            autoPlay
            muted
            loop
            playsInline
            className="h-full w-full object-cover min-h-[160px] sm:min-h-[220px]"
          />
        ) : sceneMatch?.previewImage ? (
          <img
            src={sceneMatch.previewImage}
            alt={sceneMatch.animeTitle || "Scene preview"}
            className="h-full w-full object-cover min-h-[160px] sm:min-h-[220px]"
          />
        ) : (
          <div className="flex min-h-[160px] sm:min-h-[220px] items-center justify-center text-sm font-semibold text-primary/40 uppercase tracking-widest bg-[radial-gradient(circle_at_center,rgba(var(--primary-color),0.1),transparent)]">
            Preview
          </div>
        )}
      </div>

      <div className="rounded-[20px] sm:rounded-[28px] border border-primary/20 bg-primary/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap gap-2">
          <ResultPill tone="accent">Scene match</ResultPill>
          {sceneMatch?.confident === false && (
            <ResultPill tone="warm">Low confidence</ResultPill>
          )}
        </div>
        <h3
          className="mt-4 text-[clamp(1.4rem,3vw,2.4rem)] leading-tight text-white font-bold"
          style={surfaceFontStyle(700)}
        >
          {sceneMatch?.animeTitle || card?.title || "Potential anime match"}
        </h3>
        <div className="mt-3 flex flex-wrap gap-3 text-[12px] sm:text-[13px] text-primary/70 font-medium">
          {sceneMatch?.similarity && (
            <span className="flex items-center gap-1.5">
              <div className="h-1.5 w-1.5 rounded-full bg-primary/80" />{" "}
              Similarity {sceneMatch.similarity}
            </span>
          )}
          {sceneMatch?.episode && (
            <span className="flex items-center gap-1.5">
              <div className="h-1.5 w-1.5 rounded-full bg-primary/80" /> Episode{" "}
              {sceneMatch.episode}
            </span>
          )}
          {sceneMatch?.timestamp && (
            <span className="flex items-center gap-1.5">
              <div className="h-1.5 w-1.5 rounded-full bg-primary/80" />{" "}
              {sceneMatch.timestamp}
            </span>
          )}
        </div>
        {sceneMatch?.usedVisionFallback && (
          <p className="mt-4 text-[13px] sm:text-sm leading-relaxed text-white/70 bg-primary/[0.05] p-3 rounded-[14px] border border-primary/10">
            Trace confidence was weak, so Sense also checked the frame like a
            poster or key visual.
          </p>
        )}
        {card && (
          <div className="mt-5 sm:mt-6">
            <SpotlightCard card={card} compact />
          </div>
        )}
      </div>
    </div>
  );
}

export function ResultDeck({ message }) {
  const cards = Array.isArray(message.cards) ? message.cards : [];
  const presentation =
    message.presentation ||
    (message.sceneMatch
      ? "scene-focus"
      : cards.length <= 1
        ? "spotlight"
        : cards.length === 2
          ? "duo"
          : "bento");

  if (!cards.length && !message.sceneMatch) return null;
  if (presentation === "scene-focus")
    return (
      <ScenePanel sceneMatch={message.sceneMatch} card={cards[0] || null} />
    );
  if (cards.length === 1 || presentation === "spotlight")
    return <SpotlightCard card={cards[0]} />;
  if (presentation === "duo")
    return (
      <div className="grid gap-3 md:grid-cols-2">
        {cards.slice(0, 2).map((card) => (
          <SpotlightCard key={card.key} card={card} compact />
        ))}
      </div>
    );
  if (presentation === "bento") {
    const [leadCard, ...restCards] = cards;
    return (
      <div className="space-y-3">
        <SpotlightCard card={leadCard} compact />
        <div className="grid gap-3 md:grid-cols-2">
          {restCards.map((card) => (
            <CompactCard key={card.key} card={card} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-3">
        {cards.map((card) => (
          <div key={card.key} className="w-[240px] flex-none">
            <CompactCard card={card} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ThinkingPanel() {
  const steps = [
    "Reading the request",
    "Scanning AniList context",
    "Cross-checking Aniflix support",
  ];
  return (
    <div className="overflow-hidden rounded-[20px] sm:rounded-[28px] border border-primary/20 bg-primary/[0.03] shadow-[0_10px_30px_-15px_rgba(var(--primary-color),0.15)]">
      <div className="border-b border-primary/20 bg-black/20 px-4 py-2.5 sm:py-3 text-[10px] font-bold uppercase tracking-[0.24em] text-primary/90">
        {assistantBrand.name}
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="relative overflow-hidden rounded-[16px] sm:rounded-[22px] border border-primary/30 bg-[radial-gradient(circle_at_center,rgba(var(--primary-color),0.15),transparent_70%)] p-4 sm:p-6">
          <motion.div
            className="absolute inset-x-[5%] top-1/2 h-[2px] bg-gradient-to-r from-transparent via-primary/80 to-transparent blur-[1px]"
            animate={{ x: ["-24%", "24%", "-24%"] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
          <div className="relative flex items-center gap-3">
            <motion.span
              className="h-3 w-3 rounded-full bg-primary shadow-[0_0_10px_rgba(var(--primary-color),0.8)]"
              animate={{ scale: [0.9, 1.25, 0.9], opacity: [0.5, 1, 0.5] }}
              transition={{ duration: 1.2, repeat: Infinity }}
            />
            <p className="text-[13px] sm:text-sm font-medium text-white/80">
              Sense is pulling anime context and shaping the answer.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          {steps.map((step, index) => (
            <motion.div
              key={step}
              className="flex items-center gap-3 rounded-[14px] sm:rounded-2xl border border-primary/15 bg-primary/[0.04] px-3 sm:px-4 py-2.5 sm:py-3"
              animate={{ opacity: [0.5, 1, 0.5] }}
              transition={{
                duration: 1.5,
                repeat: Infinity,
                delay: index * 0.15,
              }}
            >
              <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--primary-color),0.6)]" />
              <span className="text-[13px] sm:text-sm font-medium text-primary/80">
                {step}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MessageBubble({ message, onSpeak }) {
  if (message.role !== "assistant") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[92%] rounded-[20px] sm:rounded-[24px] border border-primary/30 bg-[linear-gradient(180deg,rgba(var(--primary-color),0.2),rgba(var(--primary-color),0.1))] px-4 sm:px-5 py-3 sm:py-4 text-white md:max-w-[64%] shadow-[0_5px_20px_-5px_rgba(var(--primary-color),0.25)] backdrop-blur-md">
          <div className="mb-1.5 sm:mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90">
            You
          </div>
          <p className="whitespace-pre-wrap text-[14px] sm:text-[15px] leading-relaxed text-white/95 font-medium">
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[100%] sm:max-w-[98%] space-y-4 sm:space-y-5 rounded-[24px] sm:rounded-[32px] border border-primary/20 bg-[linear-gradient(180deg,rgba(var(--primary-color),0.08),rgba(0,0,0,0.4))] p-4 sm:p-5 md:max-w-[92%] md:p-6 shadow-[0_10px_35px_-10px_rgba(var(--primary-color),0.1)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/15 pb-3 sm:pb-4">
          <div>
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.24em] text-primary">
              {assistantBrand.name}
            </div>
            <div className="mt-1.5 text-[10px] sm:text-[11px] font-medium tracking-wide text-primary/60">
              {formatEngineLabel(message.engine, message.responseLanguage) ||
                "Sense response"}
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            {message.cards?.length > 0 && (
              <ResultPill tone="accent">
                {message.cards.length} picks
              </ResultPill>
            )}
            {message.sceneMatch && (
              <ResultPill tone="warm">Scene mode</ResultPill>
            )}
            <VoiceButton onClick={() => onSpeak?.(message)}>
              {message.isSpeaking ? "Stop voice" : "Speak"}
            </VoiceButton>
          </div>
        </div>

        <MarkdownRenderer
          content={message.content}
          className="prose prose-invert max-w-none text-[14px] sm:text-[15px] leading-relaxed prose-headings:mb-3 prose-headings:mt-5 prose-headings:text-white prose-headings:font-bold prose-p:my-3 prose-strong:text-white prose-a:text-primary prose-a:no-underline hover:prose-a:underline prose-a:font-semibold prose-code:rounded-md prose-code:bg-primary/[0.15] prose-code:text-primary/90 prose-code:px-1.5 prose-code:py-0.5 prose-pre:overflow-x-auto prose-pre:rounded-[18px] prose-pre:border prose-pre:border-primary/20 prose-pre:bg-black/60 prose-pre:shadow-[inset_0_0_20px_rgba(var(--primary-color),0.05)] prose-blockquote:border-primary/50 prose-blockquote:bg-primary/[0.03] prose-blockquote:px-4 prose-blockquote:py-1 prose-blockquote:rounded-r-xl prose-blockquote:text-white/80 prose-li:my-1 prose-ul:my-3 text-white/90"
        />
        <ResultDeck message={message} />
      </div>
    </div>
  );
}
