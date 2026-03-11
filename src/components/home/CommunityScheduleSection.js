"use client";

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LatestComments } from './LatestComments';
import EstimatedSchedule from './EstimatedSchedule';
import SectionHeading from './SectionHeading';
import BrowseGenresStrip from './BrowseGenresStrip';
import styles from '../../styles/SegmentedControl.module.css';

const TABS = [
    { id: 'comments', label: 'Recent Comments' },
    { id: 'schedule', label: 'Airing Schedule' },
];

function CommunityScheduleSection({ genreData = [], scheduleData = [], todayName }) {
    const [activeTab, setActiveTab] = useState('comments');

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const syncFromHash = () => {
            const hash = window.location.hash;
            if (hash === '#schedule') setActiveTab('schedule');
            if (hash === '#comments') setActiveTab('comments');
        };
        syncFromHash();
        window.addEventListener('hashchange', syncFromHash);
        return () => window.removeEventListener('hashchange', syncFromHash);
    }, []);

    return (
        <section>
            {/* ── Header row: title left · tabs right ── */}
            <div className="flex items-center justify-between px-1 mb-4 flex-wrap gap-3">
                {activeTab === 'comments' ? (
                    <SectionHeading title="Community" />
                ) : (
                    <SectionHeading title="Estimated Schedule" />
                )}

                {/* Tab pills — same style as Explore Anime */}
                <div className="flex gap-2">
                    {TABS.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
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
                            <LatestComments
                                initialVisible={5}
                                maxVisible={10}
                                showControls={true}
                                showHeader={false}
                                interactive={true}
                                className="mt-0 px-0"
                            />
                        ) : (
                            <EstimatedSchedule
                                initialData={scheduleData}
                                initialActiveTab={todayName}
                                hideHeading={true}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>

            {/* ── Genre strip below — bare, no container ── */}
            {genreData?.length > 0 && (
                <div className="mt-10">
                    <BrowseGenresStrip data={genreData} />
                </div>
            )}
        </section>
    );
}

export default CommunityScheduleSection;
