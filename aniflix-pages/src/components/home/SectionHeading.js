"use client";
import React from 'react';
import styles from '../../styles/Animecard.module.css';
import { 
  History, 
  Flame, 
  Star, 
  PlayCircle, 
  Calendar, 
  MessageSquare, 
  TrendingUp, 
  Sparkles,
  Clapperboard,
  Clock
} from 'lucide-react';

const SectionHeading = ({ title }) => {
  const getIcon = (title) => {
    const t = title.toLowerCase();
    if (t.includes('recent') || t.includes('update')) return <History size={24} className={styles.headIcon} />;
    if (t.includes('popular')) return <Flame size={24} className={styles.headIcon} />;
    if (t.includes('trending')) return <TrendingUp size={24} className={styles.headIcon} />;
    if (t.includes('continue')) return <Clock size={24} className={styles.headIcon} />;
    if (t.includes('schedule')) return <Calendar size={24} className={styles.headIcon} />;
    if (t.includes('comment')) return <MessageSquare size={24} className={styles.headIcon} />;
    if (t.includes('movie')) return <Clapperboard size={24} className={styles.headIcon} />;
    if (t.includes('top')) return <Star size={24} className={styles.headIcon} />;
    if (t.includes('airing')) return <PlayCircle size={24} className={styles.headIcon} />;
    return <Sparkles size={24} className={styles.headIcon} />;
  };

  return (
    <div className={styles.cardhead}>
      <div className={styles.headWrapper}>
        <span className={styles.bar}></span>
        <div className={styles.titleContainer}>
          {getIcon(title)}
          <h2 className={styles.headtitle}>{title}</h2>
        </div>
      </div>
    </div>
  );
};

export default SectionHeading;
