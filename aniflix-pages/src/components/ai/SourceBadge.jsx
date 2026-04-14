"use client";

import React from "react";
import styles from "./AIPage.module.css";

export default function SourceBadge({ sources = [] }) {
  if (!Array.isArray(sources) || sources.length === 0) return null;

  return (
    <div className={styles.sourceBadgeRow}>
      {sources.map((source) => (
        <span key={source} className={styles.sourceBadge}>
          {source}
        </span>
      ))}
    </div>
  );
}
