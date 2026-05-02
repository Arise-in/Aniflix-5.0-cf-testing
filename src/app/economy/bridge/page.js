"use client";

import React, { useEffect, useMemo, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  TimerReset,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthContext";
import { useAuthModal } from "@/components/AuthModal";
import {
  ECONOMY_RULES,
  activateUnlimitedAccess,
  claimDailyTaskReward,
} from "@/lib/economyService";

const HOLD_SECONDS = 3;
const HOLD_MS = 2500;

function normalizeProviderLabel(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return "economy bridge";
  return normalized.replace(/-/g, " ");
}

function safeReturnPath(value) {
  const candidate = String(value || "").trim();
  return candidate.startsWith("/") ? candidate : "/economy";
}

function BridgeContent() {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "points" ? "points" : "unlock";
  const provider = searchParams.get("provider") || "bridge";
  const token = searchParams.get("token") || "";
  const reward =
    Math.max(0, Number(searchParams.get("reward") || ECONOMY_RULES.popunderClickReward) || ECONOMY_RULES.popunderClickReward);
  const returnTo = safeReturnPath(searchParams.get("returnTo"));

  const { user, refreshUserProfile } = useAuth();
  const { openAuthModal } = useAuthModal();
  const [secondsLeft, setSecondsLeft] = useState(HOLD_SECONDS);
  const [status, setStatus] = useState("waiting");
  const [completed, setCompleted] = useState(false);
  const actionStartedRef = useRef(false);

  const title = useMemo(
    () => (mode === "unlock" ? "Unlock bridge" : "Reward bridge"),
    [mode],
  );

  const description = useMemo(() => {
    if (mode === "unlock") {
      return "Hold this page for 2-3 seconds. When the timer finishes, we activate 24h access and return you to Economy in the same tab.";
    }

    return `Hold this page for 2-3 seconds. When the timer finishes, we claim +${reward || 5} points and return you to Economy.`;
  }, [mode, reward]);

  const resultLabel = mode === "unlock" ? "24h" : `+${reward || 5}`;

  useEffect(() => {
    if (!token) {
      setStatus("error");
      return undefined;
    }

    const startedAt = Date.now();
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setSecondsLeft(Math.max(0, HOLD_SECONDS - Math.floor(elapsed / 1000)));
    }, 250);

    const finish = window.setTimeout(async () => {
      setCompleted(true);
      setStatus("done");

      if (actionStartedRef.current) return;
      actionStartedRef.current = true;

      if (!user?.uid) {
        openAuthModal();
        setStatus("error");
        actionStartedRef.current = false;
        return;
      }

      try {
        if (mode === "unlock") {
          await activateUnlimitedAccess({
            uid: user.uid,
            hours: ECONOMY_RULES.unlimitedHours,
            source: `economy:${provider}`,
            guest: false,
          });
          toast.success("24h unlimited access is active.");
        } else {
          await claimDailyTaskReward({
            uid: user.uid,
            taskId: `economy.bridge:${provider}:${token}`,
            rewardPoints: reward || ECONOMY_RULES.popunderClickReward,
            meta: {
              providerKey: provider,
              title: "Economy bridge",
              source: "economy-bridge",
              holdMs: HOLD_MS,
            },
            guest: false,
          });
          toast.success(`Claimed +${reward || ECONOMY_RULES.popunderClickReward} points.`);
        }

        await refreshUserProfile?.();
        setStatus("redirecting");
        window.setTimeout(() => {
          window.location.replace(returnTo);
        }, 900);
      } catch (error) {
        actionStartedRef.current = false;
        setStatus("error");
        toast.error(error instanceof Error ? error.message : "Could not complete the bridge.");
      }
    }, HOLD_MS);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(finish);
    };
  }, [mode, openAuthModal, provider, refreshUserProfile, reward, returnTo, token, user?.uid]);

  return (
    <main className="min-h-screen overflow-hidden bg-[#050507] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl items-center px-4 py-8 sm:px-6">
        <section className="w-full rounded-[32px] bg-[#101114] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.45)] sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/60">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
              {normalizeProviderLabel(provider)}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-300/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-100">
              <Sparkles className="h-3.5 w-3.5" />
              {title}
            </span>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-[11px] uppercase tracking-[0.28em] text-white/35">Stay visible</p>
                <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                  {mode === "unlock"
                    ? "Keep this page open to unlock 24h access."
                    : "Keep this page open to claim your points."}
                </h1>
                <p className="max-w-xl text-sm leading-relaxed text-white/65 sm:text-[15px]">
                  {description}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-[22px] bg-[#0b0b0d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Timer</p>
                  <p className="mt-2 text-3xl font-black text-white">{secondsLeft}s</p>
                  <p className="mt-1 text-[12px] text-white/55">Wait for the hold time to finish.</p>
                </div>
                <div className="rounded-[22px] bg-[#0b0b0d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Requirement</p>
                  <p className="mt-2 text-3xl font-black text-white">2-3s</p>
                  <p className="mt-1 text-[12px] text-white/55">No extra window, no popup handoff.</p>
                </div>
                <div className="rounded-[22px] bg-[#0b0b0d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">
                    {mode === "unlock" ? "Result" : "Reward"}
                  </p>
                  <p className="mt-2 text-3xl font-black text-white">{resultLabel}</p>
                  <p className="mt-1 text-[12px] text-white/55">
                    {mode === "unlock" ? "Unlimited access" : "Anipoints after hold"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[12px] text-white/55">
                <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5">
                  <TimerReset className="h-3.5 w-3.5 text-cyan-300" />
                  Stay on the final page until the timer ends.
                </span>
                <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-amber-200" />
                  We return you to Economy automatically.
                </span>
              </div>
            </div>

            <div className="rounded-[28px] bg-[#0b0b0d] p-5 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
              <div className="flex items-center justify-between gap-4">
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Final step</p>
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                    status === "redirecting" || status === "done"
                      ? "bg-cyan-300/10 text-cyan-100"
                      : status === "error"
                        ? "bg-red-300/10 text-red-100"
                        : "bg-amber-300/10 text-amber-100"
                  }`}
                >
                  {status === "redirecting"
                    ? "Returning"
                    : status === "done"
                      ? "Ready to return"
                      : status === "error"
                        ? "Needs attention"
                        : "Waiting"}
                </span>
              </div>

              <div className="mt-4 rounded-[24px] bg-[#08080a] p-5">
                <p className="text-sm font-bold text-white">
                  {status === "error"
                    ? "The bridge could not finish."
                    : completed
                      ? "Verification complete. Returning to Economy now."
                      : mode === "unlock"
                        ? "Keep this tab open until the timer reaches zero."
                        : "Keep this tab open until your reward is ready."}
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-white/60">
                  {status === "error"
                    ? "You can head back to Economy and try again."
                    : mode === "unlock"
                      ? "When the bridge finishes, your main Economy page will receive the unlock signal automatically."
                      : `When the bridge finishes, your main Economy page will grant +${reward || ECONOMY_RULES.popunderClickReward} points.`}
                </p>

                <div className="mt-5 flex items-center gap-3">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/[0.05] text-xl font-black text-white">
                    {secondsLeft}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">
                      {mode === "unlock" ? "Unlimited access" : "Point reward"}
                    </p>
                    <p className="mt-1 text-sm text-white/65">
                      {status === "redirecting"
                        ? "Signal sent back to the original page."
                        : status === "error"
                          ? "Please return to Economy and try again."
                          : "The timer is still running."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 text-[12px] text-white/50">
                <span>{token ? "Verification token attached." : "No token detected."}</span>
                <Link
                  href={returnTo}
                  className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] px-3 py-1.5 font-semibold text-white/80 transition-colors hover:bg-white/[0.08]"
                >
                  Back to Economy
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function EconomyBridgePage() {
  return (
    <Suspense fallback={null}>
      <BridgeContent />
    </Suspense>
  );
}
