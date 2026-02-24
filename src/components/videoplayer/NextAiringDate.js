"use client"
import React, { useEffect, useState } from 'react';

function TimeUnit({ value, label }) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      minWidth: '52px',
    }}>
      <div style={{
        background: 'rgba(255,255,255,0.07)',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: '8px',
        padding: '6px 10px',
        fontVariantNumeric: 'tabular-nums',
        fontSize: '18px',
        fontWeight: '700',
        color: '#e2d9f3',
        letterSpacing: '0.04em',
        minWidth: '44px',
        textAlign: 'center',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        lineHeight: 1.2,
      }}>
        {String(value).padStart(2, '0')}
      </div>
      <span style={{
        fontSize: '10px',
        color: 'rgba(255,255,255,0.4)',
        marginTop: '4px',
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        fontWeight: 500,
      }}>{label}</span>
    </div>
  );
}

function Separator() {
  return (
    <span style={{
      fontSize: '20px',
      fontWeight: '700',
      color: 'rgba(167,139,250,0.6)',
      marginBottom: '18px',
      lineHeight: 1,
    }}>:</span>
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
      const days    = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours   = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft({ days, hours, minutes, seconds });
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextAiringEpisode]);

  if (!mounted) return null;

  const containerStyle = {
    width: '98%',
    margin: '16px auto',
    borderRadius: '14px',
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(167,139,250,0.18)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    boxShadow: '0 4px 32px rgba(124,58,237,0.08), inset 0 1px 0 rgba(255,255,255,0.06)',
    padding: '14px 20px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '12px',
  };

  if (!nextAiringEpisode || timeLeft === null) {
    return (
      <div style={containerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(167,139,250,0.8)" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
          </svg>
          <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.55)', fontWeight: 500 }}>
            The next episode will be airing shortly...
          </span>
        </div>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          background: 'rgba(124,58,237,0.1)',
          border: '1px solid rgba(124,58,237,0.2)',
          borderRadius: '6px',
          padding: '5px 12px',
        }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(167,139,250,0.7)" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <span style={{ fontSize: '11px', color: 'rgba(167,139,250,0.8)', fontWeight: 500 }}>
            Global sub release · Hindi dub may release later
          </span>
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      {/* Top row — label */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="rgba(167,139,250,0.9)" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
        </svg>
        <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.45)', fontWeight: 500, letterSpacing: '0.03em' }}>
          NEXT EPISODE AIRS IN
          {nextAiringEpisode.episode ? (
            <span style={{ color: 'rgba(167,139,250,0.9)', marginLeft: '6px' }}>
              EP {nextAiringEpisode.episode}
            </span>
          ) : null}
        </span>
      </div>

      {/* Countdown */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
        <TimeUnit value={timeLeft.days}    label="Days"    />
        <Separator />
        <TimeUnit value={timeLeft.hours}   label="Hours"   />
        <Separator />
        <TimeUnit value={timeLeft.minutes} label="Min"     />
        <Separator />
        <TimeUnit value={timeLeft.seconds} label="Sec"     />
      </div>

      {/* Disclaimer */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        background: 'rgba(124,58,237,0.1)',
        border: '1px solid rgba(124,58,237,0.2)',
        borderRadius: '6px',
        padding: '5px 12px',
      }}>
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(167,139,250,0.7)" strokeWidth="2">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <span style={{ fontSize: '11px', color: 'rgba(167,139,250,0.8)', fontWeight: 500 }}>
          This countdown is for the global sub release · Hindi dub may release later
        </span>
      </div>
    </div>
  );
}

export default NextAiringDate;
