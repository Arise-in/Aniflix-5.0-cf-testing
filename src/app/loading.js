"use client"
import React from 'react'

export default function Loading() {
  return (
    <div className="w-full flex flex-col" style={{ minHeight: 'calc(100vh - 70px)' }}>
      {/* Top progress bar */}
      <div className="fixed top-0 left-0 w-full h-[3px] z-[9999] pointer-events-none overflow-hidden bg-white/10">
        <div
          className="h-full"
          style={{
            background: 'rgb(var(--primary-color))',
            boxShadow: '0 0 10px rgb(var(--primary-color))',
            animation: 'arise-loading-bar 1.4s ease-in-out infinite',
          }}
        />
      </div>

      <style>{`
        @keyframes arise-loading-bar {
          0%   { width: 0%;   margin-left: 0%; }
          30%  { width: 40%;  margin-left: 10%; }
          60%  { width: 60%;  margin-left: 25%; }
          100% { width: 0%;   margin-left: 100%; }
        }
        @keyframes arise-pulse {
          0%, 100% { opacity: 0.4; }
          50%       { opacity: 0.8; }
        }
        @keyframes arise-shimmer {
          0%   { background-position: -600px 0; }
          100% { background-position: 600px 0; }
        }
        .skel {
          background: linear-gradient(90deg, #18181b 25%, #1e1e24 50%, #18181b 75%);
          background-size: 600px 100%;
          animation: arise-shimmer 1.4s infinite linear;
          border-radius: 0.5rem;
        }
      `}</style>

      {/* Main content skeleton */}
      <div className="flex-1 px-4 md:px-8 lg:px-12 pt-8 pb-12 space-y-10">

        {/* Hero / spotlight skeleton */}
        <div className="skel w-full rounded-xl" style={{ height: 'clamp(180px, 35vw, 420px)' }} />

        {/* Section 1 */}
        <div className="space-y-4">
          <div className="skel h-6 w-40 rounded-md" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="skel flex-shrink-0 rounded-xl" style={{ width: 'clamp(100px, 12vw, 155px)', height: 'clamp(140px, 17vw, 215px)' }} />
            ))}
          </div>
        </div>

        {/* Section 2 */}
        <div className="space-y-4">
          <div className="skel h-6 w-52 rounded-md" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="skel flex-shrink-0 rounded-xl" style={{ width: 'clamp(100px, 12vw, 155px)', height: 'clamp(140px, 17vw, 215px)' }} />
            ))}
          </div>
        </div>

        {/* Section 3 — wider cards (movies/trending) */}
        <div className="space-y-4">
          <div className="skel h-6 w-36 rounded-md" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skel flex-shrink-0 rounded-xl" style={{ width: 'clamp(160px, 18vw, 230px)', height: 'clamp(90px, 10vw, 130px)' }} />
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
