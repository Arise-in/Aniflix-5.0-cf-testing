"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/components/providers/AuthContext';
import { useEconomyStore } from '@/lib/store';
import {
  ECONOMY_RULES,
  formatUnlimitedCountdown,
  formatWatchCountdown,
  formatWatchMinutes,
  isUnlimitedActive,
} from '@/lib/economyService';



function PointsIcon(props) {
  return (
    <Image src="/points.svg" alt="points" width={300} height={300} {...props} />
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

export function useUnlimitedCountdown(unlimitedUntil) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    if (!isUnlimitedActive(unlimitedUntil)) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [unlimitedUntil]);

  return formatUnlimitedCountdown(unlimitedUntil, now);
}

function formatUnlimitedLabel(unlimitedUntil, countdownLabel = null) {
  if (!isUnlimitedActive(unlimitedUntil)) return null;
  return countdownLabel || formatUnlimitedCountdown(unlimitedUntil) || null;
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

function formatNumberWithSuffix(num) {
  if (num === null || num === undefined) return '0';
  const n = Number(num);
  if (Number.isNaN(n)) return '0';
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B+';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return n.toString();
}

export function EconomyStatusPill({ compact = false, className = '' }) {
  const { user, userProfile } = useAuth();
  const watchSession = useEconomyStore((state) => state.watchSession);
  const unlimitedUntil = userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
  const unlimitedCountdown = useUnlimitedCountdown(unlimitedUntil);

  const display = useMemo(() => {
    const points = Number(userProfile?.points ?? userProfile?.wallet?.points ?? 0);
    const unlimitedLabel = formatUnlimitedLabel(unlimitedUntil, unlimitedCountdown);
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
  }, [userProfile, unlimitedUntil, unlimitedCountdown, watchSession.active, watchSession.controlled, watchSession.secondsToNextPoint]);

  const shellClass = compact
    ? 'inline-flex items-center gap-1.5 md:gap-2 rounded-full bg-white/[0.06] px-2 md:px-2.5 py-1 md:py-1.5 font-semibold text-white/88 shadow-[0_10px_24px_rgba(0,0,0,0.12)] backdrop-blur-lg transition-all hover:bg-white/[0.09] whitespace-nowrap'
    : 'inline-flex items-center gap-2 rounded-full bg-[#101114] px-3 py-1.5 text-[12px] font-semibold text-white/90 transition-all hover:bg-[#15161b]';

  if (!user) {
    return (
      <Link
        href="/economy"
        className={`${shellClass} ${className}`}
      >
        <PointsIcon className={compact ? "h-4 w-4 md:h-5 md:w-5 text-[#f4d35e]" : "h-3.5 w-3.5 text-[#f4d35e]"} />
        <span className={compact ? "text-[11px] md:text-[12px]" : ""}>{compact ? 'Quests' : 'Quest Gate'}</span>
      </Link>
    );
  }

  return (
    <Link
      href="/economy"
      className={`${shellClass} ${className}`}
      title={display.unlimitedLabel ? `Unlimited access until ${formatUnlimitedTooltip(display.unlimitedUntil) || 'active'}` : 'Daily economy'}
    >
      <span className={`inline-flex items-center justify-center rounded-full bg-white/[0.08] text-[#f4d35e]`}>
        <PointsIcon className={compact ? 'h-[22px] w-[22px] md:h-6 md:w-6' : 'h-6 w-6'} />
      </span>
      <span className={`flex ${compact ? 'flex-col items-center justify-center md:flex-row md:items-center md:gap-1.5 gap-0 leading-tight md:leading-none' : 'flex-col leading-none'}`}>
        <span className={`font-bold text-white whitespace-nowrap ${compact ? 'text-[11px] md:text-[12px] leading-none' : 'text-[12px]'}`}>
          {display.unlimitedLabel || `${formatNumberWithSuffix(display.points)}`}
        </span>
        <span className={`uppercase tracking-[0.18em] ${compact ? 'text-white/45 text-[7px] md:text-[10px] mt-0.5 md:mt-0 leading-none' : 'text-white/35 text-[10px]'}`}>
          {compact ? 'PTS' : 'Points'}
        </span>
      </span>
      {!compact && (
        <span className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-white/60 backdrop-blur-xl">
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
  compact = false,
}) {
  const { userProfile } = useAuth();
  const watchSession = useEconomyStore((state) => state.watchSession);

  const points = Number(userProfile?.points ?? userProfile?.wallet?.points ?? 0);
  const unlimitedUntil = userProfile?.unlimitedUntil || userProfile?.wallet?.unlimitedUntil || null;
  const unlimitedCountdown = useUnlimitedCountdown(unlimitedUntil);
  const unlimitedLabel = formatUnlimitedLabel(unlimitedUntil, unlimitedCountdown);
  const countdownLabel =
    watchSession.active && watchSession.controlled && watchSession.secondsToNextPoint !== null
      ? formatWatchCountdown(watchSession.secondsToNextPoint)
      : null;

  const note = isControlled
    ? 'Controlled servers consume points in real time.'
    : 'External embeds are not affected by watch limits.';
  const shellClass = compact
    ? 'rounded-[18px] bg-[#101114] px-3 py-2.5 shadow-[0_16px_45px_rgba(0,0,0,0.18)]'
    : 'rounded-[22px] bg-[#101114] p-4 shadow-[0_16px_45px_rgba(0,0,0,0.18)]';

  if (blocked) {
    return (
      <div className={`${shellClass} bg-[#120d0d] ${className}`}>
        <div className={`flex ${compact ? 'items-center gap-3' : 'items-start gap-3'}`}>
          <div className={`rounded-full bg-red-500/15 p-2 text-red-200 ${compact ? 'mt-0' : 'mt-0.5'}`}>
            <ShieldIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className={`${compact ? 'text-[15px]' : 'text-lg'} font-black text-white uppercase tracking-tight`}>Please top up credits</h3>
            <p className={`mt-1 ${compact ? 'text-[12px]' : 'text-sm'} font-medium text-white/70`}>
              Your current balance is exhausted. Complete tasks or buy a bypass to keep watching.
            </p>
            <div className="mt-4 flex items-center gap-3">
              <Link
                href="/economy"
                className="inline-flex items-center gap-2 rounded-xl bg-[#f4d35e] px-5 py-2.5 text-[13px] font-bold text-black transition-all hover:scale-105 active:scale-95 shadow-[0_10px_25px_rgba(244,211,94,0.3)]"
              >
                <PointsIcon className="h-5 w-5" />
                Go to shop
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isGuest) {
    return (
      <div className={`${shellClass} ${className}`}>
        <div className={`flex ${compact ? 'items-center gap-3' : 'items-start gap-3'}`}>
          <div className={`rounded-full bg-[#f4d35e]/20 p-2.5 text-[#f4d35e] ${compact ? 'mt-0' : 'mt-0.5 shadow-[0_0_20px_rgba(244,211,94,0.2)]'}`}>
            <PointsIcon className={compact ? 'h-6 w-6' : 'h-8 w-8'} />
          </div>
          <div className="min-w-0 flex-1">
            <p className={`${compact ? 'text-[13px]' : 'text-sm'} font-bold text-white leading-tight`}>
              Guest shadow balance: <span className="text-[#f4d35e]">{ECONOMY_RULES.guestHiddenBalance} credits</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
               <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-white/80">
                <ClockIcon className="h-3 w-3 text-cyan-400" />
                <span>{countdownLabel ? `${countdownLabel} to next point` : '0 credits'}</span>
              </div>
            </div>
            <p className={`mt-2 ${compact ? 'text-[11px]' : 'text-[12px]'} text-white/45 leading-tight`}>
              Sign in to keep rewards, unlock 24h bypasses, and access your full wallet.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`${shellClass} ${className}`}>
        <div className={`flex ${compact ? 'flex-col gap-2 sm:flex-row sm:items-center sm:justify-between' : 'flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'}`}>
        <div className="flex items-center gap-3">
          <div className="rounded-full bg-[#f4d35e]/15 p-2 text-[#f4d35e]">
            <PointsIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </div>
          <div className="min-w-0">
            <p className={`${compact ? 'text-[13px]' : 'text-sm'} font-bold text-white`}>
              {isControlled ? 'Controlled stream active' : 'External stream active'}
            </p>
            {!compact && <p className="mt-1 text-sm text-white/65">{note}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-black/25 px-3 py-2 text-[12px] font-semibold text-white/85">
            <PointsIcon className="h-3.5 w-3.5 text-[#f4d35e]" />
            <span>{unlimitedLabel || `${formatNumberWithSuffix(points)} pts`}</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-black/25 px-3 py-2 text-[12px] font-semibold text-white/85">
            <ClockIcon className="h-3.5 w-3.5 text-cyan-300" />
            <span>{countdownLabel ? `${countdownLabel} to next point` : formatWatchMinutes(points)}</span>
          </div>
        </div>
      </div>

      {!compact && (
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
      )}
    </div>
  );
}
