"use client";

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/providers/AuthContext';
import { useEconomyStore } from '@/lib/store';
import {
  ECONOMY_RULES,
  formatWatchCountdown,
  formatWatchMinutes,
  isUnlimitedActive,
} from '@/lib/economyService';

function SparkIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M13 2 4 14h7l-1 8 10-12h-7l0-8z" />
    </svg>
  );
}

function ShieldIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function ClockIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function formatUnlimitedLabel(unlimitedUntil) {
  if (!isUnlimitedActive(unlimitedUntil)) return null;
  return '24h unlimited';
}

function formatUnlimitedTooltip(until) {
  if (!until) return null;
  const candidate =
    typeof until?.toDate === 'function'
      ? until.toDate()
      : typeof until?.seconds === 'number'
        ? new Date(until.seconds * 1000)
        : new Date(until);
  return Number.isNaN(candidate.getTime()) ? null : candidate.toLocaleString();
}

export function EconomyStatusPill({ compact = false, className = '' }) {
  const { user, userProfile } = useAuth();
  const watchSession = useEconomyStore((state) => state.watchSession);

  const display = useMemo(() => {
    const points = Number(userProfile?.points ?? userProfile?.wallet?.points ?? 0);
    const unlimitedUntil = userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
    const unlimitedLabel = formatUnlimitedLabel(unlimitedUntil);
    const remainingLabel =
      unlimitedLabel ||
      (watchSession.active && watchSession.controlled && watchSession.secondsToNextPoint !== null
        ? `${formatWatchCountdown(watchSession.secondsToNextPoint)} to next point`
        : formatWatchMinutes(points));

    return {
      points,
      unlimitedUntil,
      unlimitedLabel,
      remainingLabel,
    };
  }, [userProfile, watchSession.active, watchSession.controlled, watchSession.secondsToNextPoint]);

  if (!user) {
    return (
      <Link
        href="/economy"
        className={`inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10 ${className}`}
      >
        <SparkIcon className="h-3.5 w-3.5 text-[#f4d35e]" />
        <span>{compact ? 'Quests' : 'Quest Gate'}</span>
      </Link>
    );
  }

  return (
    <Link
      href="/economy"
      className={`inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/6 px-3 py-1.5 text-[12px] font-semibold text-white/90 transition-all hover:bg-white/12 hover:border-white/20 ${className}`}
      title={display.unlimitedLabel ? `Unlimited access until ${formatUnlimitedTooltip(display.unlimitedUntil) || 'active'}` : 'Daily economy'}
    >
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#f4d35e]/15 text-[#f4d35e]">
        <SparkIcon className="h-3.5 w-3.5" />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-[10px] uppercase tracking-[0.18em] text-white/35">
          {compact ? 'Pts' : 'Points'}
        </span>
        <span className="text-[12px] font-bold text-white">
          {display.unlimitedLabel || `${display.points} pts`}
        </span>
      </span>
      {!compact && (
        <span className="flex items-center gap-1 rounded-full bg-white/[0.05] px-2 py-1 text-[10px] font-semibold text-white/55">
          <ClockIcon className="h-3 w-3" />
          {display.remainingLabel}
        </span>
      )}
    </Link>
  );
}

export function EconomyWatchBanner({
  className = '',
  sourceLabel = null,
  sourceType = null,
  isControlled = false,
  isGuest = false,
  blocked = false,
  blockReason = null,
}) {
  const { userProfile } = useAuth();
  const watchSession = useEconomyStore((state) => state.watchSession);

  const points = Number(userProfile?.points ?? userProfile?.wallet?.points ?? 0);
  const unlimitedUntil = userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
  const unlimitedLabel = formatUnlimitedLabel(unlimitedUntil);
  const countdownLabel =
    watchSession.active && watchSession.controlled && watchSession.secondsToNextPoint !== null
      ? formatWatchCountdown(watchSession.secondsToNextPoint)
      : null;

  const note = isControlled
    ? 'Controlled servers consume points in real time.'
    : 'External embeds are not affected by watch limits.';

  if (blocked) {
    return (
      <div className={`rounded-[22px] border border-red-500/20 bg-red-500/10 p-4 ${className}`}>
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-full bg-red-500/20 p-2 text-red-200">
            <ShieldIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">Your points are exhausted.</p>
            <p className="mt-1 text-sm text-white/65">
              Complete tasks or use a bypass to continue watching.
            </p>
            <p className="mt-2 text-[11px] uppercase tracking-[0.2em] text-white/35">
              {blockReason || 'Watch block active'}
            </p>
            <Link
              href="/economy"
              className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/15"
            >
              <SparkIcon className="h-3.5 w-3.5 text-[#f4d35e]" />
              Open quests
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (isGuest) {
    return (
      <div className={`rounded-[22px] border border-white/10 bg-white/[0.04] p-4 ${className}`}>
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-full bg-[#f4d35e]/15 p-2 text-[#f4d35e]">
            <SparkIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">Guest shadow balance is active.</p>
            <p className="mt-1 text-sm text-white/65">
              Sign in to see your wallet, keep rewards, and unlock 24h bypasses.
            </p>
            <p className="mt-2 text-[11px] uppercase tracking-[0.2em] text-white/35">
              {note}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`rounded-[22px] border border-white/10 bg-white/[0.04] p-4 ${className}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-full bg-[#f4d35e]/15 p-2 text-[#f4d35e]">
            <SparkIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">
              {isControlled ? 'Controlled stream active' : 'External stream active'}
            </p>
            <p className="mt-1 text-sm text-white/65">
              {note}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-[12px] font-semibold text-white/85">
            <SparkIcon className="h-3.5 w-3.5 text-[#f4d35e]" />
            <span>{unlimitedLabel || `${points} pts`}</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-[12px] font-semibold text-white/85">
            <ClockIcon className="h-3.5 w-3.5 text-cyan-300" />
            <span>{countdownLabel ? `${countdownLabel} to next point` : formatWatchMinutes(points)}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-white/35">
        <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2.5 py-1">
          <ShieldIcon className="h-3 w-3" />
          {sourceLabel || (isControlled ? 'Beru / Bellion' : 'External')}
        </span>
        {sourceType && (
          <span className="rounded-full bg-white/[0.05] px-2.5 py-1">
            {sourceType}
          </span>
        )}
        {!unlimitedLabel && (
          <span className="rounded-full bg-white/[0.05] px-2.5 py-1">
            {ECONOMY_RULES.pointsPerWatchMinute} point per minute
          </span>
        )}
      </div>
    </div>
  );
}
