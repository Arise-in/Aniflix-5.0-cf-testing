"use client";
import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useTransition } from "./TransitionContext";

/**
 * HeroPlayerTransitionOverlay
 *
 * Stays visible until explicitly cleared by TransitionClearSignal
 * (mounted inside the player page after first paint).
 *
 * PC:  Card → player column area only (not full screen)
 * Mobile: Card → full-width 16:9 area below navbar
 */

function getPlayerTargetRect() {
  if (typeof window === "undefined") return null;

  const NAV_H = 70;
  const vw = window.innerWidth;

  if (vw < 1024) {
    const playerH = Math.round(vw * (9 / 16));
    return { top: NAV_H, left: 0, width: vw, height: playerH };
  }

  const SIDEBAR = vw >= 1280 ? 420 : 320;
  const GAP = 6;
  const CONTAINER_MX = vw >= 1280 ? vw * 0.03 : vw * 0.01;
  const CONTAINER_W = vw - CONTAINER_MX * 2;
  const PLAYER_W = CONTAINER_W - SIDEBAR - GAP;
  const PLAYER_H = Math.round(PLAYER_W * (9 / 16));

  return {
    top: NAV_H,
    left: CONTAINER_MX,
    width: PLAYER_W,
    height: PLAYER_H,
  };
}

export default function HeroPlayerTransitionOverlay() {
  const { pendingTransition, isTransitioning } = useTransition();
  const [targetRect, setTargetRect] = useState(null);

  useEffect(() => {
    const update = () => setTargetRect(getPlayerTargetRect());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  if (!pendingTransition || !targetRect) return null;

  const { rect, image, title } = pendingTransition;

  const src = {
    top: rect?.top ?? 0,
    left: rect?.left ?? 0,
    width: rect?.width ?? 280,
    height: rect?.height ?? 157,
  };

  return (
    <AnimatePresence>
      {isTransitioning && (
        <motion.div
          key="hero-transition"
          className="fixed inset-0 z-[99999] pointer-events-none overflow-hidden"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.35, ease: "easeInOut" } }}
        >
          {/* Image morphs from card rect → player area */}
          <motion.div
            className="absolute overflow-hidden"
            initial={{
              top: src.top,
              left: src.left,
              width: src.width,
              height: src.height,
              borderRadius: 14,
            }}
            animate={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
              borderRadius: 0,
            }}
            transition={{
              duration: 0.42,
              ease: [0.32, 0.72, 0, 1],
            }}
          >
            {image && (
              <motion.img
                src={image}
                alt={title || ""}
                className="w-full h-full object-cover"
                initial={{ scale: 1.0 }}
                animate={{ scale: 1.06 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
              />
            )}

            {/* Dark overlay */}
            <motion.div
              className="absolute inset-0 bg-black"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.6 }}
              transition={{ duration: 0.42, ease: "easeIn" }}
            />

            {/* Play ring */}
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.div
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: [0, 1.2, 1], opacity: [0, 1, 0.75] }}
                transition={{ duration: 0.4, delay: 0.06, ease: "easeOut" }}
                className="rounded-full border-[3px] border-white/60 p-5"
                style={{ boxShadow: "0 0 40px rgba(255,255,255,0.12)" }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white" className="w-9 h-9 ml-1">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </motion.div>
            </div>

            {/* Title chip */}
            {title && (
              <motion.div
                className="absolute bottom-5 left-0 right-0 flex justify-center"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.16, duration: 0.26 }}
              >
                <span className="px-4 py-1.5 rounded-full bg-black/55 backdrop-blur-md text-white text-xs font-bold tracking-wide border border-white/10">
                  {title}
                </span>
              </motion.div>
            )}
          </motion.div>

          {/* Black fill for the rest of the screen (outside player area) */}
          <motion.div
            className="absolute inset-0 bg-black -z-10"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.85 }}
            transition={{ duration: 0.3 }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
