"use client"
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Image from 'next/image';
import styles from '../../styles/Schedule.module.css';
import Link from 'next/link';
import SectionHeading from './SectionHeading';
import { useSWR } from '@/lib/swrCache';
import { getCacheItem, setCacheItem, CACHE_TTL } from '@/lib/cacheManager';
import { fetchDirectSchedule } from '@/lib/browserAnilist';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function formatLocalDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export default function EstimatedSchedule({ initialData = null, initialActiveTab = null, hideHeading = false }) {
    const defaultTab = initialActiveTab || (() => {
        const today = new Date().getDay();
        const adjustedToday = today === 0 ? 6 : today - 1;
        return DAYS[adjustedToday];
    })();

    const [activeTab, setActiveTab] = useState(defaultTab);
    const [scheduleData, setScheduleData] = useState(initialData || []);
    const [showAll, setShowAll] = useState(false);

    const initialTab = initialActiveTab || defaultTab;

    const formattedDate = useMemo(() => {
        if (!activeTab) return null;
        const today = new Date();
        const currentDayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
        const targetDayIndex = DAYS.indexOf(activeTab);
        const diff = targetDayIndex - currentDayIndex;
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() + diff);
        return formatLocalDateKey(targetDate);
    }, [activeTab]);

    const useInitialData = Boolean(initialData && initialData.length > 0 && activeTab === initialTab);
    const swrKey = !useInitialData && formattedDate ? `schedule_${formattedDate}` : null;

    const fetchSchedule = useCallback(async () => {
        if (!formattedDate) return [];

        const key = `schedule_${formattedDate}`;
        try {
            const cached = await getCacheItem(key);
            if (cached && cached.length > 0) {
                return cached;
            }
        } catch (e) {
            // ignore cache read errors
        }

        const tzOffset = new Date().getTimezoneOffset();
        try {
            const response = await fetch(`/api/schedule?date=${formattedDate}&tzOffset=${tzOffset}`);
            if (response.ok) {
                const result = await response.json();
                const items = result.success && result.data?.scheduledAnimes
                    ? result.data.scheduledAnimes
                    : [];

                if (items.length > 0) {
                    return items;
                }
            }
        } catch (error) {
            console.warn('Primary schedule request failed, trying browser AniList fallback:', error);
        }

        const fallbackItems = await fetchDirectSchedule({
            date: formattedDate,
            timezoneOffsetMinutes: tzOffset,
        });
        if (fallbackItems.length > 0) {
            return fallbackItems;
        }

        return [];
    }, [formattedDate]);

    useEffect(() => {
        if (!formattedDate) return;
        if (initialData && initialData.length > 0 && activeTab === initialTab) {
            const key = `schedule_${formattedDate}`;
            setCacheItem(key, initialData, CACHE_TTL.HOME_PAGE, 'schedule').catch(() => {});
        }
    }, [activeTab, initialTab, initialData, formattedDate]);

    const { data: swrData, isValidating, error, revalidate } = useSWR(swrKey, fetchSchedule, {
        ttl: CACHE_TTL.HOME_PAGE,
        category: 'schedule',
    });

    useEffect(() => {
        if (useInitialData && Array.isArray(initialData)) {
            setScheduleData(initialData);
            return;
        }
        if (Array.isArray(swrData)) {
            setScheduleData(swrData);
        }
    }, [initialData, swrData, useInitialData]);

    useEffect(() => {
        setShowAll(false);
    }, [activeTab]);

    const loading = !useInitialData && isValidating && scheduleData.length === 0;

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
                    <button
                        type="button"
                        key={day}
                        className={`${styles.tab} ${activeTab === day ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab(day)}
                        aria-pressed={activeTab === day}
                    >
                        {day}
                    </button>
                ))}
            </div>

            {/* ── Card list ── */}
            <div className={styles.scheduleList}>
                {loading ? (
                    Array.from({ length: 6 }).map((_, i) => {
                        let displayClass = "";
                        if (i >= 5) {
                            displayClass = "hidden lg:grid";
                        } else if (i >= 3) {
                            displayClass = "hidden md:grid";
                        }
                        return (
                            <div key={i} className={`${styles.skeletonCard} skel ${displayClass}`}>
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
                        );
                    })
                ) : scheduleData.length > 0 ? (
                    <>
                        {(showAll ? scheduleData : scheduleData.slice(0, 6)).map((item, index) => {
                            const airing = isAiringNow(item.time);
                            let displayClass = "";
                            if (!showAll) {
                                if (index >= 5) {
                                    displayClass = "hidden lg:grid";
                                } else if (index >= 3) {
                                    displayClass = "hidden md:grid";
                                }
                            }
                            return (
                                <Link
                                    key={index}
                                    href={getAnimeLink(item)}
                                    className={`${styles.scheduleItem} ${airing ? styles.airingItem : ''} ${displayClass}`}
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
                ) : error ? (
                    <div className={styles.emptyState}>
                        Schedule is temporarily unavailable.
                        <button className={styles.moreBtn} onClick={revalidate} style={{ marginTop: 16 }}>
                            Retry
                        </button>
                    </div>
                ) : (
                    <div className={styles.emptyState}>
                        Nothing airing this day
                    </div>
                )}
            </div>
        </div>
    );
}
