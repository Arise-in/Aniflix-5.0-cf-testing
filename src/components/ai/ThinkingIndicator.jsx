"use client";

import React from "react";
import { SenseIcon } from "@/lib/SvgIcons";
import { motion } from "framer-motion";
import styles from "./AIPage.module.css";

const phaseConfig = {
  thinking: {
    label: "Reading your cue...",
  },
  searching: {
    label: "Scanning the catalog...",
  },
  fetching: {
    label: "Pulling live details...",
  },
  building: {
    label: "Laying the cards down...",
  },
};

export default function ThinkingIndicator({ phase = "thinking" }) {
  const active = phaseConfig[phase] || phaseConfig.thinking;

  return (
    <div className={`${styles.thinkingPanel} border border-white/5 bg-[#161616]/40 backdrop-blur-md rounded-2xl p-3 pr-5 w-max max-w-full shadow-lg shadow-black/20`}>
      <div className={styles.thinkingRow}>
        <div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-black/40 border border-primary/20">
          <motion.div
            className="absolute inset-0 rounded-full border-t-2 border-r-2 border-primary"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.0, repeat: Infinity, ease: "linear" }}
          />
          <motion.div
            className="absolute inset-0 rounded-full bg-primary/25 blur-sm"
            animate={{ scale: [1, 1.25, 1], opacity: [0.4, 0.9, 0.4] }}
            transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
          />
          <SenseIcon className="h-4 w-4 text-primary relative z-10 animate-pulse" />
        </div>
        <div className={styles.thinkingIdentity}>
          <span className={styles.thinkingLabel}>Aniflix Sense</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className={`${styles.thinkingText} text-white/70 font-medium`}>{active.label}</span>
            <div className="flex gap-1 items-center">
              <span className="w-1 h-1 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="w-1 h-1 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="w-1 h-1 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
