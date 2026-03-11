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

    const [activeTab, setActiveTab] = useState(defaultTab);
    const [scheduleData, setScheduleData] = useState(initialData || []);
    const [loading, setLoading] = useState(!(initialData && initialData.length > 0));
    const [showAll, setShowAll] = useState(false);

    // Track if it's the first render so we don't refetch initialData immediately
    const [isFirstRender, setIsFirstRender] = useState(true);

    useEffect(() => {
        if (isFirstRender) {
            setIsFirstRender(false);
            if (initialData && initialData.length > 0 && activeTab === initialActiveTab) {
                return; // We already have the data
            }
        }

        if (!activeTab) return;
        setShowAll(false);

        const fetchDaySchedule = async () => {
            setLoading(true);
            try {
                const today = new Date();
                const currentDayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
                const targetDayIndex = DAYS.indexOf(activeTab);
                const diff = targetDayIndex - currentDayIndex;

                const targetDate = new Date(today);
                targetDate.setDate(today.getDate() + diff);
                const formattedDate = targetDate.toISOString().split('T')[0];

                const response = await fetch(`/api/schedule?date=${formattedDate}`);
                const result = await response.json();

                if (result.success && result.data?.scheduledAnimes) {
                    setScheduleData(result.data.scheduledAnimes);
                } else {
                    setScheduleData([]);
                }
            } catch (error) {
                console.error("Error fetching schedule:", error);
                setScheduleData([]);
            } finally {
                setLoading(false);
            }
        };

        fetchDaySchedule();
    }, [activeTab, isFirstRender, initialData, initialActiveTab]);

    const getAnimeLink = (item) => {
        if (item.anilistId) {
            return `/anime/info/${item.anilistId}`;
        }
        return `/anime/info/${item.id}`;
    };

    const isAiringNow = (timeStr) => {
        if (activeTab !== DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1]) return false;

        const now = new Date();
        const [hours, minutes] = timeStr.split(':').map(Number);
        const airDate = new Date();
        airDate.setHours(hours, minutes, 0);

        // If within 30 minutes of air time
        const diff = (now - airDate) / (1000 * 60);
        return diff >= 0 && diff < 30;
    };

    return (
        <div className={styles.scheduleContainer}>
            {!hideHeading && <SectionHeading title="Estimated Schedule" />}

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

            <div className={styles.scheduleList}>
                {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className={`${styles.scheduleItem} animate-pulse`}>
                            <div className="w-12 h-6 bg-white/10 rounded"></div>
                            <div className="w-10 h-14 bg-white/10 rounded"></div>
                            <div className="flex-1 h-6 bg-white/10 rounded"></div>
                            <div className="w-24 h-8 bg-white/10 rounded"></div>
                        </div>
                    ))
                ) : scheduleData.length > 0 ? (
                    <>
                        {(showAll ? scheduleData : scheduleData.slice(0, 6)).map((item, index) => {
                            const airing = isAiringNow(item.time);
                            return (
                                <Link key={index} href={getAnimeLink(item)} className={`${styles.scheduleItem} ${airing ? styles.airingItem : ''}`}>
                                    <div className={styles.time}>
                                        {item.time}
                                        {airing && <span className={styles.liveIndicator}>LIVE</span>}
                                    </div>
                                    {item.poster && (
                                        <Image
                                            src={item.poster}
                                            alt={item.name}
                                            width={40}
                                            height={56}
                                            className={styles.animeThumb}
                                        />
                                    )}
                                    <div className={styles.animeTitle}>{item.name}</div>
                                    <div className={styles.episodeBtn}>
                                        <svg viewBox="0 0 24 24" className={styles.playIcon}><path d="M8 5v14l11-7z" /></svg>
                                        EP {item.episode || '?'}
                                    </div>
                                </Link>
                            );
                        })}
                        {scheduleData.length > 6 && !showAll && (
                            <button
                                className={styles.moreBtn}
                                onClick={() => setShowAll(true)}
                            >
                                Show More
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                            </button>
                        )}
                    </>
                ) : (
                    <div className="text-center py-10 text-white/50">No schedule available for this day</div>
                )}
            </div>
        </div>
    );
}
