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
        <div className="relative w-full aspect-video bg-[#0b0b10] overflow-hidden flex items-center justify-center">
          {/* Subtle shimmer */}
          <div className="absolute inset-0 skel opacity-12" style={{ borderRadius: 0 }} />

          {/* Play button ring */}
          <div className="relative z-10 flex items-center justify-center w-20 h-20 rounded-full border border-white/10 bg-white/5">
            <svg className="w-9 h-9 text-white/18 fill-current ml-1" viewBox="0 0 24 24">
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
            {[0, 1, 2].map(i => (
              <div key={i} className="w-6 h-6 rounded bg-white/10" />
            ))}
          </div>
        </div>

        {/* Info section */}
        {/* Info section */}
        <div className="px-4 sm:px-5 pt-6 pb-6 lg:pb-12 max-w-[96rem] mx-auto">
          {/* Episode title - multi line bold */}
          <div className="space-y-2.5 mb-6">
            <div className="h-8 w-[95%] skel rounded-lg" />
            <div className="h-8 w-[60%] skel rounded-lg" />
          </div>

          {/* Anime title/Channel row */}
          <div className="flex items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full skel flex-shrink-0" />
              <div className="space-y-1.5">
                <div className="h-4.5 w-44 skel rounded" />
                <div className="h-3.5 w-20 skel rounded" />
              </div>
            </div>
            <div className="h-[42px] w-[110px] skel rounded-full" />
          </div>

          {/* Action pills row - specific widths */}
          <div className="flex items-center gap-2 mb-7 overflow-hidden">
            {/* Like/Dislike grouped */}
            <div className="flex items-center gap-1.5 px-3 py-2.5 rounded-full bg-white/[0.04] border border-white/[0.06]">
                <div className="w-5 h-5 rounded skel" />
                <div className="w-[1px] h-4 bg-white/10 mx-1" />
                <div className="w-5 h-5 rounded skel" />
            </div>
            {/* Playlist, Server, Share */}
            {[42, 100, 84].map((w, i) => (
              <div key={i} className="h-10 skel rounded-full flex-shrink-0" style={{ width: w }} />
            ))}
          </div>

          {/* Info Card - Accordion style */}
          <div className="rounded-[1.4rem] bg-white/[0.04] border border-white/[0.06] p-5 space-y-4 mb-7 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-4.5 w-18 skel rounded" />
                <div className="h-4.5 w-32 skel rounded opacity-40" />
              </div>
              <div className="w-5 h-5 skel rounded-md" /> {/* Arrow */}
            </div>
            <div className="space-y-2.5 pt-1">
              <div className="h-3 w-full skel rounded opacity-70" />
              <div className="h-3 w-[92%] skel rounded opacity-70" />
            </div>
          </div>

          {/* Comments section */}
          <div className="flex items-center justify-between py-1 px-1 border-t border-white/[0.05] pt-5">
            <div className="flex items-center gap-3">
               <div className="h-5 w-28 skel rounded" />
               <div className="w-5 h-5 skel rounded-md opacity-30" /> {/* Icon */}
            </div>
            <div className="w-5 h-5 skel rounded-md opacity-40" /> {/* Arrow */}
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
    </div>
  );
}
