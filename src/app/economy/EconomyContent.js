"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  BadgeCheck,
  Copy,
  ExternalLink,
  LockKeyhole,
  Megaphone,
  ShieldCheck,
  Sparkles,
  TimerReset,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthContext";
import { useAuthModal } from "@/components/AuthModal";
import {
  EconomyStatusPill,
  useUnlimitedCountdown,
} from "@/components/economy/EconomyWidgets";
import { useEconomyStore } from "@/lib/store";
import {
  formatWatchCountdown,
  formatWatchMinutes,
  isUnlimitedActive,
  recordAdClickReward,
} from "@/lib/economyService";

const FLOW_HOLD_MS = 2500;
const FLOW_HOLD_SECONDS = 3;
const UNLOCK_PROVIDERS = [
  {
    id: "gplinks",
    label: "GPlinks",
    subtitle: "Primary bridge",
    description: "Fast path to 24h access.",
  },
  {
    id: "adrino",
    label: "AdRINo Links",
    subtitle: "Backup bridge",
    description: "Use this when the first lane is busy.",
  },
];

function makeFlowId(prefix) {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  } else if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const array = new Uint8Array(8);
    crypto.getRandomValues(array);
    const hex = Array.from(array, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    return `${prefix}-${Date.now()}-${hex}`;
  }
  return `${prefix}-${Date.now()}-${Date.now().toString(36)}`;
}

function getReadableUrl(value) {
  if (!value) return "";
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost:3000";
  try {
    return new URL(value, origin).toString();
  } catch {
    return String(value);
  }
}

function SectionHeader({ eyebrow, title, description, action = null }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <p className="text-[11px] uppercase tracking-[0.28em] text-white/35">
          {eyebrow}
        </p>
        <h2 className="mt-2 text-[1.35rem] font-bold tracking-tight sm:text-[1.65rem]">
          {title}
        </h2>
        {description && (
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-white/60 sm:text-[14px]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function StatCard({ label, value, hint, tone = "neutral" }) {
  const toneClasses = {
    neutral: "bg-[#0b0b0d] text-white",
    amber: "bg-[#0b0b0d] text-[#fde9a6]",
    cyan: "bg-[#0b0b0d] text-cyan-100",
    rose: "bg-[#0b0b0d] text-rose-100",
  };

  return (
    <div
      className={`rounded-[22px] bg-[#0b0b0d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.16)] ${toneClasses[tone]}`}
    >
      <p className="text-[10px] uppercase tracking-[0.22em] text-white/35">
        {label}
      </p>
      <p
        className={`mt-2 font-black tracking-tight ${value === "∞" ? "text-4xl leading-none" : "text-2xl"}`}
      >
        {value}
      </p>
      {hint && (
        <p className="mt-2 text-[12px] leading-relaxed text-white/58">{hint}</p>
      )}
    </div>
  );
}

function FlowPill({ children, tone = "neutral" }) {
  const tones = {
    neutral: "bg-white/[0.06] text-white/78",
    amber: "bg-amber-300/15 text-amber-100",
    cyan: "bg-cyan-300/15 text-cyan-100",
    rose: "bg-rose-300/15 text-rose-100",
  };

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold ${tones[tone]}`}
    >
      <BadgeCheck className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

export default function EconomyContent() {
  const { user, userProfile, loading, refreshUserProfile } = useAuth();
  const { openAuthModal } = useAuthModal();
  const watchSession = useEconomyStore((state) => state.watchSession);
  const [busyFlow, setBusyFlow] = useState(null);

  const currentPoints = Number(
    userProfile?.points ?? userProfile?.wallet?.points ?? 0,
  );
  const unlimitedUntil =
    userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
  const unlimitedActive = isUnlimitedActive(unlimitedUntil);
  const unlimitedCountdown = useUnlimitedCountdown(unlimitedUntil);
  const unlimitedDisplay =
    unlimitedCountdown || (unlimitedActive ? "Active" : null);
  const watchMinutes = unlimitedDisplay || formatWatchMinutes(currentPoints);
  const totalWatchMinutes = Math.floor(
    Number(userProfile?.stats?.totalWatchTimeSeconds || 0) / 60,
  );
  const totalWatchLabel = formatWatchMinutes(totalWatchMinutes);
  const referralCode =
    userProfile?.referralId ||
    userProfile?.shortId ||
    userProfile?.customId ||
    userProfile?.username ||
    user?.uid ||
    null;
  const referralLink =
    userProfile?.referralLink ||
    (referralCode ? `/auth/login?ref=${referralCode}` : null);
  const liveCountdown =
    watchSession.active &&
    watchSession.controlled &&
    watchSession.secondsToNextPoint !== null
      ? formatWatchCountdown(watchSession.secondsToNextPoint)
      : null;
  const liveStatus =
    watchSession.blocked && watchSession.controlled
      ? "Blocked"
      : liveCountdown || unlimitedDisplay || "Idle";

  const [adTimer, setAdTimer] = useState(0);
  const [isAdLoading, setIsAdLoading] = useState(false);

  const startAdClickFlow = useCallback(async () => {
    const adUrl = "https://omg10.com/4/10824330";

    // Open the ad in a new tab
    window.open(adUrl, "_blank");

    // Start the timer
    setIsAdLoading(true);
    setAdTimer(5);

    const interval = setInterval(() => {
      setAdTimer((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Wait 5 seconds before allowing point claim
    setTimeout(async () => {
      try {
        const result = await recordAdClickReward({
          uid: user?.uid,
          guest: !user,
        });

        if (result.success) {
          toast.success(
            `+${result.reward} points added! Stay for 3-5s confirmed.`,
          );
          refreshUserProfile?.();
        }
      } catch (error) {
        toast.error("Failed to credit points.");
      } finally {
        setIsAdLoading(false);
      }
    }, 5000);
  }, [user, refreshUserProfile]);

  const copyReferralLink = useCallback(async () => {
    if (!user) {
      openAuthModal();
      return;
    }

    if (!referralLink) {
      toast.error("Referral link is not ready yet.");
      return;
    }

    try {
      const absoluteReferralLink = getReadableUrl(referralLink);
      await navigator.clipboard.writeText(absoluteReferralLink);
      toast.success("Referral link copied.");
    } catch {
      toast.error("Could not copy the referral link.");
    }
  }, [openAuthModal, referralLink, user]);

  const startUnlockFlow = useCallback(
    async (provider) => {
      if (!user) {
        openAuthModal();
        return;
      }

      if (busyFlow) {
        toast.info("Finish the current flow first.");
        return;
      }

      const token = makeFlowId(`unlock-${provider.id}`);
      const bridgePath = `/economy/bridge?mode=unlock&provider=${encodeURIComponent(provider.id)}&token=${encodeURIComponent(token)}&returnTo=${encodeURIComponent("/economy")}`;
      const alias = `${provider.id}-${token.slice(0, 8)}`;
      setBusyFlow({
        kind: "unlock",
        providerId: provider.id,
        providerLabel: provider.label,
      });

      try {
        const response = await fetch("/api/economy/shorten", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            provider: provider.id,
            path: bridgePath,
            alias,
            uid: user.uid,
          }),
        });

        const data = await response.json().catch(() => ({}));
        const targetUrl =
          response.ok && data?.shortenedUrl ? data.shortenedUrl : bridgePath;

        if (!response.ok || !data?.shortenedUrl) {
          toast.info("Using the direct bridge path.");
        } else {
          toast.info(`${provider.label} bridge opened.`);
        }

        window.location.assign(targetUrl);
      } catch (error) {
        setBusyFlow(null);
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not start unlock flow.",
        );
      }
    },
    [busyFlow, openAuthModal, user],
  );

  const quickRules = useMemo(
    () => [
      "Controlled streams spend points.",
      "External embeds stay free.",
      "Hold the bridge for 2-3 seconds.",
    ],
    [],
  );

  if (loading) {
    return (
      <main className="min-h-screen bg-[#050507] text-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-[420px] skel rounded-[30px] bg-[#101114]" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050507] text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 pb-8 pt-20 sm:px-6 sm:pb-10 sm:pt-24 lg:px-8 lg:pb-10 lg:pt-28">
        <section className="rounded-[32px] bg-[#101114] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.35)] sm:p-7">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <FlowPill tone="amber">
                  <Sparkles className="h-3.5 w-3.5" />
                  Economy
                </FlowPill>
                <FlowPill tone={unlimitedActive ? "cyan" : "rose"}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {unlimitedDisplay || "Low balance"}
                </FlowPill>
                <FlowPill tone="neutral">
                  <TimerReset className="h-3.5 w-3.5" />
                  No popup window
                </FlowPill>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] uppercase tracking-[0.28em] text-white/35">
                  Wallet
                </p>
                <h1 className="text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl">
                  Access and points in one simple place.
                </h1>
                <p className="max-w-2xl text-[14px] leading-relaxed text-white/65 sm:text-[15px]">
                  Use a short bridge for 24h access, then come straight back
                  here in the same tab. Referral and point actions stay
                  button-only, with no raw links on the page.
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                <button
                  type="button"
                  onClick={copyReferralLink}
                  className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-[22px] bg-amber-300/15 px-4 py-3 text-[13px] font-semibold text-amber-100 transition-colors hover:bg-amber-300/25 sm:w-fit"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {user ? "Copy referral link" : "Sign in to unlock referrals"}
                </button>
                <Link
                  href={referralLink || "/auth/login"}
                  className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-[22px] bg-white/[0.08] px-6 py-3 text-[14px] font-bold text-white/95 transition-colors hover:bg-white/[0.12]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open invite page
                </Link>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  label="Points"
                  value={unlimitedDisplay || `${currentPoints} pts`}
                  hint={
                    unlimitedActive
                      ? "Unlimited countdown."
                      : "Your current wallet balance."
                  }
                  tone="amber"
                />
                <StatCard
                  label="Watch minutes"
                  value={watchMinutes}
                  hint="Controlled streams spend from this balance."
                  tone="cyan"
                />
                <StatCard
                  label="Live status"
                  value={liveStatus}
                  hint="Updates with the watch session."
                  tone={
                    watchSession.blocked && watchSession.controlled
                      ? "rose"
                      : "neutral"
                  }
                />
              </div>
            </div>

            <div className="w-full max-w-md space-y-3">
              <div className="rounded-[26px] bg-[#0b0b0d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
                <EconomyStatusPill className="w-full justify-between" />
              </div>

              <div className="rounded-[26px] bg-[#0b0b0d] p-5 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">
                  Balance
                </p>
                <p
                  className={`mt-2 font-black tracking-tight ${unlimitedActive ? "text-7xl leading-tight" : "text-5xl"}`}
                >
                  {unlimitedDisplay || `${currentPoints} pts`}
                </p>
                <p className="mt-3 text-[13px] leading-relaxed text-white/62">
                  {unlimitedActive
                    ? "Your bridge countdown is live."
                    : "Keep the page clean, keep the flow simple, and use the buttons below."}
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <StatCard
                    label="Watch used"
                    value={totalWatchLabel}
                    hint="Total watch time."
                  />
                  <StatCard
                    label="Session"
                    value={liveStatus}
                    hint="Current watch state."
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
          <div className="rounded-[30px] bg-[#101114] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.24)]">
            <SectionHeader
              eyebrow="Unlimited access"
              title="Pick a bridge"
              description="Choose one provider. We shorten the bridge link, hold the final page for 2-3 seconds, and return you here automatically."
              action={
                <FlowPill tone="cyan">
                  <LockKeyhole className="h-3.5 w-3.5" />
                  Same tab
                </FlowPill>
              }
            />

            <div className="mt-4 space-y-3">
              {UNLOCK_PROVIDERS.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => startUnlockFlow(provider)}
                  disabled={Boolean(busyFlow)}
                  className="flex items-center justify-between rounded-[22px] bg-[#0b0b0d] px-4 py-4 text-left transition-colors hover:bg-[#15161b] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">
                      {provider.subtitle}
                    </p>
                    <p className="mt-1 text-[1rem] font-bold text-white">
                      {provider.label}
                    </p>
                    <p className="mt-1 text-[13px] leading-relaxed text-white/58">
                      {provider.description}
                    </p>
                  </div>
                  <span className="ml-4 inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-white/70">
                    {unlimitedDisplay || "24h"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[30px] bg-[#101114] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.24)]">
            <SectionHeader
              eyebrow="Quick Points"
              title="Click Ads"
              description="Click the button below to visit our sponsor link. Stay for 3-5 seconds and return here to receive 10 points instantly."
              action={
                <FlowPill tone="rose">
                  <Megaphone className="h-3.5 w-3.5" />
                  Direct Link
                </FlowPill>
              }
            />

            <div className="mt-4 space-y-3">
              <div className="rounded-[22px] bg-[#0b0b0d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
                <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">
                  Reward
                </p>
                <p className="mt-2 text-sm font-bold text-white">
                  Get 10 points per click
                </p>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={startAdClickFlow}
                    disabled={isAdLoading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white/[0.04] px-4 py-3 text-[14px] font-bold text-white/84 transition-colors hover:bg-white/[0.08] disabled:opacity-50"
                  >
                    {isAdLoading ? (
                      <>
                        <TimerReset className="h-4 w-4 animate-spin" />
                        Wait {adTimer}s...
                      </>
                    ) : (
                      <>
                        <ExternalLink className="h-4 w-4" />
                        Visit and Earn 10pts
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-[24px] bg-[#101114] p-5 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
          <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">
            Quick rules
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {quickRules.map((rule) => (
              <FlowPill key={rule} tone="neutral">
                {rule}
              </FlowPill>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
