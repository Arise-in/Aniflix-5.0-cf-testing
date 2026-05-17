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
    <div className={`${styles.thinkingPanel}`}>
      <div className={styles.thinkingRow}>
        <div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-black/40 border border-primary/30">
          <motion.div
            className="absolute inset-0 rounded-full border-t-2 border-primary"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}
          />
          <motion.div
            className="absolute inset-0 rounded-full bg-primary/20 blur-sm"
            animate={{ scale: [1, 1.2, 1], opacity: [0.5, 0.8, 0.5] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
          />
          <SenseIcon className="h-4 w-4 text-primary relative z-10" />
        </div>
        <div className={styles.thinkingIdentity}>
          <span className={styles.thinkingLabel}>Aniflix Sense</span>
          <span className={styles.thinkingText}>{active.label}</span>
        </div>
      </div>
    </div>
  );
}
