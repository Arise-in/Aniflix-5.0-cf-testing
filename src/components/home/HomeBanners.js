"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";

const BANNERS = [
  {
    src: "/adds/add 1.png",
    url: "https://flixhub.aniflix.uno",
    alt: "FlixHub - Watch Anime in any language, for free on Aniflix",
  },
  {
    src: "/adds/add 2.png",
    url: "https://anireads.aniflix.uno",
    alt: "AniReads - Read manga and novels at any language for free on Aniflix",
  },
];

export default function HomeBanners() {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef(null);

  // Auto-slide effect (4 seconds)
  useEffect(() => {
    if (hovered) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setIndex((prev) => (prev + 1) % BANNERS.length);
    }, 4000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [hovered]);

  const handleNext = (e) => {
    e.stopPropagation();
    setIndex((prev) => (prev + 1) % BANNERS.length);
  };

  const handlePrev = (e) => {
    e.stopPropagation();
    setIndex((prev) => (prev - 1 + BANNERS.length) % BANNERS.length);
  };

  const activeBanner = BANNERS[index];

  return (
    <div
      className="relative w-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Background Adaptive Glow to match homepage style */}
      <div 
        className="absolute -inset-1 rounded-[22px] sm:rounded-[26px] md:rounded-[30px] bg-gradient-to-r from-red-600/10 to-purple-600/10 blur-xl opacity-40 transition-opacity duration-500 group-hover:opacity-60 pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative overflow-hidden w-full aspect-[6/1] sm:aspect-[7/1] md:aspect-[8/1] lg:aspect-[8.35/1] rounded-[20px] sm:rounded-[24px] md:rounded-[28px] border border-white/5 bg-[#07070a] shadow-[0_12px_40px_rgba(0,0,0,0.5)] transition-all duration-300 hover:border-white/10 hover:shadow-[0_12px_45px_rgba(0,0,0,0.7)] group">
        <AnimatePresence mode="wait">
          <motion.a
            key={index}
            href={activeBanner.url}
            target="_blank"
            rel="noopener noreferrer"
            initial={{ opacity: 0, scale: 1.01 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.4, ease: "easeInOut" }}
            className="relative block w-full h-full cursor-pointer"
          >
            <Image
              src={activeBanner.src}
              alt={activeBanner.alt}
              fill
              unoptimized
              className="object-contain w-full h-full select-none"
              priority={index === 0}
            />

            {/* Subtle overlay to blend into UI and look premium */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-black/10 pointer-events-none" />
          </motion.a>
        </AnimatePresence>

        {/* Left/Right Navigation Arrows (Visible on Hover on desktop) */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-4 top-1/2 -translate-y-1/2 flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/70 opacity-0 transition-all duration-300 hover:bg-black/70 hover:text-white group-hover:opacity-100 backdrop-blur-sm"
          aria-label="Previous banner"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="absolute right-4 top-1/2 -translate-y-1/2 flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/70 opacity-0 transition-all duration-300 hover:bg-black/70 hover:text-white group-hover:opacity-100 backdrop-blur-sm"
          aria-label="Next banner"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {/* Premium Indicator Pills */}
        <div className="absolute bottom-3 right-6 flex gap-1.5 z-10">
          {BANNERS.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === index ? "w-6 bg-red-500" : "w-1.5 bg-white/30 hover:bg-white/50"
              }`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
