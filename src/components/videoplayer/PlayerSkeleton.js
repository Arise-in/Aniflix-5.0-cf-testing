"use client";
import React from "react";

export default function PlayerSkeleton() {
  return (
    <div className="w-full flex flex-col lg:flex-row lg:max-w-[98%] mx-auto xl:max-w-[94%] lg:gap-[6px] mt-[70px] animate-pulse">
      {/* ── Left: Player + info ── */}
      <div className="flex-1 min-w-0 w-full h-full relative overflow-visible">
        {/* Video Player Skeleton */}
        <div className="relative w-full aspect-video rounded-xl bg-white/5 overflow-hidden flex items-center justify-center">
          {/* Centered Play Button Placeholder */}
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-4 border-red-500/30 flex items-center justify-center relative">
            <div className="absolute inset-0 rounded-full bg-red-500/10 blur-xl"></div>
            <div className="w-0 h-0 border-t-[10px] border-t-transparent border-l-[18px] border-l-red-500/40 border-b-[10px] border-b-transparent ml-1"></div>
          </div>
        </div>

        {/* Info Section Skeleton */}
        <div className="px-4 pt-5 pb-0">
          {/* Episode Title */}
          <div className="h-7 w-2/3 bg-white/10 rounded-md mb-3"></div>

          {/* Action Row */}
          <div className="flex items-center gap-3 mb-6 overflow-hidden">
            <div className="w-10 h-10 rounded-full bg-white/10 flex-shrink-0"></div>
            <div className="flex-1 space-y-2">
              <div className="h-4 w-32 bg-white/10 rounded"></div>
              <div className="h-3 w-20 bg-white/10 rounded"></div>
            </div>
            <div className="h-9 w-24 bg-white/15 rounded-full"></div>
            <div className="hidden sm:flex items-center gap-2">
              {/* Like/Dislike Pill */}
              <div className="h-9 w-24 bg-white/10 rounded-full flex items-center px-3 gap-2">
                <div className="w-4 h-4 rounded-full bg-white/10"></div>
                <div className="w-px h-4 bg-white/10"></div>
                <div className="w-4 h-4 rounded-full bg-white/10"></div>
              </div>
              {/* Playlist icon */}
              <div className="w-9 h-9 bg-white/10 rounded-full"></div>
              {/* Server Button */}
              <div className="h-9 w-24 bg-white/10 rounded-full"></div>
              {/* Share button */}
              <div className="h-9 w-20 bg-white/10 rounded-full"></div>
              {/* Flag button */}
              <div className="w-9 h-9 bg-white/10 rounded-full"></div>
            </div>
          </div>

          {/* Description Box */}
          <div className="mx-0 sm:mx-0 rounded-xl bg-white/5 p-4 space-y-3">
            <div className="flex gap-2">
              <div className="h-4 w-16 bg-white/10 rounded"></div>
              <div className="h-4 w-24 bg-white/10 rounded"></div>
            </div>
            <div className="space-y-2">
              <div className="h-3 w-full bg-white/10 rounded"></div>
              <div className="h-3 w-5/6 bg-white/10 rounded"></div>
            </div>
          </div>

          {/* Comments Header */}
          <div className="mt-6 flex items-center gap-2 px-1">
             <div className="h-5 w-24 bg-white/10 rounded"></div>
             <div className="w-4 h-4 bg-white/10 rounded"></div>
          </div>
        </div>
      </div>

      {/* ── Right: Sidebar Skeleton ── */}
      <div className="hidden lg:flex lg:flex-col lg:w-[320px] xl:w-[420px] gap-6 px-2">
        <div className="space-y-4">
          <div className="h-6 w-32 bg-white/10 rounded"></div>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex gap-3 items-center">
                <div className="w-24 h-14 bg-white/10 rounded-lg flex-shrink-0"></div>
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-full bg-white/10 rounded"></div>
                  <div className="h-3 w-2/3 bg-white/10 rounded"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
