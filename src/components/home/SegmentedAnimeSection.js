"use client"
import React, { useState } from 'react'
import styles from '../../styles/SegmentedControl.module.css'
import Animecards from '../CardComponent/Animecards'
import SectionHeading from './SectionHeading'
import VerticalList from './VerticalList'
import { motion, AnimatePresence } from 'framer-motion'
import TopUpcomingSection from './TopUpcomingSection'
import { usePerf } from '@/lib/store'

const SegmentedAnimeSection = ({ trending, popular, upcoming, top100, seasonal, hindiIds }) => {
    const [activeSegment, setActiveSegment] = useState('trending')
    const perf = usePerf((state) => ({
        motionEnabled: state.motionEnabled,
        motionDurationFactor: state.motionDurationFactor,
    }))

    const segments = [
        { id: 'trending', label: 'Trending', data: trending },
        { id: 'popular', label: 'All Time Popular', data: popular },
        { id: 'topRated', label: 'Top Rated', data: null },
        { id: 'upcoming', label: 'Upcoming', data: upcoming }
    ]

    const activeSegmentData = segments.find(s => s.id === activeSegment)

    return (
        <div className={styles.container}>
            <div className='flex items-center justify-between px-1'>
                <SectionHeading title="Explore Anime" />
            </div>
            
            <div className={styles.segmentWrapper}>
                {segments.map((segment) => (
                    <button
                        key={segment.id}
                        className={`${styles.segmentButton} ${activeSegment === segment.id ? styles.active : ''}`}
                        onClick={() => setActiveSegment(segment.id)}
                    >
                        {segment.label}
                    </button>
                ))}
            </div>

            <div className={styles.contentWrapper}>
                {perf.motionEnabled ? (
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={activeSegment}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            transition={{ duration: 0.3 * (perf.motionDurationFactor || 1), ease: [0.23, 1, 0.32, 1] }}
                        >
                            {activeSegment === 'topRated' ? (
                                <div className='lg:flex lg:flex-row justify-between lg:gap-20 mt-4'>
                                    <VerticalList data={top100} mobiledata={seasonal} id="Top 10 Anime" />
                                    <VerticalList data={seasonal} id="Seasonal Anime" />
                                </div>
                            ) : activeSegment === 'upcoming' ? (
                                <TopUpcomingSection data={activeSegmentData.data || []} />
                            ) : (
                                <Animecards
                                    data={activeSegmentData.data}
                                    cardid={activeSegmentData.id}
                                    show={false}
                                    hindiIds={hindiIds}
                                    compactPadding
                                />
                            )}
                        </motion.div>
                    </AnimatePresence>
                ) : (
                    <div key={activeSegment}>
                        {activeSegment === 'topRated' ? (
                            <div className='lg:flex lg:flex-row justify-between lg:gap-20 mt-4'>
                                <VerticalList data={top100} mobiledata={seasonal} id="Top 10 Anime" />
                                <VerticalList data={seasonal} id="Seasonal Anime" />
                            </div>
                        ) : activeSegment === 'upcoming' ? (
                            <TopUpcomingSection data={activeSegmentData.data || []} />
                        ) : (
                            <Animecards
                                data={activeSegmentData.data}
                                cardid={activeSegmentData.id}
                                show={false}
                                hindiIds={hindiIds}
                                compactPadding
                            />
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}

export default SegmentedAnimeSection
