"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { CheckCircle2, ShieldCheck, Sparkles, TimerReset } from "lucide-react";

const HOLD_SECONDS = 3;
const HOLD_MS = 2500;

function normalizeProviderLabel(value) {
  const normalized = String(value || "").trim();
  return normalized ? normalized.replace(/-/g, " ") : "economy bridge";
}

export default function EconomyBridgePage() {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "points" ? "points" : "unlock";
  const provider = searchParams.get("provider") || "bridge";
  const token = searchParams.get("token") || "";
  const reward = Number(searchParams.get("reward") || 0) || 0;
  const [secondsLeft, setSecondsLeft] = useState(HOLD_SECONDS);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!token) return undefined;

    const startedAt = Date.now();
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const next = Math.max(0, HOLD_SECONDS - Math.floor(elapsed / 1000));
      setSecondsLeft(next);
    }, 250);

    const complete = window.setTimeout(() => {
      setCompleted(true);
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(
            {
              type: "economy:bridge-complete",
              mode,
              provider,
              token,
              reward,
              completedAt: Date.now(),
            },
            window.location.origin,
          );
        }
      } catch {
        // Ignore cross-window messaging issues. The opener can still poll state.
      }
    }, HOLD_MS);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(complete);
    };
  }, [mode, provider, token, reward]);

  useEffect(() => {
    if (!completed) return undefined;
    const closeTimer = window.setTimeout(() => {
      try {
        window.close();
      } catch {
        // Ignore close failures; the page still shows a safe fallback.
      }
    }, 900);

    return () => window.clearTimeout(closeTimer);
  }, [completed]);

  const title = useMemo(
    () => (mode === "unlock" ? "Unlock bridge" : "Reward bridge"),
    [mode],
  );

  const description = useMemo(() => {
    if (mode === "unlock") {
      return "Hold this final page for 2-3 seconds. When the timer finishes, we will activate 24h unlimited access.";
    }
    return `Hold this final page for 2-3 seconds. Your ${reward || 5} point reward is ready after the timer finishes.`;
  }, [mode, reward]);

  return (
    <main className="min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top,rgba(244,211,94,0.16),transparent_30%),radial-gradient(circle_at_80%_20%,rgba(34,211,238,0.14),transparent_24%),linear-gradient(180deg,#050507_0%,#09090c_45%,#050507_100%)] text-white">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-[-10rem] top-[-6rem] h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="absolute right-[-8rem] top-[35%] h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen w-full max-w-3xl items-center px-4 py-8 sm:px-6">
        <motion.section
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="w-full overflow-hidden rounded-[34px] border border-white/10 bg-white/[0.05] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.5)] backdrop-blur-2xl sm:p-8"
        >
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.04),transparent_34%,rgba(244,211,94,0.06)_68%,transparent_100%)]" />

          <div className="relative flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/60">
                <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
                {normalizeProviderLabel(provider)}
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-100">
                <Sparkles className="h-3.5 w-3.5" />
                {title}
              </span>
            </div>

            <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.28em] text-white/35">
                    Stay visible
                  </p>
                  <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                    {mode === "unlock" ? "Keep this page open to unlock 24h access." : "Keep this page open to earn your points."}
                  </h1>
                  <p className="max-w-xl text-sm leading-relaxed text-white/65 sm:text-[15px]">
                    {description}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Timer</p>
                    <p className="mt-2 text-3xl font-black text-white">{secondsLeft}s</p>
                    <p className="mt-1 text-[12px] text-white/55">Wait for the hold time to finish.</p>
                  </div>
                  <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Requirement</p>
                    <p className="mt-2 text-3xl font-black text-white">2-3s</p>
                    <p className="mt-1 text-[12px] text-white/55">Do not close the redirected page early.</p>
                  </div>
                  <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">
                      {mode === "unlock" ? "Result" : "Reward"}
                    </p>
                    <p className="mt-2 text-3xl font-black text-white">
                      {mode === "unlock" ? "24h" : `+${reward || 5}`}
                    </p>
                    <p className="mt-1 text-[12px] text-white/55">
                      {mode === "unlock" ? "Unlimited access" : "Anipoints after hold"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[12px] text-white/55">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5">
                    <TimerReset className="h-3.5 w-3.5 text-cyan-300" />
                    Stay on the final page until the timer ends.
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-amber-200" />
                    We post back to your economy tab automatically.
                  </span>
                </div>
              </div>

              <div className="rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-5">
                <div className="flex items-center justify-between gap-4">
                  <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">
                    Final step
                  </p>
                  <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    completed
                      ? "border-cyan-300/20 bg-cyan-300/10 text-cyan-100"
                      : "border-amber-300/20 bg-amber-300/10 text-amber-100"
                  }`}>
                    {completed ? "Ready to return" : "Waiting"}
                  </span>
                </div>

                <div className="mt-4 rounded-[24px] border border-white/10 bg-black/25 p-5">
                  <p className="text-sm font-bold text-white">
                    {completed
                      ? "You can close this tab now."
                      : mode === "unlock"
                        ? "Keep this tab open until the timer reaches zero."
                        : "Keep this tab open until your reward is unlocked."}
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed text-white/60">
                    {mode === "unlock"
                      ? "When the bridge finishes, your main Economy page will receive the unlock signal and activate unlimited access."
                      : `When the bridge finishes, your main Economy page will grant +${reward || 5} points.`}
                  </p>

                  <div className="mt-5 flex items-center gap-3">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-xl font-black text-white shadow-[0_0_30px_rgba(244,211,94,0.15)]">
                      {secondsLeft}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">
                        {mode === "unlock" ? "Unlimited access" : "Point reward"}
                      </p>
                      <p className="mt-1 text-sm text-white/65">
                        {completed
                          ? "Signal sent back to the original tab."
                          : "The timer is still running."}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 text-[12px] text-white/50">
                  <span>{token ? "Verification token attached." : "No token detected."}</span>
                  <Link
                    href="/economy"
                    className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 font-semibold text-white/80 transition-colors hover:bg-white/[0.08]"
                  >
                    Back to Economy
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </motion.section>
      </div>
    </main>
  );
}
