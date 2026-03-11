"use client"
import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import styles from '../../styles/Schedule.module.css';
import Link from 'next/link';
import SectionHeading from './SectionHeading';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export default function EstimatedSchedule({ initialData = null, initialActiveTab = null, hideHeading = false }) {
    const defaultTab = initialActiveTab || (() => {
        const today = new Date().getDay();
        const adjustedToday = today === 0 ? 6 : today - 1;
        return DAYS[adjustedToday];
    })();

    const [activeTab, setActiveTab]   = useState(defaultTab);
    const [scheduleData, setScheduleData] = useState(initialData || []);
    const [loading, setLoading]       = useState(!(initialData && initialData.length > 0));
    const [showAll, setShowAll]       = useState(false);
    const [isFirstRender, setIsFirstRender] = useState(true);

    useEffect(() => {
        if (isFirstRender) {
            setIsFirstRender(false);
            if (initialData && initialData.length > 0 && activeTab === initialActiveTab) return;
        }
        if (!activeTab) return;
        setShowAll(false);

        const fetchDaySchedule = async () => {
            setLoading(true);
            try {
                const today = new Date();
                const currentDayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
                const targetDayIndex  = DAYS.indexOf(activeTab);
                const diff = targetDayIndex - currentDayIndex;
                const targetDate = new Date(today);
                targetDate.setDate(today.getDate() + diff);
                const formattedDate = targetDate.toISOString().split('T')[0];

                const response = await fetch(`/api/schedule?date=${formattedDate}`);
                const result   = await response.json();

                if (result.success && result.data?.scheduledAnimes) {
                    setScheduleData(result.data.scheduledAnimes);
                } else {
                    setScheduleData([]);
                }
            } catch (error) {
                console.error('Error fetching schedule:', error);
                setScheduleData([]);
            } finally {
                setLoading(false);
            }
        };

        fetchDaySchedule();
    }, [activeTab, isFirstRender, initialData, initialActiveTab]);

    const getAnimeLink = (item) => `/anime/info/${item.anilistId || item.id}`;

    const todayIndex = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;
    const isToday = activeTab === DAYS[todayIndex];

    const isAiringNow = (timeStr) => {
        if (!isToday) return false;
        const now = new Date();
        const [hours, minutes] = timeStr.split(':').map(Number);
        const airDate = new Date();
        airDate.setHours(hours, minutes, 0);
        const diff = (now - airDate) / (1000 * 60);
        return diff >= 0 && diff < 30;
    };

    const formatTime = (timeStr) => {
        if (!timeStr || typeof timeStr !== 'string') return timeStr;
        const [rawH, rawM] = timeStr.split(':');
        const hours = Number(rawH);
        const minutes = Number(rawM);
        if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return timeStr;
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const hour12 = ((hours + 11) % 12) + 1;
        const paddedHour = String(hour12).padStart(2, '0');
        const paddedMin = String(minutes).padStart(2, '0');
        return `${paddedHour}:${paddedMin} ${ampm}`;
    };

    return (
        <div className={styles.scheduleContainer}>
            {!hideHeading && <SectionHeading title="Estimated Schedule" />}

            {/* ── Day tabs ── */}
            <div className={styles.tabsContainer}>
                {DAYS.map((day) => (
                    <div
                        key={day}
                        className={`${styles.tab} ${activeTab === day ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab(day)}
                    >
                        {day}
                    </div>
                ))}
            </div>

            {/* ── Card list ── */}
            <div className={styles.scheduleList}>
                {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className={`${styles.skeletonCard} animate-pulse`}>
                            {/* Poster area */}
                            <div className={styles.skeletonPoster} />

                            {/* Content area */}
                            <div className={styles.skeletonContent}>
                                {/* Top row: title lines + time pill */}
                                <div className={styles.skeletonTopRow}>
                                    <div className={styles.skeletonTitleBlock}>
                                        <div className={styles.skeletonLine} />
                                        <div className={styles.skeletonLineShort} />
                                    </div>
                                    <div className={styles.skeletonPill} />
                                </div>
                                {/* Bottom: episode chip */}
                                <div className={styles.skeletonChip} />
                            </div>
                        </div>
                    ))
                ) : scheduleData.length > 0 ? (
                    <>
                        {(showAll ? scheduleData : scheduleData.slice(0, 6)).map((item, index) => {
                            const airing = isAiringNow(item.time);
                            return (
                                <Link
                                    key={index}
                                    href={getAnimeLink(item)}
                                    className={`${styles.scheduleItem} ${airing ? styles.airingItem : ''}`}
                                >
                                    {/* ── Poster ── */}
                                    <div className={styles.posterWrapper}>
                                        {item.poster ? (
                                            <Image
                                                src={item.poster}
                                                alt={item.name}
                                                fill
                                                sizes="84px"
                                                className={styles.animeThumb}
                                            />
                                        ) : (
                                            <div style={{
                                                width: '100%', height: '100%',
                                                display: 'flex', alignItems: 'center',
                                                justifyContent: 'center', fontSize: 22,
                                                color: 'rgba(255,255,255,0.15)',
                                            }}>
                                                🎬
                                            </div>
                                        )}
                                    </div>

                                    {/* ── Right content ── */}
                                    <div className={styles.cardContent}>
                                        <div className={styles.cardTopRow}>
                                            <div className={styles.animeTitle}>
                                                {item.name}
                                            </div>
                                            <div className={styles.timeBadge}>
                                                {formatTime(item.time)}
                                            </div>
                                        </div>

                                        {/* Bottom: episode chip + live tag */}
                                        <div className={styles.cardBottomRow}>
                                            <div className={styles.episodeTag}>
                                                <svg viewBox="0 0 24 24" className={styles.playIcon}>
                                                    <path d="M8 5v14l11-7z" />
                                                </svg>
                                                EP {item.episode || '?'}
                                            </div>
                                            {airing && (
                                                <span className={styles.liveIndicator}>LIVE</span>
                                            )}
                                        </div>
                                    </div>
                                </Link>
                            );
                        })}

                        {scheduleData.length > 6 && !showAll && (
                            <button className={styles.moreBtn} onClick={() => setShowAll(true)}>
                                Show more
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="m6 9 6 6 6-6" />
                                </svg>
                            </button>
                        )}
                    </>
                ) : (
                    <div className={styles.emptyState}>
                        Nothing airing this day
                    </div>
                )}
            </div>
        </div>
    );
}
