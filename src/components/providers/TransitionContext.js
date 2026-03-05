"use client";
import React, { createContext, useContext, useRef, useState, useCallback } from "react";

/**
 * TransitionContext
 * 
 * Provides a shared store for the "hero tile → player" transition.
 * Components can register the source rect + image and the player
 * page uses it to animate the reveal.
 */
const TransitionContext = createContext(null);

export function TransitionProvider({ children }) {
  // { rect: DOMRect, image: string, title: string, url: string } | null
  const [pendingTransition, setPendingTransition] = useState(null);
  // true while the full-screen overlay is visible
  const [isTransitioning, setIsTransitioning] = useState(false);

  const triggerTransition = useCallback(({ rect, image, title, url }) => {
    setPendingTransition({ rect, image, title, url });
    setIsTransitioning(true);
  }, []);

  const clearTransition = useCallback(() => {
    setPendingTransition(null);
    setIsTransitioning(false);
  }, []);

  return (
    <TransitionContext.Provider value={{ pendingTransition, isTransitioning, triggerTransition, clearTransition }}>
      {children}
    </TransitionContext.Provider>
  );
}

export function useTransition() {
  const ctx = useContext(TransitionContext);
  if (!ctx) throw new Error("useTransition must be used inside <TransitionProvider>");
  return ctx;
}
