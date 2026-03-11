"use client"
import React, { useEffect, useState } from 'react';

/* Yellow triangle warning icon */
const WarningIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="#facc15">
    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
    <line x1="12" y1="9" x2="12" y2="13" stroke="#1a1a1a" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="17" r="1" fill="#1a1a1a" />
  </svg>
);

/* Clock icon — theme colour */
const ClockIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" fill="none" viewBox="0 0 24 24"
    stroke="rgb(var(--primary-color))" strokeWidth="1.8">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
  </svg>
);

/* Each digit + its label as one column unit */
function TimeUnit({ value, label }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
      <div
        style={{
          minWidth: '40px',
          height: '36px',
          borderRadius: '7px',
          background: 'rgba(255,255,255,0.07)',
          border: '1px solid rgba(255,255,255,0.1)',
          color: 'rgba(242,236,255,0.95)',
          fontSize: '20px',
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          letterSpacing: '0.01em',
        }}
      >
        {String(value).padStart(2, '0')}
      </div>
      <span
        style={{
          fontSize: '9px',
          fontWeight: 600,
          color: 'rgba(255,255,255,0.3)',
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          lineHeight: 1,
        }}
      >
        {label}
      </span>
    </div>
  );
}

/*
  Separator: same height as the digit box (36px) so the colon
  is always vertically centred with the boxes, regardless of label height.
*/
function Separator() {
  return (
    <div
      style={{
        height: '36px',       /* match digit box height exactly */
        display: 'flex',
        alignItems: 'center', /* centres the colon within those 36px */
        flexShrink: 0,
        userSelect: 'none',
      }}
    >
      <span style={{ color: 'rgba(var(--primary-color),0.55)', fontSize: '18px', fontWeight: 700, lineHeight: 1 }}>
        :
      </span>
    </div>
  );
}

function DigitClock({ days, hours, minutes, seconds }) {
  return (
    /* alignItems: flex-start keeps each TimeUnit column top-aligned
       so boxes are on the same baseline and labels sit naturally below */
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '4px' }}>
      <TimeUnit value={days} label="Days" />
      <Separator />
      <TimeUnit value={hours} label="Hrs" />
      <Separator />
      <TimeUnit value={minutes} label="Min" />
      <Separator />
      <TimeUnit value={seconds} label="Sec" />
    </div>
  );
}

/* ──────────────────────────────────────── */

function NextAiringDate({ nextAiringEpisode }) {
  const [timeLeft, setTimeLeft] = useState(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!nextAiringEpisode) return;
    const tick = () => {
      const diff = nextAiringEpisode.airingAt * 1000 - Date.now();
      if (diff <= 0) { setTimeLeft(null); return; }
      setTimeLeft({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextAiringEpisode]);

  if (!mounted) return null;

  const card = {
    width: '98%',
    margin: '10px auto',
    padding: '8px 14px',
    borderRadius: '10px',
    border: '1px solid rgba(var(--primary-color),0.16)',
    background: 'linear-gradient(180deg,rgba(14,14,20,0.93) 0%,rgba(9,9,14,0.9) 100%)',
    boxShadow: '0 6px 20px rgba(0,0,0,0.28),inset 0 1px 0 rgba(255,255,255,0.04)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  };

  const warningPill = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    padding: '3px 8px',
    borderRadius: '999px',
    background: 'rgba(250,204,21,0.09)',
    border: '1px solid rgba(250,204,21,0.25)',
    color: 'rgba(250,204,21,0.8)',
    fontSize: '10.5px',
    fontWeight: 600,
    letterSpacing: '0.01em',
    whiteSpace: 'nowrap',
    alignSelf: 'flex-start',
  };

  /* ── No upcoming / already aired ── */
  if (!nextAiringEpisode || timeLeft === null) {
    return (
      <div style={card}>
        {/* Left */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ClockIcon />
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.52)', fontWeight: 600 }}>
              Next episode airing soon
            </span>
          </div>
          <div style={warningPill}>
            <WarningIcon />
            <span>Sub release scheduled first · Hindi dub may release later</span>
          </div>
        </div>
      </div>
    );
  }

  /* ── Countdown active ── */
  return (
    <div style={card}>

      {/* ── Left column: title + warning pill, both left-aligned ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start', flexShrink: 1, minWidth: 0 }}>

        {/* Title row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ClockIcon />
          <span
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: 'rgba(255,255,255,0.5)',
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
            }}
          >
            Episode{' '}
            <span style={{ color: 'rgb(var(--primary-color))' }}>
              {nextAiringEpisode.episode}
            </span>
            {' '}Releases In
          </span>
        </div>

        {/* Warning pill */}
        <div style={warningPill}>
          <WarningIcon />
          <span>Global sub · Hindi dub may release later</span>
        </div>

      </div>

      {/* ── Right: digit clock (right-aligned) ── */}
      <DigitClock
        days={timeLeft.days}
        hours={timeLeft.hours}
        minutes={timeLeft.minutes}
        seconds={timeLeft.seconds}
      />

    </div>
  );
}

export default NextAiringDate;
