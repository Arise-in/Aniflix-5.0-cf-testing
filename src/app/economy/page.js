"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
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
import { EconomyStatusPill } from "@/components/economy/EconomyWidgets";
import { useEconomyStore } from "@/lib/store";
import {
  ECONOMY_RULES,
  activateUnlimitedAccess,
  claimDailyTaskReward,
  formatWatchCountdown,
  formatWatchMinutes,
  isUnlimitedActive,
} from "@/lib/economyService";

const FLOW_HOLD_MS = 2500;
const POPUNDER_URL = process.env.NEXT_PUBLIC_POPUNDER_URL || "https://omg10.com/4/10824330";
const ECONOMY_TASKS_ENABLED = process.env.NEXT_PUBLIC_ECONOMY_TASKS_ENABLED !== "false";

const UNLOCK_PROVIDERS = [
  {
    id: "gplinks",
    label: "GPlinks",
    subtitle: "Primary unlock lane",
    description: "Fastest route to 24h access. Use this first when you want the cleanest flow.",
    note: "Hold the final bridge page for 2-3 seconds.",
    accent: {
      border: "border-amber-300/20",
      panel: "from-amber-400/20 via-orange-400/10 to-transparent",
      chip: "border-amber-300/20 bg-amber-300/10 text-amber-100",
      button: "border-amber-300/25 bg-amber-300/15 text-amber-100 hover:bg-amber-300/25",
      glow: "shadow-[0_0_40px_rgba(245,158,11,0.2)]",
    },
  },
  {
    id: "adrino",
    label: "AdRINo Links",
    subtitle: "Fallback unlock lane",
    description: "Alternate route for regional traffic or when you want a second path available.",
    note: "Stay on the final page for 2-3 seconds before it counts.",
    accent: {
      border: "border-cyan-300/20",
      panel: "from-cyan-400/20 via-sky-400/10 to-transparent",
      chip: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100",
      button: "border-cyan-300/25 bg-cyan-300/15 text-cyan-100 hover:bg-cyan-300/25",
      glow: "shadow-[0_0_40px_rgba(34,211,238,0.2)]",
    },
  },
];

const BALANCE_BANDS = [
  {
    max: 99,
    label: "Low balance",
    caption: "Build your buffer before longer sessions.",
    numberClass: "bg-gradient-to-r from-rose-200 via-orange-100 to-amber-100 bg-clip-text text-transparent",
    chipClass: "border-rose-300/20 bg-rose-300/10 text-rose-100",
    glowClass: "shadow-[0_0_45px_rgba(251,113,133,0.22)]",
    panelClass: "from-rose-400/20 via-orange-400/8 to-transparent",
  },
  {
    max: 499,
    label: "Healthy balance",
    caption: "Enough for casual controlled-stream watching.",
    numberClass: "bg-gradient-to-r from-amber-200 via-yellow-100 to-orange-100 bg-clip-text text-transparent",
    chipClass: "border-amber-300/20 bg-amber-300/10 text-amber-100",
    glowClass: "shadow-[0_0_45px_rgba(244,211,94,0.22)]",
    panelClass: "from-amber-400/20 via-orange-400/8 to-transparent",
  },
  {
    max: 999,
    label: "Strong balance",
    caption: "You have room for long sessions and experiments.",
    numberClass: "bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent",
    chipClass: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100",
    glowClass: "shadow-[0_0_45px_rgba(34,211,238,0.2)]",
    panelClass: "from-cyan-400/18 via-sky-400/8 to-transparent",
  },
  {
    max: Infinity,
    label: "High balance",
    caption: "A comfortable wallet with room to spare.",
    numberClass: "bg-gradient-to-r from-emerald-200 via-cyan-100 to-white bg-clip-text text-transparent",
    chipClass: "border-emerald-300/20 bg-emerald-300/10 text-emerald-100",
    glowClass: "shadow-[0_0_45px_rgba(16,185,129,0.2)]",
    panelClass: "from-emerald-400/18 via-cyan-400/8 to-transparent",
  },
];

function getBalanceBand(points, unlimitedActive) {
  if (unlimitedActive) {
    return {
      label: "Unlimited access",
      caption: "24h access is active right now.",
      numberClass: "bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent",
      chipClass: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100",
      glowClass: "shadow-[0_0_45px_rgba(34,211,238,0.24)]",
      panelClass: "from-cyan-400/20 via-sky-400/8 to-transparent",
    };
  }

  return BALANCE_BANDS.find((band) => points <= band.max) || BALANCE_BANDS[BALANCE_BANDS.length - 1];
}

function makeFlowId(prefix) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getReadableUrl(value) {
  if (!value) return "";
  const origin = typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : "http://localhost:3000";
  try {
    return new URL(value, origin).toString();
  } catch {
    return String(value);
  }
}

function copyShellHtml(label) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${label}</title>
    <style>
      html,body{margin:0;height:100%;background:#050507;color:#fff;font-family:Inter,system-ui,sans-serif}
      body{display:flex;align-items:center;justify-content:center}
      .wrap{padding:24px;text-align:center;max-width:320px}
      .ring{width:58px;height:58px;border-radius:999px;border:2px solid rgba(244,211,94,.18);border-top-color:rgba(244,211,94,.9);margin:0 auto 16px;animation:spin 1s linear infinite}
      h1{font-size:18px;margin:0 0 8px}
      p{margin:0;color:rgba(255,255,255,.7);line-height:1.5;font-size:14px}
      @keyframes spin{to{transform:rotate(360deg)}}
    </style>
  </head>
  <body>
    <div class="wrap">
      <div class="ring"></div>
      <h1>${label}</h1>
      <p>Preparing your flow. Keep this tab open for a moment.</p>
    </div>
  </body>
</html>`;
}

function MetricTile({ label, value, hint, accent = "amber" }) {
  const accentStyles = {
    amber: "from-amber-400/18 to-amber-400/5 text-amber-100",
    cyan: "from-cyan-400/18 to-cyan-400/5 text-cyan-100",
    rose: "from-rose-400/18 to-rose-400/5 text-rose-100",
    emerald: "from-emerald-400/18 to-emerald-400/5 text-emerald-100",
    slate: "from-white/10 to-white/5 text-white",
  };

  return (
    <div className={`rounded-[24px] border border-white/10 bg-gradient-to-br ${accentStyles[accent]} p-4 shadow-[0_18px_50px_rgba(0,0,0,0.3)]`}>
      <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">{label}</p>
      <p className="mt-2 text-2xl font-black tracking-tight sm:text-[2rem]">{value}</p>
      {hint && <p className="mt-2 text-[12px] leading-relaxed text-white/60">{hint}</p>}
    </div>
  );
}

function SectionHeader({ eyebrow, title, description, action = null }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <p className="text-[11px] uppercase tracking-[0.26em] text-white/35">{eyebrow}</p>
        <h2 className="mt-2 text-[1.4rem] font-bold tracking-tight sm:text-[1.65rem]">{title}</h2>
        {description && <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-white/60 sm:text-[15px]">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function UnlockProviderCard({ provider, busy, onUnlock }) {
  return (
    <motion.article
      whileHover={{ y: -2, scale: 1.01 }}
      transition={{ duration: 0.18 }}
      className={`relative overflow-hidden rounded-[28px] border ${provider.accent.border} bg-white/[0.045] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.28)]`}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${provider.accent.panel}`} />
      <div className="absolute inset-0 bg-[#09090c]/88" />

      <div className="relative flex h-full flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] ${provider.accent.chip}`}>
              <ShieldCheck className="h-3.5 w-3.5" />
              {provider.subtitle}
            </span>
            <h3 className="mt-4 text-[1.05rem] font-bold text-white">{provider.label}</h3>
          </div>
          <div className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${provider.accent.chip}`}>
            24h access
          </div>
        </div>

        <p className="mt-4 text-[13px] leading-relaxed text-white/62">{provider.description}</p>

        <div className="mt-5 rounded-[22px] border border-white/10 bg-black/20 p-4">
          <div className="flex items-start gap-3">
            <TimerReset className="mt-0.5 h-4 w-4 text-white/55" />
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Hold rule</p>
              <p className="mt-1 text-[13px] leading-relaxed text-white/68">{provider.note}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onUnlock(provider)}
          disabled={busy}
          className={`mt-5 inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${provider.accent.button}`}
        >
          {busy ? "Busy" : "Start unlock"}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.article>
  );
}

function FlowBadge({ children, tone = "amber" }) {
  const tones = {
    amber: "border-amber-300/20 bg-amber-300/10 text-amber-100",
    cyan: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100",
    slate: "border-white/10 bg-white/5 text-white/80",
    emerald: "border-emerald-300/20 bg-emerald-300/10 text-emerald-100",
  };

  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${tones[tone]}`}>
      <BadgeCheck className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

export default function EconomyPage() {
  const { user, userProfile, loading, refreshUserProfile } = useAuth();
  const { openAuthModal } = useAuthModal();
  const watchSession = useEconomyStore((state) => state.watchSession);
  const [busyFlow, setBusyFlow] = useState(null);
  const [clock, setClock] = useState(Date.now());
  const popupRef = useRef(null);
  const activeFlowRef = useRef(null);

  const currentPoints = Number(userProfile?.points ?? userProfile?.wallet?.points ?? 0);
  const unlimitedUntil = userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
  const unlimitedActive = isUnlimitedActive(unlimitedUntil);
  const balanceBand = useMemo(() => getBalanceBand(currentPoints, unlimitedActive), [currentPoints, unlimitedActive]);
  const watchMinutes = unlimitedActive ? "Unlimited" : formatWatchMinutes(currentPoints);
  const totalWatchMinutes = Math.floor(Number(userProfile?.stats?.totalWatchTimeSeconds || 0) / 60);
  const totalWatchLabel = formatWatchMinutes(totalWatchMinutes);
  const referralCode = userProfile?.referralId || userProfile?.shortId || userProfile?.customId || userProfile?.username || user?.uid || null;
  const referralLink = userProfile?.referralLink || (referralCode ? `/auth/login?ref=${referralCode}` : null);
  const liveCountdown =
    watchSession.active && watchSession.controlled && watchSession.secondsToNextPoint !== null
      ? formatWatchCountdown(watchSession.secondsToNextPoint)
      : null;
  const referralCount = Number(userProfile?.stats?.referralCount || 0);
  const taskState = useMemo(
    () => userProfile?.economy?.dailyTasks?.tasks || userProfile?.wallet?.dailyTasks?.tasks || {},
    [userProfile?.economy?.dailyTasks?.tasks, userProfile?.wallet?.dailyTasks?.tasks],
  );
  const todayKey = new Date().toISOString().slice(0, 10);
  const pointsEarnedToday = useMemo(
    () =>
      Object.values(taskState).reduce((sum, task) => {
        if (task?.dateKey !== todayKey) return sum;
        return sum + Number(task?.rewardPoints || 0);
      }, 0),
    [taskState, todayKey],
  );
  const adClicksToday = useMemo(
    () =>
      Object.values(taskState).filter(
        (task) => task?.dateKey === todayKey && task?.providerKey === "ads.popup_click",
      ).length,
    [taskState, todayKey],
  );
  const adReadyAt = busyFlow?.kind === "ad" ? Number(busyFlow.readyAt || 0) : 0;
  const adSecondsLeft = adReadyAt ? Math.max(0, Math.ceil((adReadyAt - clock) / 1000)) : 0;
  const adClaimReady = Boolean(busyFlow?.kind === "ad" && clock >= adReadyAt);

  const clearCurrentFlow = useCallback(() => {
    try {
      if (popupRef.current && !popupRef.current.closed) {
        popupRef.current.close();
      }
    } catch {
      // Ignore popup-close failures.
    }
    popupRef.current = null;
    activeFlowRef.current = null;
    setBusyFlow(null);
  }, []);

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

  const copyPopunderLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(POPUNDER_URL);
      toast.success("Popunder link copied.");
    } catch {
      toast.error("Could not copy the popunder link.");
    }
  }, []);

  const openPopup = useCallback((title) => {
    const popup = window.open("", "_blank", "popup,width=480,height=720");
    if (!popup) return null;
    try {
      popup.document.open();
      popup.document.write(copyShellHtml(title));
      popup.document.close();
    } catch {
      // The popup can still be navigated even if the shell write fails.
    }
    return popup;
  }, []);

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
      const bridgePath = `/economy/bridge?mode=unlock&provider=${encodeURIComponent(provider.id)}&token=${encodeURIComponent(token)}`;
      const popup = openPopup(`${provider.label} unlock`);
      if (!popup) {
        toast.error("Allow popups so we can open the unlock bridge.");
        return;
      }

      const flow = {
        kind: "unlock",
        providerId: provider.id,
        providerLabel: provider.label,
        token,
        startedAt: Date.now(),
      };

      popupRef.current = popup;
      activeFlowRef.current = flow;
      setBusyFlow(flow);

      try {
        const response = await fetch("/api/economy/shorten", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            provider: provider.id,
            path: bridgePath,
          }),
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data?.shortenedUrl) {
          throw new Error(data?.error || "Could not create unlock link.");
        }

        popup.location.replace(data.shortenedUrl);
        toast.info(`${provider.label} opened. Hold the final page for 2-3 seconds.`);
      } catch (error) {
        clearCurrentFlow();
        toast.error(error instanceof Error ? error.message : "Could not start unlock flow.");
      }
    },
    [busyFlow, clearCurrentFlow, openAuthModal, openPopup, user],
  );

  const startAdFlow = useCallback(() => {
    if (!user) {
      openAuthModal();
      return;
    }

    if (busyFlow) {
      toast.info("Finish the current flow first.");
      return;
    }

    const token = makeFlowId("ad-click");
    const popup = openPopup("Popunder click");
    if (!popup) {
      toast.error("Allow popups so we can open the ad window.");
      return;
    }

    const flow = {
      kind: "ad",
      providerId: "ads.popup_click",
      providerLabel: "Popunder",
      token,
      startedAt: Date.now(),
      readyAt: Date.now() + FLOW_HOLD_MS,
      taskId: `ads.popup_click.${token}`,
    };

    popupRef.current = popup;
    activeFlowRef.current = flow;
    setBusyFlow(flow);

    try {
      popup.location.replace(POPUNDER_URL);
      toast.info("Keep the ad window open for 2-3 seconds before claiming +5 points.");
    } catch {
      clearCurrentFlow();
      toast.error("Could not open the popunder.");
    }
  }, [busyFlow, clearCurrentFlow, openAuthModal, openPopup, user]);

  const claimAdPoints = useCallback(async () => {
    if (!user) {
      openAuthModal();
      return;
    }

    const flow = activeFlowRef.current;
    if (!flow || flow.kind !== "ad") return;
    if (!adClaimReady) {
      toast.error("Hold the popunder for 2-3 seconds before claiming.");
      return;
    }

    if (popupRef.current?.closed) {
      clearCurrentFlow();
      toast.error("Keep the popunder open until the timer finishes.");
      return;
    }

    try {
      const result = await claimDailyTaskReward({
        uid: user.uid,
        taskId: flow.taskId,
        rewardPoints: ECONOMY_RULES.popunderClickReward,
        meta: {
          providerKey: flow.providerId,
          title: "Popunder click",
          source: "economy-page",
          holdMs: FLOW_HOLD_MS,
          targetUrl: POPUNDER_URL,
        },
        guest: false,
      });

      if (result?.claimed) {
        toast.success(`Claimed +${result.rewardPoints} points.`);
        await refreshUserProfile?.();
      } else if (result?.alreadyClaimed) {
        toast.info("That click reward was already claimed.");
      } else {
        toast.info("Reward not available yet.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not claim the popunder reward.");
    } finally {
      clearCurrentFlow();
    }
  }, [adClaimReady, clearCurrentFlow, openAuthModal, refreshUserProfile, user]);

  useEffect(() => {
    if (!busyFlow) return undefined;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [busyFlow]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const onMessage = async (event) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data || {};
      if (payload?.type !== "economy:bridge-complete") return;
      const flow = activeFlowRef.current;
      if (!flow || flow.kind !== "unlock") return;
      if (payload.token !== flow.token) return;
      if (Date.now() - flow.startedAt < FLOW_HOLD_MS - 100) {
        toast.error("Hold the final page a little longer so the unlock counts.");
        return;
      }
      if (!user?.uid) {
        clearCurrentFlow();
        return;
      }

      try {
        await activateUnlimitedAccess({
          uid: user.uid,
          hours: ECONOMY_RULES.unlimitedHours,
          source: `economy:${flow.providerId}`,
          guest: false,
        });
        await refreshUserProfile?.();
        toast.success(`${flow.providerLabel} completed. 24h unlimited access is active.`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not activate unlimited access.");
      } finally {
        clearCurrentFlow();
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [clearCurrentFlow, refreshUserProfile, user]);

  useEffect(
    () => () => {
      clearCurrentFlow();
    },
    [clearCurrentFlow],
  );

  if (loading) {
    return (
      <main className="min-h-screen bg-[#050507] text-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-[420px] rounded-[30px] border border-white/10 bg-white/[0.04] animate-pulse" />
        </div>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(244,211,94,0.16),transparent_28%),radial-gradient(circle_at_80%_0%,rgba(34,211,238,0.12),transparent_24%),linear-gradient(180deg,#050507_0%,#09090c_36%,#050507_100%)] text-white">
      <div className="pointer-events-none absolute inset-0 opacity-90">
        <div className="absolute left-[-8rem] top-[-6rem] h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="absolute right-[-6rem] top-[12rem] h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="absolute inset-x-0 bottom-0 h-72 bg-[linear-gradient(180deg,transparent,rgba(255,255,255,0.03))]" />
      </div>

      <div className="relative mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="relative overflow-hidden rounded-[34px] border border-white/10 bg-white/[0.045] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-8"
        >
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.03),transparent_34%,rgba(244,211,94,0.05)_68%,transparent_100%)]" />
          <div className="relative grid gap-6 lg:grid-cols-[1.18fr_0.82fr] lg:items-start">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/55">
                  <Sparkles className="h-3.5 w-3.5 text-amber-200" />
                  Economy
                </span>
                <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] ${balanceBand.chipClass}`}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {balanceBand.label}
                </span>
                {unlimitedActive && (
                  <span className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-100">
                    <LockKeyhole className="h-3.5 w-3.5" />
                    Unlimited active
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-[11px] uppercase tracking-[0.28em] text-white/35">Start here</p>
                <h1 className="max-w-3xl text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl">
                  Unlock access in one step, then use the extra path to earn more points.
                </h1>
                <p className="max-w-2xl text-[14px] leading-relaxed text-white/65 sm:text-[15px]">
                  Shortener unlocks give you 24h unlimited access. Referrals and popunder clicks feed the points side of the wallet.
                  Controlled streams still consume points. External embeds stay free.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={copyReferralLink}
                  className="inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/15 px-4 py-2 text-[13px] font-semibold text-amber-100 transition-colors hover:bg-amber-300/25"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {user ? "Copy referral link" : "Sign in to unlock referrals"}
                </button>
                <Link
                  href="/anime/catalog"
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-[13px] font-semibold text-white/82 transition-colors hover:bg-white/[0.08]"
                >
                  Browse anime
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="flex flex-wrap gap-2">
                <FlowBadge tone="amber">Controlled streams spend points</FlowBadge>
                <FlowBadge tone="cyan">External embeds are free</FlowBadge>
                <FlowBadge tone="slate">Stay 2-3 seconds on the final page</FlowBadge>
              </div>
            </div>

            <div className="grid gap-3">
              <div className="rounded-[28px] border border-white/10 bg-black/20 p-4">
                <EconomyStatusPill className="w-full justify-between" />
              </div>

              <div className={`rounded-[28px] border border-white/10 bg-gradient-to-br ${balanceBand.panelClass} p-5 shadow-[0_22px_60px_rgba(0,0,0,0.35)] ${balanceBand.glowClass}`}>
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Current balance</p>
                <div className="mt-3">
                  <p className={`text-5xl font-black tracking-tight sm:text-6xl ${balanceBand.numberClass}`}>
                    {unlimitedActive ? "Unlimited" : `${currentPoints} pts`}
                  </p>
                  <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-white/64">
                    {balanceBand.caption}
                  </p>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[22px] border border-white/10 bg-black/22 p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Watch minutes</p>
                    <p className="mt-2 text-2xl font-black text-white">{watchMinutes}</p>
                    <p className="mt-1 text-[12px] text-white/55">
                      {unlimitedActive ? "Unlimited access is live." : "1 point equals 1 minute of controlled watchtime."}
                    </p>
                  </div>
                  <div className="rounded-[22px] border border-white/10 bg-black/22 p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Live timer</p>
                    <p className="mt-2 text-2xl font-black text-white">{liveCountdown || (unlimitedActive ? "Active" : "Idle")}</p>
                    <p className="mt-1 text-[12px] text-white/55">
                      {liveCountdown ? "Updates while a controlled stream is playing." : "Starts only when a controlled player is active."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <MetricTile
                  label="Today earned"
                  value={`+${pointsEarnedToday}`}
                  hint="Sum of tasks claimed today."
                  accent="cyan"
                />
                <MetricTile
                  label="Referrals"
                  value={user ? `${referralCount}` : "Hidden"}
                  hint={user ? "Valid signups only." : "Sign in to monitor referrals."}
                  accent="amber"
                />
                <MetricTile
                  label="Watch used"
                  value={user ? totalWatchLabel : "Hidden"}
                  hint={user ? "Tracked across your viewing history." : "Sign in to see your usage."}
                  accent="slate"
                />
              </div>
            </div>
          </div>
        </motion.section>

        <section className="grid gap-6 lg:grid-cols-[1.02fr_0.98fr]">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="rounded-[30px] border border-white/10 bg-white/[0.04] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)]"
          >
            <SectionHeader
              eyebrow="Unlimited access"
              title="Unlock once, then watch without point deductions for 24 hours."
              description="Choose one shortener provider, keep the final bridge page open for 2-3 seconds, and the wallet flips into unlimited mode."
              action={
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-white/72">
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
                  {ECONOMY_TASKS_ENABLED ? "Live unlocks" : "Unlocks disabled"}
                </span>
              }
            />

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {UNLOCK_PROVIDERS.map((provider) => (
                <UnlockProviderCard
                  key={provider.id}
                  provider={provider}
                  busy={Boolean(busyFlow)}
                  onUnlock={startUnlockFlow}
                />
              ))}
            </div>

            <div className="mt-5 rounded-[24px] border border-white/10 bg-black/20 p-4">
              <p className="text-[12px] font-semibold text-white/82">What happens after the bridge</p>
              <div className="mt-3 grid gap-2 text-[13px] leading-relaxed text-white/60 sm:grid-cols-2">
                <p>- The shortener opens first, then lands on our bridge page.</p>
                <p>- The bridge holds for 2-3 seconds before posting completion.</p>
                <p>- Unlimited access lasts {ECONOMY_RULES.unlimitedHours} hours.</p>
                <p>- Controlled servers stop deducting points during the unlimited window.</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="rounded-[30px] border border-white/10 bg-white/[0.04] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)]"
          >
            <SectionHeader
              eyebrow="Earn Anipoints"
              title="Referrals and popunder clicks keep the wallet moving."
              description="Referrals stay server-validated. Popunder clicks add +5 points each time, but the redirected page must stay open for 2-3 seconds first."
              action={
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-white/72">
                  <Megaphone className="h-3.5 w-3.5 text-amber-200" />
                  {adClicksToday} clicks today
                </div>
              }
            />

            <div className="mt-5 grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
              <div className="rounded-[28px] border border-white/10 bg-black/20 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Referral lane</p>
                    <h3 className="mt-2 text-[1.05rem] font-bold text-white">Share your invite link</h3>
                  </div>
                  <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1 text-[11px] font-semibold text-amber-100">
                    +{ECONOMY_RULES.referrerBonus} / +{ECONOMY_RULES.referralSignupReward}
                  </span>
                </div>

                <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Referral ID</p>
                  <p className="mt-2 break-all text-sm font-bold text-white/92">
                    {referralCode || "Sign in to generate your referral ID"}
                  </p>
                  <p className="mt-2 text-[12px] leading-relaxed text-white/58">
                    One valid signup. One referral bonus. Device and IP signals are checked for abuse.
                  </p>
                </div>

                <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Referral link</p>
                  <p className="mt-2 break-all text-sm font-medium text-white/76">
                    {referralLink || "Sign in to reveal your referral link"}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={copyReferralLink}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[12px] font-semibold text-white/84 transition-colors hover:bg-white/[0.09]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy link
                    </button>
                    <Link
                      href={referralLink || "/auth/login"}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[12px] font-semibold text-white/84 transition-colors hover:bg-white/[0.09]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open link
                    </Link>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Signup reward</p>
                    <p className="mt-2 text-xl font-black text-white">+{ECONOMY_RULES.signupReward}</p>
                  </div>
                  <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Referral signup</p>
                    <p className="mt-2 text-xl font-black text-white">+{ECONOMY_RULES.referralSignupReward}</p>
                  </div>
                  <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Referrer bonus</p>
                    <p className="mt-2 text-xl font-black text-white">+{ECONOMY_RULES.referrerBonus}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-[28px] border border-white/10 bg-black/20 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Popunder lane</p>
                    <h3 className="mt-2 text-[1.05rem] font-bold text-white">Open a popunder, wait 2-3 seconds, then claim +5 points.</h3>
                  </div>
                  <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-[11px] font-semibold text-cyan-100">
                    +{ECONOMY_RULES.popunderClickReward}
                  </span>
                </div>

                <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Direct link</p>
                  <p className="mt-2 break-all text-[13px] leading-relaxed text-white/70">{POPUNDER_URL}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={copyPopunderLink}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[12px] font-semibold text-white/84 transition-colors hover:bg-white/[0.09]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy popunder link
                    </button>
                    <button
                      type="button"
                      onClick={busyFlow?.kind === "ad" && adClaimReady ? claimAdPoints : startAdFlow}
                      disabled={Boolean(busyFlow?.kind === "unlock" || (busyFlow?.kind === "ad" && !adClaimReady))}
                      className="inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/15 px-3 py-1.5 text-[12px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-300/25 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      {busyFlow?.kind === "ad" ? (adClaimReady ? "Claim +5 points" : `Wait ${adSecondsLeft}s`) : "Open popunder"}
                    </button>
                  </div>
                </div>

                <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[12px] font-semibold text-white/82">How the ad reward works</p>
                  <div className="mt-3 space-y-2 text-[13px] leading-relaxed text-white/60">
                    <p>- Click the popunder button to open the direct ad window.</p>
                    <p>- Keep that window open for at least 2-3 seconds.</p>
                    <p>- Return here and claim the reward once the timer finishes.</p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <FlowBadge tone="cyan">+5 points per valid click</FlowBadge>
                    <FlowBadge tone="slate">One click = one reward task</FlowBadge>
                  </div>
                </div>

                {busyFlow?.kind === "ad" && (
                  <div className="mt-4 rounded-[22px] border border-cyan-300/20 bg-cyan-300/10 p-4">
                    <p className="text-[12px] font-semibold text-cyan-100">Active ad session</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-cyan-50/80">
                      {adClaimReady
                        ? "The hold time is done. You can claim the reward now."
                        : `Hold the window open for ${adSecondsLeft}s more before claiming.`}
                    </p>
                    <button
                      type="button"
                      onClick={claimAdPoints}
                      disabled={!adClaimReady}
                      className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-white/[0.09] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Claim +{ECONOMY_RULES.popunderClickReward} points
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="rounded-[28px] border border-white/10 bg-white/[0.04] p-6">
            <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">How it behaves</p>
            <ul className="mt-4 space-y-3 text-[13px] leading-relaxed text-white/60">
              <li>- Controlled servers deduct 1 point per minute while playback is active.</li>
              <li>- Pause, tab hide, or stopping the player pauses deductions.</li>
              <li>- External embeds are not charged and are shown as unrestricted.</li>
              <li>- Unlimited access suspends point deduction for {ECONOMY_RULES.unlimitedHours} hours.</li>
            </ul>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-gradient-to-br from-amber-300/10 to-cyan-400/10 p-6">
            <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Quick note</p>
            <h3 className="mt-2 text-[1.25rem] font-bold text-white">Some servers are externally hosted</h3>
            <p className="mt-3 text-[13px] leading-relaxed text-white/65">
              External servers are not affected by watch limits. Only controlled streams participate in the points economy, which keeps the system predictable and easier to explain to new users.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <FlowBadge tone="amber">Controlled = points</FlowBadge>
              <FlowBadge tone="cyan">External = free</FlowBadge>
              <FlowBadge tone="slate">Popunder = +5 after 2-3 sec</FlowBadge>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
