"use client";

import React, { useEffect, useRef, useState } from "react";
import { Heart, ImagePlus, Link2, Mic, Send, Sparkles, X } from "lucide-react";
import styles from "./AIPage.module.css";

const QUICK_CHIPS = [
  { label: "Top Action", message: "Show me the best action anime right now." },
  {
    label: "Make It Hurt",
    message: "I want something emotional that actually hits.",
  },
  { label: "My Saved List", message: "What is in my saved list right now?" },
  { label: "Trending Now", message: "What anime is trending right now?" },
  { label: "Scene Match", action: "image" },
];

const PLACEHOLDERS = [
  "Ask about any anime...",
  "Try a genre, 'dark fantasy'...",
  "Who is the director of...",
  "Find a show similar to...",
];

export default function ChatInput({
  prompt,
  setPrompt,
  onSend,
  isLoading,
  imageFile,
  setImageFile,
  imageUrl,
  setImageUrl,
  isListening,
  onToggleListen,
  speechSupported,
  isLanding = false,
}) {
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [showUrlField, setShowUrlField] = useState(Boolean(imageUrl));
  const [placeholderText, setPlaceholderText] = useState(
    "Ask about any anime...|",
  );

  useEffect(() => {
    if (!isLanding) {
      setPlaceholderText("Ask about any anime...");
      return undefined;
    }

    let active = true;
    let timeoutId;
    let stringIndex = 0;
    let charIndex = 0;
    let isDeleting = false;

    const tick = () => {
      if (!active) return;
      const currentString = PLACEHOLDERS[stringIndex];

      if (!isDeleting) {
        charIndex += 1;
        setPlaceholderText(`${currentString.slice(0, charIndex)}|`);

        if (charIndex >= currentString.length) {
          isDeleting = true;
          timeoutId = window.setTimeout(tick, 3500);
        } else {
          const rand = typeof crypto !== 'undefined' && crypto.getRandomValues
            ? crypto.getRandomValues(new Uint32Array(1))[0] / (0xffffffff + 1)
            : (Date.now() % 1000) / 1000;
          timeoutId = window.setTimeout(tick, 45 + rand * 30);
        }
      } else {
        charIndex -= 1;
        setPlaceholderText(`${currentString.slice(0, charIndex)}|`);

        if (charIndex <= 0) {
          isDeleting = false;
          stringIndex = (stringIndex + 1) % PLACEHOLDERS.length;
          timeoutId = window.setTimeout(tick, 400);
        } else {
          timeoutId = window.setTimeout(tick, 20);
        }
      }
    };

    timeoutId = window.setTimeout(tick, 800);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [isLanding]);

  const autoExpandTextarea = (value = null) => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 80)}px`;
    if (value != null && textareaRef.current.value !== value) {
      textareaRef.current.value = value;
    }
  };

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl("");
      return undefined;
    }

    const nextPreview = URL.createObjectURL(imageFile);
    setPreviewUrl(nextPreview);

    return () => URL.revokeObjectURL(nextPreview);
  }, [imageFile]);

  useEffect(() => {
    autoExpandTextarea();
  }, [prompt]);

  const canSend = Boolean(prompt.trim() || imageFile || imageUrl.trim());

  const clearAttachment = () => {
    setImageFile(null);
    setImageUrl("");
    setShowUrlField(false);
  };

  const handleSendAction = () => {
    if (isLoading || !canSend) return;
    onSend();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSendAction();
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      setImageFile(file);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleQuickChip = (chip) => {
    if (chip.action === "image") {
      fileInputRef.current?.click();
      return;
    }

    onSend(chip.message);
  };

  const attachment = (imageFile || imageUrl.trim()) && (
    <div className={styles.attachment}>
      <div className={styles.attachmentThumb}>
        {previewUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={previewUrl}
            alt="Attachment preview"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[11px] uppercase tracking-[0.2em]">
            URL
          </div>
        )}
      </div>
      <div className={styles.attachmentMeta}>
        <p className="truncate text-sm font-medium">
          {imageFile?.name || imageUrl}
        </p>
        <p className={`${styles.bubbleMuted} truncate text-xs`}>
          Scene search will use this image in context.
        </p>
      </div>
      <button
        type="button"
        className={styles.iconButton}
        onClick={clearAttachment}
        aria-label="Remove attachment"
      >
        <X size={16} />
      </button>
    </div>
  );

  const urlField = showUrlField ? (
    <input
      type="url"
      value={imageUrl}
      onChange={(event) => setImageUrl(event.target.value)}
      placeholder="Paste an image URL for scene search..."
      className={`${styles.drawerInput} mb-3 w-full`}
    />
  ) : null;

  const actionButtons = (
    <>
      <button
        type="button"
        className={styles.iconButton}
        onClick={() => fileInputRef.current?.click()}
        aria-label="Upload image"
      >
        <ImagePlus size={18} />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${showUrlField ? styles.iconButtonActive : ""}`}
        onClick={() => setShowUrlField((current) => !current)}
        aria-label="Toggle image URL field"
      >
        <Link2 size={18} />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${isListening ? styles.iconButtonActive : ""}`}
        onClick={onToggleListen}
        disabled={!speechSupported}
        aria-label={isListening ? "Stop voice input" : "Start voice input"}
      >
        <Mic size={18} />
      </button>
    </>
  );

  const textarea = (
    <textarea
      ref={textareaRef}
      value={prompt}
      onChange={(event) => {
        setPrompt(event.target.value);
        autoExpandTextarea(event.target.value);
      }}
      onKeyDown={handleKeyDown}
      placeholder={placeholderText}
      className={`${styles.textarea} text-base md:text-xl`}
      style={{
        minHeight: "2.5rem",
        maxHeight: "120px",
        resize: "none",
        overflowY: "auto",
        padding: "0.5rem",
      }}
    />
  );

  if (isLanding) {
    return (
      <div className={styles.landingComposerWrap}>
        <div
          className={`${styles.landingComposer} ${styles.shellSurfaceOuter}`}
        >
          {attachment}
          {urlField}
          <div className="w-full relative">
            <textarea
              ref={textareaRef}
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value);
                autoExpandTextarea(event.target.value);
              }}
              onKeyDown={handleKeyDown}
              placeholder={placeholderText}
              className={`${styles.textarea} text-lg md:text-xl`}
              style={{
                minHeight: "10vh",
                maxHeight: "10vh",
                resize: "none",
                overflowY: "auto",
                padding: "0.25rem 0.5rem",
              }}
            />
          </div>
          <div className="flex w-full items-center justify-between mt-1">
            <div className="flex shrink-0 items-center gap-1">
              {actionButtons}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
            <button
              type="button"
              className={`${styles.sendButton} shrink-0 ${isLoading ? styles.sendButtonBusy : ""}`}
              onClick={handleSendAction}
              disabled={!canSend || isLoading}
              aria-label="Send prompt"
            >
              <Send size={17} />
            </button>
          </div>
        </div>
        <div className={styles.chipRow}>
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className={styles.pokerChip}
              onClick={() => handleQuickChip(chip)}
            >
              {chip.label === "Scene Match" && (
                <ImagePlus size={12} className="opacity-60" />
              )}
              {chip.label === "Trending Now" && (
                <Sparkles size={12} className="opacity-60 text-amber-400" />
              )}
              {chip.label === "Make It Hurt" && (
                <Heart size={12} className="opacity-60 text-red-500" />
              )}
              {chip.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.inputDock}>
      <div className={styles.dockBar}>
        <div
          className={`${styles.composer} ${styles.dockComposer} ${styles.shellSurface}`}
        >
          {attachment}
          {urlField}
          <div className={`${styles.composerField} flex-wrap sm:flex-nowrap`}>
            {textarea}
            <div className="flex w-full sm:w-auto items-center justify-between gap-1 mt-1 sm:mt-0">
              <div className="flex items-center gap-0.5 sm:gap-1">
                {actionButtons}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                className={`${styles.sendButton} ${isLoading ? styles.sendButtonBusy : ""}`}
                onClick={handleSendAction}
                disabled={isLoading || !canSend}
                aria-label="Send prompt"
              >
                <Send size={16} className="sm:w-[17px]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
