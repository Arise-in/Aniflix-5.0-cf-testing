"use client";
import React from "react";

export default function PlayerSkeleton() {
  return (
    <div
      className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px]"
        style={{ minHeight: "calc(100vh - 70px)", paddingBottom: "2rem" }}
    >
      {/* ── Left column ── */}
      <div className="flex-1 min-w-0 w-full">

        {/* Video player area */}
        <div className="relative w-full aspect-video bg-[#0d0d0d] overflow-hidden flex items-center justify-center">
          {/* Subtle shimmer */}
          <div className="absolute inset-0" style={{
            background: "linear-gradient(90deg, #0d0d0d 25%, #141414 50%, #0d0d0d 75%)",
            backgroundSize: "600px 100%",
            animation: "shimmer 1.6s infinite linear",
          }} />

          {/* Play button ring — matches the actual player's red ring */}
          <div className="relative z-10 flex items-center justify-center w-20 h-20 rounded-full border-[3px] border-red-500/25">
            <div className="absolute inset-0 rounded-full bg-red-500/5 blur-2xl" />
            <svg className="w-9 h-9 text-white/20 fill-current ml-1" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>

          {/* Bottom control bar skeleton */}
          <div className="absolute bottom-0 left-0 right-0 px-4 pb-3 space-y-2">
            {/* Time bar */}
            <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
              <div className="h-full w-[30%] bg-white/20 rounded-full" />
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Play + skip buttons */}
                {[20, 20, 20].map((w, i) => (
                  <div key={i} className="w-5 h-5 rounded-full bg-white/15" />
                ))}
                {/* Time text */}
                <div className="h-3 w-20 bg-white/10 rounded" />
              </div>
              <div className="flex items-center gap-3">
                {/* Settings, volume, CC, fullscreen */}
                {[20, 20, 20, 20].map((w, i) => (
                  <div key={i} className="w-5 h-5 rounded bg-white/15" />
                ))}
              </div>
            </div>
          </div>

          {/* Top right icons */}
          <div className="absolute top-3 right-4 flex gap-3">
            {[0,1,2].map(i => (
              <div key={i} className="w-6 h-6 rounded bg-white/10" />
            ))}
          </div>
        </div>

        {/* Info section */}
        <div className="px-3 sm:px-4 pt-5 pb-2">
          {/* Episode title */}
          <div className="h-7 w-2/3 skel rounded-md mb-4" />

          {/* Anime title row */}
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-full skel flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-40 skel rounded" />
              <div className="h-3 w-24 skel rounded" />
            </div>
            <div className="h-9 w-28 skel rounded-full" />
          </div>

          {/* Action pills */}
          <div className="flex items-center gap-2 flex-wrap mb-5">
            {[56, 28, 80, 90, 72, 28].map((w, i) => (
              <div key={i} className="h-9 skel rounded-full" style={{ width: w }} />
            ))}
          </div>

          {/* Description card */}
          <div className="rounded-xl bg-white/5 p-4 space-y-3 mb-6">
            <div className="flex gap-3">
              <div className="h-4 w-16 skel rounded" />
              <div className="h-4 w-28 skel rounded" />
            </div>
            <div className="space-y-2">
              <div className="h-3 w-full skel rounded" />
              <div className="h-3 w-5/6 skel rounded" />
              <div className="h-3 w-3/4 skel rounded" />
            </div>
            <div className="flex justify-end">
              <div className="h-4 w-20 skel rounded" />
            </div>
          </div>

          {/* Comments header */}
          <div className="flex items-center gap-2 mb-4">
            <div className="h-5 w-24 skel rounded" />
            <div className="w-4 h-4 skel rounded" />
          </div>
        </div>
      </div>

      {/* ── Right sidebar (desktop only) ── */}
      <div className="hidden lg:flex lg:flex-col lg:w-[320px] xl:w-[420px] gap-3 pt-2 pr-1">
        {/* Search / filter bar */}
        <div className="h-10 skel rounded-lg mx-1" />

        {/* Episode list items */}
        <div className="space-y-2 mx-1">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex gap-3 items-center p-2 rounded-lg bg-white/[0.03]" style={{ animationDelay: `${i * 0.05}s` }}>
              <div className="w-[96px] h-14 skel rounded-lg flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-full skel rounded" />
                <div className="h-3 w-2/3 skel rounded" />
                <div className="h-2.5 w-1/3 skel rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <style>{`
        .skel {
          background: linear-gradient(90deg, #18181b 25%, #222228 50%, #18181b 75%);
          background-size: 600px 100%;
          animation: shimmer 1.5s infinite linear;
        }
        @keyframes shimmer {
          0%   { background-position: -600px 0; }
          100% { background-position:  600px 0; }
        }
      `}</style>
    </div>
  );
}
