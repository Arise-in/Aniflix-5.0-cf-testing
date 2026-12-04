"use client";
import { useEffect } from "react";
import { useTransition } from "./TransitionContext";

/**
 * Drop this anywhere inside the player page (client or server — just import it).
 * It fires clearTransition() after the component mounts + one rAF, which means
 * the real page has painted and the overlay can dissolve.
 */
export default function TransitionClearSignal() {
  const { clearTransition, isTransitioning } = useTransition();

  useEffect(() => {
    // Ensure watch page always starts from top on entry.
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });

    if (!isTransitioning) return;
    // Wait one animation frame so the page has actually painted before dissolving
    const raf = requestAnimationFrame(() => {
      // Extra 80ms buffer for the player skeleton to fully appear
      const t = setTimeout(() => clearTransition(), 80);
      return () => clearTimeout(t);
    });
    return () => cancelAnimationFrame(raf);
  }, [clearTransition, isTransitioning]); // only on mount

  return null;
}
