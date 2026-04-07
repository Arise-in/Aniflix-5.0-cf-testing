"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthContext";
import { useAuthModal } from "@/components/AuthModal";
import { useEconomyStore } from "@/lib/store";
import { EconomyStatusPill } from "@/components/economy/EconomyWidgets";
import {
  ECONOMY_RULES,
  activateUnlimitedAccess,
  claimDailyTaskReward,
  formatWatchCountdown,
  formatWatchMinutes,
  isUnlimitedActive,
} from "@/lib/economyService";

const ECONOMY_TASKS_ENABLED = process.env.NEXT_PUBLIC_ECONOMY_TASKS_ENABLED === "true";

const QUEST_SLOTS = [
  {
    id: "shortener-slot-1",
    title: "Shortener Slot 1",
    description: "Reserved for a configurable shortener provider. Wire your provider URL and webhook here.",
    rewardPoints: 30,
    accent: "from-amber-400/35 to-orange-500/10",
    border: "border-amber-300/20",
    enabled: ECONOMY_TASKS_ENABLED,
    providerKey: "shortener.slot_1",
    ctaLabel: "Configure provider",
  },
  {
    id: "shortener-slot-2",
    title: "Shortener Slot 2",
    description: "Second shortener lane for alternate offers or regional routing.",
    rewardPoints: 35,
    accent: "from-cyan-400/30 to-sky-500/10",
    border: "border-cyan-300/20",
    enabled: ECONOMY_TASKS_ENABLED,
    providerKey: "shortener.slot_2",
    ctaLabel: "Configure provider",
  },
  {
    id: "popup-ad-task",
    title: "Popup Ad Task",
    description: "One-click ad interaction hook. Keep the provider module empty until integration is ready.",
    rewardPoints: 15,
    accent: "from-violet-400/30 to-fuchsia-500/10",
    border: "border-violet-300/20",
    enabled: ECONOMY_TASKS_ENABLED,
    providerKey: "ads.popup_click",
    ctaLabel: "Configure provider",
  },
];

function MetricCard({ label, value, hint, tone = "amber" }) {
  const toneStyles = {
    amber: "from-amber-400/20 to-amber-400/5 text-amber-100",
    cyan: "from-cyan-400/20 to-cyan-400/5 text-cyan-100",
    slate: "from-white/10 to-white/5 text-white",
  };

  return (
    <div className={`rounded-[22px] border border-white/10 bg-gradient-to-br ${toneStyles[tone]} p-4 shadow-[0_18px_45px_rgba(0,0,0,0.35)]`}>
      <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">{label}</p>
      <p className="mt-2 text-2xl font-black tracking-tight sm:text-[2rem]">{value}</p>
      {hint && <p className="mt-2 text-[12px] leading-relaxed text-white/60">{hint}</p>}
    </div>
  );
}

function QuestCard({ task, claimed, loading, onClaim }) {
  return (
    <div className={`relative overflow-hidden rounded-[26px] border ${task.border} bg-white/[0.045] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.3)]`}>
      <div className={`absolute inset-0 bg-gradient-to-br ${task.accent} opacity-90`} />
      <div className="absolute inset-0 bg-[#08080b]/90" />
      <div className="relative flex h-full flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
              <span>{task.providerKey}</span>
            </div>
            <h3 className="mt-4 text-[1.05rem] font-bold text-white">{task.title}</h3>
          </div>
          <div className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-[11px] font-semibold text-white/70">
            {task.enabled ? `+${task.rewardPoints} pts` : "Placeholder"}
          </div>
        </div>

        <p className="mt-4 text-[13px] leading-relaxed text-white/60">{task.description}</p>

        <div className="mt-5 flex items-center justify-between gap-3">
          <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
            {claimed ? "Claimed today" : task.enabled ? "Ready to claim" : "Provider hook missing"}
          </div>
          <button
            type="button"
            disabled={!task.enabled || claimed || loading}
            onClick={() => onClaim(task)}
            className={`rounded-full px-4 py-2 text-[12px] font-semibold transition-colors ${
              !task.enabled || claimed
                ? "cursor-not-allowed border border-white/10 bg-white/5 text-white/30"
                : "border border-amber-300/25 bg-amber-300/15 text-amber-100 hover:bg-amber-300/25"
            }`}
          >
            {loading ? "Working..." : claimed ? "Completed" : task.ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function NoteChip({ children }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12px] font-semibold text-white/75">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(244,211,94,0.8)]" />
      <span>{children}</span>
    </div>
  );
}

export default function EconomyPage() {
  const { user, userProfile, loading } = useAuth();
  const { openAuthModal } = useAuthModal();
  const watchSession = useEconomyStore((state) => state.watchSession);
  const [loadingTaskId, setLoadingTaskId] = useState(null);

  const currentPoints = Number(userProfile?.points ?? userProfile?.wallet?.points ?? 0);
  const watchMinutes = formatWatchMinutes(currentPoints);
  const totalWatchMinutes = Math.floor(Number(userProfile?.stats?.totalWatchTimeSeconds || 0) / 60);
  const totalWatchLabel = formatWatchMinutes(totalWatchMinutes);
  const referralCode = userProfile?.referralId || userProfile?.shortId || userProfile?.customId || userProfile?.username || user?.uid || null;
  const referralLink = userProfile?.referralLink || (referralCode ? `/auth/login?ref=${referralCode}` : null);
  const unlimitedUntil = userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
  const unlimitedActive = isUnlimitedActive(unlimitedUntil);
  const liveCountdown = watchSession.active && watchSession.controlled && watchSession.secondsToNextPoint !== null
    ? formatWatchCountdown(watchSession.secondsToNextPoint)
    : null;
  const referralCount = Number(userProfile?.stats?.referralCount || 0);
  const taskState = userProfile?.economy?.dailyTasks?.tasks || userProfile?.wallet?.dailyTasks?.tasks || {};
  const todayKey = new Date().toISOString().slice(0, 10);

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
      const absoluteReferralLink = referralLink.startsWith("/")
        ? `${window.location.origin}${referralLink}`
        : referralLink;
      await navigator.clipboard.writeText(absoluteReferralLink);
      toast.success("Referral link copied.");
    } catch {
      toast.error("Could not copy the referral link.");
    }
  }, [openAuthModal, referralLink, user]);

  const handleQuestAction = useCallback(async (task) => {
    if (!user) {
      openAuthModal();
      return;
    }
    if (!task.enabled) {
      toast.info("That quest slot is still a placeholder.");
      return;
    }

    setLoadingTaskId(task.id);
    try {
      const result = await claimDailyTaskReward({
        uid: user.uid,
        taskId: task.id,
        rewardPoints: task.rewardPoints,
        meta: {
          providerKey: task.providerKey,
          title: task.title,
          source: "economy-page",
        },
        guest: false,
      });

      if (result?.claimed) {
        toast.success(`Claimed +${result.rewardPoints} points.`);
      } else if (result?.alreadyClaimed) {
        toast.info("That quest was already claimed today.");
      } else {
        toast.info("Quest not available yet.");
      }
    } catch (error) {
      toast.error(error?.message || "Could not claim the quest.");
    } finally {
      setLoadingTaskId(null);
    }
  }, [openAuthModal, user]);

  const handleUnlimitedAccess = useCallback(async () => {
    if (!user) {
      openAuthModal();
      return;
    }

    setLoadingTaskId("unlimited-access");
    try {
      const result = await activateUnlimitedAccess({
        uid: user.uid,
        hours: ECONOMY_RULES.unlimitedHours,
        source: "economy-page-bypass",
        guest: false,
      });
      toast.success(`Unlimited access activated until ${new Date(result.unlimitedUntil).toLocaleString()}.`);
    } catch (error) {
      toast.error(error?.message || "Could not activate unlimited access.");
    } finally {
      setLoadingTaskId(null);
    }
  }, [openAuthModal, user]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[#050507] text-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-[420px] rounded-[30px] border border-white/10 bg-white/[0.04] animate-pulse" />
        </div>
      </main>
    );
  }

  const activeTasks = QUEST_SLOTS.map((task) => {
    const state = taskState[task.id] || {};
    const claimed = state.dateKey === todayKey && Boolean(state.claimedAt);
    return { ...task, claimed };
  });

  return (
    <main className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(244,211,94,0.14),transparent_28%),radial-gradient(circle_at_80%_0%,rgba(56,189,248,0.12),transparent_24%),linear-gradient(180deg,#050507_0%,#09090c_34%,#050507_100%)] text-white">
      <div className="pointer-events-none absolute inset-0 opacity-80">
        <div className="absolute left-[-8rem] top-[-6rem] h-80 w-80 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="absolute right-[-4rem] top-[12rem] h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="absolute inset-x-0 bottom-0 h-72 bg-[linear-gradient(180deg,transparent,rgba(255,255,255,0.03))]" />
      </div>

      <div className="relative mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="relative overflow-hidden rounded-[32px] border border-white/10 bg-white/[0.045] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-8"
        >
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.03),transparent_35%,rgba(244,211,94,0.05)_68%,transparent_100%)]" />
          <div className="relative grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <NoteChip>1 point = 1 minute of controlled watchtime</NoteChip>
                <NoteChip>External embeds stay unrestricted</NoteChip>
                <NoteChip>24h bypass ready</NoteChip>
              </div>

              <div className="space-y-3">
                <h1 className="text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl">
                  Economy Gate
                </h1>
                <p className="max-w-2xl text-[14px] leading-relaxed text-white/65 sm:text-[15px]">
                  A transparent wallet system for watchtime, referrals, and modular earning tasks.
                  Controlled servers consume points in real time. External embeds are not affected.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={copyReferralLink}
                  className="rounded-full border border-amber-300/25 bg-amber-300/15 px-4 py-2 text-[13px] font-semibold text-amber-100 transition-colors hover:bg-amber-300/25"
                >
                  {user ? "Copy referral link" : "Sign in to unlock referrals"}
                </button>
                <Link
                  href="/anime/catalog"
                  className="rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-[13px] font-semibold text-white/80 transition-colors hover:bg-white/[0.08]"
                >
                  Browse anime
                </Link>
              </div>
            </div>

            <div className="grid gap-3">
              <div className="rounded-[26px] border border-white/10 bg-black/20 p-4">
                <EconomyStatusPill className="w-full justify-between" />
              </div>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
                <MetricCard
                  label="Current points"
                  value={user ? `${currentPoints} pts` : "Locked"}
                  hint={user ? "Spendable on controlled streams only." : "Sign in to reveal your wallet."}
                  tone="amber"
                />
                <MetricCard
                  label="Remaining watchtime"
                  value={user ? watchMinutes : "Hidden"}
                  hint={user ? (unlimitedActive ? "Unlimited access active." : "1 point = 1 minute.") : "Guest balance stays hidden."}
                  tone="cyan"
                />
                <MetricCard
                  label="Live countdown"
                  value={liveCountdown || (unlimitedActive ? "24h unlimited" : "Idle")}
                  hint={liveCountdown ? "Updates while a controlled stream is playing." : "Starts when a controlled player is active."}
                  tone="slate"
                />
              </div>
            </div>
          </div>
        </motion.section>

        <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="rounded-[30px] border border-white/10 bg-white/[0.04] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Referral forge</p>
                <h2 className="mt-2 text-[1.35rem] font-bold sm:text-[1.55rem]">Referrals are server-validated</h2>
              </div>
              <div className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1 text-[12px] font-semibold text-amber-100">
                +{ECONOMY_RULES.referrerBonus} / +{ECONOMY_RULES.signupReward}
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Referral ID</p>
                <p className="mt-2 break-all text-sm font-bold text-white/90">
                  {referralCode || "Sign in to generate your referral ID"}
                </p>
                <p className="mt-2 text-[12px] text-white/55">
                  One new account. One valid referral. Device and IP signals are checked for abuse.
                </p>
              </div>

              <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">Referral link</p>
                <p className="mt-2 break-all text-sm font-medium text-white/75">
                  {referralLink || "Sign in to reveal your referral link"}
                </p>
                <button
                  type="button"
                  onClick={copyReferralLink}
                  className="mt-3 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/[0.09]"
                >
                  Copy link
                </button>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Signup reward</p>
                <p className="mt-2 text-xl font-black text-white">+{ECONOMY_RULES.signupReward}</p>
                <p className="mt-1 text-[12px] text-white/55">Normal signup reward.</p>
              </div>
              <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Referral signup</p>
                <p className="mt-2 text-xl font-black text-white">+{ECONOMY_RULES.referralSignupReward}</p>
                <p className="mt-1 text-[12px] text-white/55">Triggered when signup includes a valid referral.</p>
              </div>
              <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Referrer bonus</p>
                <p className="mt-2 text-xl font-black text-white">+{ECONOMY_RULES.referrerBonus}</p>
                <p className="mt-1 text-[12px] text-white/55">Only after the referred user completes signup.</p>
              </div>
            </div>

            <div className="mt-5 rounded-[22px] border border-white/10 bg-gradient-to-br from-amber-300/10 to-cyan-400/10 p-4">
              <p className="text-[12px] font-semibold text-white/80">Anti-abuse controls</p>
              <div className="mt-3 grid gap-2 text-[13px] text-white/60 sm:grid-cols-2">
                <p>- Fingerprint + session checks on signup</p>
                <p>- Referrals require a real account creation</p>
                <p>- Self-referrals are ignored</p>
                <p>- External embeds never consume points</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="rounded-[30px] border border-white/10 bg-white/[0.04] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Session stats</p>
                <h2 className="mt-2 text-[1.35rem] font-bold sm:text-[1.55rem]">Live wallet overview</h2>
              </div>
              <div className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${unlimitedActive ? "border-cyan-300/20 bg-cyan-300/10 text-cyan-100" : "border-white/10 bg-white/[0.05] text-white/65"}`}>
                {unlimitedActive ? "Unlimited active" : "Point-limited"}
              </div>
            </div>

            <div className="mt-5 grid gap-3">
              <MetricCard
                label="Watchtime used"
                value={user ? totalWatchLabel : "Hidden"}
                hint={user ? "Tracked across your history." : "Sign in to see usage stats."}
                tone="slate"
              />
              <MetricCard
                label="Referrals completed"
                value={user ? `${referralCount}` : "Hidden"}
                hint={user ? "Valid signups only." : "Sign in to monitor referrals."}
                tone="cyan"
              />
              <div className="rounded-[24px] border border-white/10 bg-black/25 p-4">
                <p className="text-[11px] uppercase tracking-[0.2em] text-white/35">Unlimited access</p>
                <p className="mt-2 text-[13px] leading-relaxed text-white/60">
                  Complete the bypass flow to activate 24 hours of unrestricted watchtime. During this period, controlled servers stop deducting points.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleUnlimitedAccess}
                    disabled={loadingTaskId === "unlimited-access"}
                    className="rounded-full border border-cyan-300/25 bg-cyan-300/15 px-4 py-2 text-[13px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-300/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loadingTaskId === "unlimited-access" ? "Activating..." : "Activate 24h bypass"}
                  </button>
                  <span className="text-[12px] text-white/50">
                    {unlimitedUntil && unlimitedActive
                      ? `Expires ${new Date(unlimitedUntil).toLocaleString()}`
                      : "Separate from daily quests"}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Daily quests</p>
              <h2 className="mt-2 text-[1.35rem] font-bold sm:text-[1.55rem]">Three configurable earning slots</h2>
            </div>
            <div className="text-right text-[12px] text-white/45">
              <p>Shortener slots and ad hooks are placeholder modules.</p>
              <p>Flip `NEXT_PUBLIC_ECONOMY_TASKS_ENABLED=true` when ready.</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {activeTasks.map((task) => (
              <motion.div
                key={task.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
              >
                <QuestCard
                  task={task}
                  claimed={task.claimed}
                  loading={loadingTaskId === task.id}
                  onClaim={handleQuestAction}
                />
              </motion.div>
            ))}
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="rounded-[28px] border border-white/10 bg-white/[0.04] p-6">
            <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">How it behaves</p>
            <ul className="mt-4 space-y-3 text-[13px] leading-relaxed text-white/60">
              <li>- Controlled servers deduct 1 point per minute while playback is active.</li>
              <li>- Pause, tab hide, or stopping the player pauses deductions.</li>
              <li>- External embeds are not charged and are shown as unrestricted.</li>
              <li>- Unlimited bypass suspends point deduction for 24 hours.</li>
            </ul>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-gradient-to-br from-amber-300/10 to-cyan-400/10 p-6">
            <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Watch limit note</p>
            <h3 className="mt-2 text-[1.25rem] font-bold text-white">Some servers are externally hosted</h3>
            <p className="mt-3 text-[13px] leading-relaxed text-white/65">
              External servers are not affected by watch limits. Only controlled streams participate in
              the points economy, which keeps the system predictable and reduces false blocks.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <NoteChip>Controlled = points</NoteChip>
              <NoteChip>External = free</NoteChip>
              <NoteChip>Bypass = 24h unlimited</NoteChip>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
