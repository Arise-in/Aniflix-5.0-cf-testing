"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { usePerf } from "@/lib/store";

export default function LenisScroll() {
  const { smoothScroll, motionDurationFactor, motionIntensity } = usePerf((state) => state);

  useEffect(() => {
    // If smoothScroll is disabled (low-end device), we don't need lenis at all.
    // We'll still run the raf loop to avoid errors, but we can skip initializing lenis.
    // However, we need to return a cleanup function. We'll conditionally create lenis.
    let lenis = null;
    if (smoothScroll) {
      lenis = new Lenis({
        // Base duration 0.4s for very snappier horizontal scroll, scaled by motionDurationFactor
        duration: 0.4 * motionDurationFactor,
        // Easing that feels more responsive: slight ease-out
        easing: (t) => t * (2 - t), // ease-out quadratic
        direction: "horizontal", // only handle horizontal scrolling; vertical remains native for instant response
        gestureDirection: "horizontal",
        smooth: true,
        mouseMultiplier: 1.5,
        smoothTouch: true, // let browser handle touch scrolling, lenis for wheel
        touchMultiplier: 2.5, // increase touch responsiveness
        infinite: false,
      });
    }

    function raf(time) {
      if (lenis) {
        lenis.raf(time);
      }
      requestAnimationFrame(raf);
    }

    requestAnimationFrame(raf);

    // cleanup
    return () => {
      if (lenis) {
        lenis.destroy();
      }
    };
  }, [smoothScroll, motionDurationFactor, motionIntensity]);

  return null;
}