"use client";

import styles from '../styles/time-group.module.css';

import { Time, useMediaStore, Title } from '@vidstack/react';

export function TimeGroup() {
  const { duration } = useMediaStore();
  const isTimeAvailable = duration > 0 && !isNaN(duration) && duration !== Infinity;

  if (!isTimeAvailable) {
    return (
      <div className={styles.group}>
        <div className={styles.vu_container}>
          <div className={styles.vu_bar}></div>
          <div className={styles.vu_bar}></div>
          <div className={styles.vu_bar}></div>
          <div className={styles.vu_bar}></div>
        </div>
        <span className="text-[14px] font-bold text-white/90 max-w-[180px] truncate ml-1 drop-shadow-md">
          <Title />
        </span>
      </div>
    );
  }

  return (
    <div className={styles.group}>
      <Time className={styles.time} type="current" />
      <div className={styles.divider}>/</div>
      <Time className={styles.time} type="duration" />
    </div>
  );
}
