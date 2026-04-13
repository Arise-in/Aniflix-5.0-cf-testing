"use client";

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import EstimatedSchedule from './EstimatedSchedule';
import SectionHeading from './SectionHeading';
import BrowseGenresStrip from './BrowseGenresStrip';
import styles from '../../styles/SegmentedControl.module.css';

const LatestComments = dynamic(() => import('./LatestComments').then((mod) => mod.LatestComments), {
    ssr: false,
    loading: () => (
        <div className="space-y-2 mt-0">
            {Array.from({ length: 3 }).map((_, index) => (
                <div
                    key={index}
                    className="h-[92px] rounded-2xl border border-white/5 bg-white/[0.03] animate-pulse"
                />
            ))}
        </div>
    ),
});

const TABS = [
    { id: 'comments', label: 'Recent Comments' },
    { id: 'schedule', label: 'Airing Schedule' },
];

function CommunityScheduleSection({ genreData = [], scheduleData = [] }) {
    // Default to schedule so users see the schedule first (no Firebase request needed)
    const [activeTab, setActiveTab] = useState('schedule');
    // LatestComments (and the Firebase request) is only mounted after the user first opens the tab
    const [commentsEverOpened, setCommentsEverOpened] = useState(false);
    const [localGenreData, setLocalGenreData] = useState(genreData || []);

    useEffect(() => {
        setLocalGenreData(genreData || []);
    }, [genreData]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const syncFromHash = () => {
            const hash = window.location.hash;
            if (hash === '#schedule') setActiveTab('schedule');
            if (hash === '#comments') {
                setActiveTab('comments');
                setCommentsEverOpened(true);
            }
        };
        syncFromHash();
        window.addEventListener('hashchange', syncFromHash);
        return () => window.removeEventListener('hashchange', syncFromHash);
    }, []);

    const hasInitialGenres = Array.isArray(genreData) && genreData.length > 0;

    useEffect(() => {
        if (hasInitialGenres) return undefined;

        const controller = new AbortController();

        async function fetchGenres() {
            try {
                const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
                const apiUrl = workerUrl ? `${workerUrl}/api/home/section?name=genres` : '/api/home/section?name=genres';
                const response = await fetch(apiUrl, {
                    cache: 'force-cache',
                    signal: controller.signal,
                });
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                const json = await response.json();
                const nextGenres = Array.isArray(json?.data?.genres) ? json.data.genres : [];
                setLocalGenreData(nextGenres);
            } catch (error) {
                if (error?.name !== 'AbortError') {
                    console.error('Failed to fetch home genres:', error);
                }
            }
        }

        fetchGenres();
        return () => controller.abort();
    }, [hasInitialGenres]);

    const handleTabClick = (tabId) => {
        setActiveTab(tabId);
        if (tabId === 'comments') setCommentsEverOpened(true);
    };

    return (
        <section>
            {/* ── Header row: title left · tabs right ── */}
            <div className="flex items-center justify-between px-1 mb-4 flex-wrap gap-3">
                {activeTab === 'comments' ? (
                    <SectionHeading title="Community" />
                ) : (
                    <SectionHeading title="Estimated Schedule" />
                )}

                {/* Tab pills */}
                <div className="flex gap-2">
                    {TABS.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => handleTabClick(tab.id)}
                            className={`${styles.segmentButton} ${activeTab === tab.id ? styles.active : ''}`}
                            style={{ minWidth: 0, width: 'auto', padding: '8px 18px', borderRadius: '999px' }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* ── Animated content swap ── */}
            <div className={styles.contentWrapper}>
                <AnimatePresence mode="wait">
                    <motion.div
                        key={activeTab}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
                    >
                        {activeTab === 'comments' ? (
                            // Only mount LatestComments (and trigger Firebase) after user opens this tab
                            commentsEverOpened ? (
                                <LatestComments
                                    initialVisible={5}
                                    maxVisible={10}
                                    showControls={true}
                                    showHeader={false}
                                    interactive={true}
                                    className="mt-0 px-0"
                                />
                            ) : null
                        ) : (
                            <EstimatedSchedule
                                initialData={scheduleData}
                                hideHeading={true}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>

            {/* ── Genre strip below — bare, no container ── */}
            {localGenreData?.length > 0 && (
                <div className="mt-10">
                    <BrowseGenresStrip data={localGenreData} />
                </div>
            )}
        </section>
    );
}

export default CommunityScheduleSection;
