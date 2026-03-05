"use client";
import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTransition } from "@/components/providers/TransitionContext";

/**
 * Safety fallback: if TransitionClearSignal never mounts
 * (e.g. navigation was cancelled or errored), clear the overlay
 * after a generous timeout so it never gets permanently stuck.
 */
export default function RouteSettleListener() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { clearTransition, isTransitioning } = useTransition();
  const prevRef = useRef(`${pathname}?${searchParams}`);
  const safetyRef = useRef(null);

  useEffect(() => {
    const current = `${pathname}?${searchParams}`;
    if (current !== prevRef.current && isTransitioning) {
      // Route changed — give TransitionClearSignal 2.5s to fire first.
      // If it hasn't by then, force-clear as a safety net.
      safetyRef.current = setTimeout(clearTransition, 2500);
      prevRef.current = current;
    }
    prevRef.current = current;
    return () => {
      if (safetyRef.current) clearTimeout(safetyRef.current);
    };
  }, [pathname, searchParams, isTransitioning, clearTransition]);

  return null;
}
