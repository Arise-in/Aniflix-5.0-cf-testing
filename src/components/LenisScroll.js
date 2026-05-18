"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { usePerf } from "@/lib/store";

export default function LenisScroll() {
  const pathname = usePathname();
  const { ready, smoothScroll, motionDurationFactor } = usePerf((state) => ({
    ready: state.ready,
    smoothScroll: state.smoothScroll,
    motionDurationFactor: state.motionDurationFactor,
  }));

  useEffect(() => {
    if (!ready || !smoothScroll || pathname?.startsWith("/ai")) {
      return undefined;
    }

    let lenis = null;
    let frameId = 0;
    let cancelled = false;

    const setupLenis = async () => {
      const { default: Lenis } = await import("lenis");
      if (cancelled) return;

      lenis = new Lenis({
        duration: 1.2,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        direction: 'horizontal',
        gestureDirection: 'horizontal',
        smoothWheel: true,
        lerp: 0.1,
        smoothTouch: false,
        syncTouch: false,
      });

      const raf = (time) => {
        if (cancelled || !lenis) return;
        lenis.raf(time);
        frameId = window.requestAnimationFrame(raf);
      };

      frameId = window.requestAnimationFrame(raf);
    };

    setupLenis().catch(() => {
      frameId = 0;
    });

    return () => {
      cancelled = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      lenis?.destroy();
    };
  }, [motionDurationFactor, pathname, ready, smoothScroll]);

  return null;
}
