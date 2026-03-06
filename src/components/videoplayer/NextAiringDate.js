"use client"
import React, { useEffect, useState } from 'react';

function TimeUnit({ value, label }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        minWidth: '46px',
      }}
    >
      <div
        style={{
          minWidth: '46px',
          height: '36px',
          borderRadius: '8px',
          background: 'rgba(255,255,255,0.06)',
          border: '1px solid rgba(255,255,255,0.1)',
          color: 'rgba(242,236,255,0.95)',
          fontSize: '23px',
          fontWeight: 700,
          lineHeight: 1,
          letterSpacing: '0.01em',
          fontVariantNumeric: 'tabular-nums',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
        }}
      >
        {String(value).padStart(2, '0')}
      </div>
      <span
        style={{
          marginTop: '3px',
          fontSize: '11px',
          color: 'rgba(255,255,255,0.45)',
          fontWeight: 600,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          lineHeight: 1.1,
        }}
      >
        {label}
      </span>
    </div>
  );
}

function Separator() {
  return (
    <span
      style={{
        color: 'rgba(167,139,250,0.6)',
        fontSize: '18px',
        fontWeight: 700,
        marginBottom: '17px',
        lineHeight: 1,
      }}
    >
      :
    </span>
  );
}

function NextAiringDate({ nextAiringEpisode }) {
  const [timeLeft, setTimeLeft] = useState(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!nextAiringEpisode) return;

    const tick = () => {
      const diff = nextAiringEpisode.airingAt * 1000 - Date.now();
      if (diff <= 0) {
        setTimeLeft(null);
        return;
      }
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft({ days, hours, minutes, seconds });
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextAiringEpisode]);

  if (!mounted) return null;

  const cardStyle = {
    width: '98%',
    margin: '12px auto',
    padding: '10px 14px',
    borderRadius: '12px',
    border: '1px solid rgba(167,139,250,0.15)',
    background:
      'linear-gradient(180deg, rgba(15,15,20,0.9) 0%, rgba(10,10,14,0.88) 100%)',
    boxShadow: '0 8px 22px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.04)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '8px',
  };

  const captionPillStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 10px',
    borderRadius: '999px',
    background: 'rgba(124,58,237,0.11)',
    border: '1px solid rgba(124,58,237,0.2)',
    color: 'rgba(185,161,247,0.9)',
    fontSize: '11px',
    fontWeight: 600,
    letterSpacing: '0.01em',
    textAlign: 'center',
  };

  if (!nextAiringEpisode || timeLeft === null) {
    return (
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="15"
            height="15"
            fill="none"
            viewBox="0 0 24 24"
            stroke="rgba(167,139,250,0.85)"
            strokeWidth="1.8"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
          </svg>
          <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.62)', fontWeight: 600 }}>
            Next episode will be airing shortly
          </span>
        </div>

        <div style={captionPillStyle}>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(167,139,250,0.78)" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>Global sub release - Hindi dub may release later</span>
        </div>
      </div>
    );
  }

  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="15"
          height="15"
          fill="none"
          viewBox="0 0 24 24"
          stroke="rgba(167,139,250,0.92)"
          strokeWidth="1.8"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
        </svg>
        <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.52)', fontWeight: 700, letterSpacing: '0.03em' }}>
          NEXT EPISODE AIRS IN
          {nextAiringEpisode.episode ? (
            <span style={{ color: 'rgba(167,139,250,0.92)', marginLeft: '8px' }}>
              EP {nextAiringEpisode.episode}
            </span>
          ) : null}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <TimeUnit value={timeLeft.days} label="Days" />
        <Separator />
        <TimeUnit value={timeLeft.hours} label="Hours" />
        <Separator />
        <TimeUnit value={timeLeft.minutes} label="Min" />
        <Separator />
        <TimeUnit value={timeLeft.seconds} label="Sec" />
      </div>

      <div style={captionPillStyle}>
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(167,139,250,0.78)" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        <span>Global sub release - Hindi dub may release later</span>
      </div>
    </div>
  );
}

export default NextAiringDate;
