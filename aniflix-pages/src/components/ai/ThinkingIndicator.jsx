"use client";

import React from "react";
import { SenseIcon } from "@/lib/SvgIcons";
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
    <div className={`${styles.thinkingPanel} ${styles.thinkingShimmer}`}>
      <div className={styles.thinkingRow}>
        <span className={styles.senseThinkingWrap} aria-hidden="true">
          <SenseIcon className={styles.senseThinkingMark} />
        </span>
        <div className={styles.thinkingIdentity}>
          <span className={styles.thinkingLabel}>Aniflix Sense</span>
          <span className={styles.thinkingText}>{active.label}</span>
        </div>
      </div>
    </div>
  );
}
