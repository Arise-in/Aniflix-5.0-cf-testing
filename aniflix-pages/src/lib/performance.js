"use client";

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function detectPerformanceProfile() {
  if (typeof window === "undefined") {
    return {
      tier: "mid",
      prefersReducedMotion: false,
      saveData: false,
      effectiveType: "",
      deviceMemory: null,
      hardwareConcurrency: null,
      motionEnabled: true,
      motionDurationFactor: 1,
      motionIntensity: 1,
      heroProgressMs: 45000,
      allowHeroTrailer: true,
      allowAutoSlide: true,
      allowCarouselMotion: true,
      smoothScroll: true,
    };
  }

  const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const saveData = Boolean(connection?.saveData);
  const effectiveType = connection?.effectiveType || "";
  const deviceMemory = typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : null;
  const hardwareConcurrency = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null;

  let score = 0;
  if (deviceMemory !== null) {
    if (deviceMemory <= 2) score -= 2;
    else if (deviceMemory >= 8) score += 2;
  }
  if (hardwareConcurrency !== null) {
    if (hardwareConcurrency <= 4) score -= 1;
    else if (hardwareConcurrency >= 8) score += 1;
  }
  if (saveData) score -= 2;
  if (effectiveType && /2g|3g/i.test(effectiveType)) score -= 1;
  if (prefersReducedMotion) score -= 3;

  let tier = "mid";
  if (score <= -2) tier = "low";
  if (score >= 2) tier = "high";

  const motionEnabled = tier !== "low" && !prefersReducedMotion;
  const motionDurationFactor = tier === "high" ? 0.85 : tier === "low" ? 0.01 : 1;
  const motionIntensity = tier === "high" ? 1.15 : tier === "low" ? 0 : 1;
  const allowHeroTrailer = tier !== "low" && !saveData && !prefersReducedMotion;
  const allowAutoSlide = tier !== "low" && !prefersReducedMotion;
  const allowCarouselMotion = tier !== "low";
  const heroProgressMs = allowAutoSlide ? (tier === "high" ? 35000 : 45000) : 0;
  const smoothScroll = tier !== "low" && !prefersReducedMotion;

  return {
    tier,
    prefersReducedMotion,
    saveData,
    effectiveType,
    deviceMemory,
    hardwareConcurrency,
    motionEnabled,
    motionDurationFactor: clamp(motionDurationFactor, 0.01, 2),
    motionIntensity: clamp(motionIntensity, 0, 2),
    heroProgressMs,
    allowHeroTrailer,
    allowAutoSlide,
    allowCarouselMotion,
    smoothScroll,
  };
}

export function applyPerformanceProfile(perf) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const scrollBehavior = perf.smoothScroll ? "smooth" : "auto";
  root.dataset.perf = perf.tier;
  root.dataset.motion = perf.motionEnabled ? "on" : "off";
  root.dataset.scrollBehavior = scrollBehavior;
  root.style.scrollBehavior = scrollBehavior;
  if (document.body) {
    document.body.style.scrollBehavior = scrollBehavior;
  }
  root.style.setProperty("--motion-duration-multiplier", String(perf.motionDurationFactor || 1));
  root.style.setProperty("--motion-intensity", String(perf.motionIntensity || 1));
  root.style.setProperty(
    "--hero-progress-duration",
    perf.heroProgressMs && perf.heroProgressMs > 0 ? `${perf.heroProgressMs}ms` : "0ms"
  );
}
