"use client"

import React, { useEffect } from 'react'
import HomePersistence, { useHomeData } from './HomePersistence'
import Herosection from '@/components/home/Herosection'
import AniflixExclusivesCarousel from '@/components/home/AniflixExclusivesCarousel'
import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import ContinueWatching from '@/components/home/ContinueWatching'
import SocialPrompt from '@/components/SocialPrompt'
import CommunityScheduleSection from '@/components/home/CommunityScheduleSection'
import MovieCards from '@/components/home/MovieCards'
import RecentEpisodes from '@/components/home/RecentEpisodes'
import BentoGrid from '@/components/home/BentoGrid'
import MobileContinueWatchingToast from '@/components/home/MobileContinueWatchingToast'
import { useSettings, usePerf } from '@/lib/store'
import { useStore } from 'zustand'

function HomeContent({ hindiIds, todayName }) {
    const data = useHomeData();
    const continueLayout = useStore(useSettings, (state) => state.settings?.continueWatchingLayout) || 'toast';
    const showStackedOnMobile = continueLayout === 'stacked' || continueLayout === 'both';
    const showToastOnMobile = continueLayout === 'toast' || continueLayout === 'both';

    const {
        heroSorted = [],
        popularSorted = [],
        upcomingSorted = [],
        top100Sorted = [],
        seasonalSorted = [],
        moviesdata = [],
        genreStripData = [],
        scheduleData = [],
        latestEpisodes = []
    } = data || {};

    return (
        <>
            <SocialPrompt />
            <Herosection data={heroSorted} hindiIds={hindiIds} />
            <div className="perf-section">
                <AniflixExclusivesCarousel />
            </div>
        <div className='sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto flex flex-col md:gap-11 sm:gap-7 gap-5 mt-8'>
                <div className={`${showStackedOnMobile ? '' : 'hidden md:block'} perf-section`}>
                    <ContinueWatching />
                </div>
                <div className="perf-section">
                    <SegmentedAnimeSection
                        trending={heroSorted}
                        popular={popularSorted}
                        upcoming={upcomingSorted}
                        top100={top100Sorted}
                        seasonal={seasonalSorted}
                        hindiIds={hindiIds}
                    />
                </div>
                <div id="schedule" className="perf-section">
                    <CommunityScheduleSection
                        genreData={genreStripData}
                        scheduleData={scheduleData}
                        todayName={todayName}
                    />
                </div>
                <div id="movies" className="perf-section">
                    <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
                </div>
                <div className="perf-section">
                    <RecentEpisodes cardid="Recently Updated" data={latestEpisodes} hindiIds={hindiIds} />
                </div>
                <div className="perf-section">
                    <BentoGrid trending={heroSorted} popular={popularSorted} seasonal={seasonalSorted} movies={moviesdata} hindiIds={hindiIds} />
                </div>
            </div>
            {showToastOnMobile && <MobileContinueWatchingToast />}
        </>
    );
}

export default function HomeClient({ initialData, hindiIds, todayName }) {
    const smoothScroll = usePerf((state) => state.smoothScroll);
    useEffect(() => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        const prevRoot = root.style.scrollBehavior;
        const prevBody = document.body.style.scrollBehavior;
        const behavior = smoothScroll ? 'smooth' : 'auto';
        root.style.scrollBehavior = behavior;
        document.body.style.scrollBehavior = behavior;
        return () => {
            root.style.scrollBehavior = prevRoot;
            document.body.style.scrollBehavior = prevBody;
        };
    }, [smoothScroll]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const scrollToHash = (hash) => {
            if (!hash) return false;
            const id = hash.replace('#', '');
            if (!id) return false;
            const el = document.getElementById(id);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return true;
            }
            return false;
        };

        let attempts = 0;
        const tryScroll = () => {
            if (scrollToHash(window.location.hash)) return;
            if (attempts < 20) {
                attempts += 1;
                setTimeout(tryScroll, 150);
            }
        };

        tryScroll();

        const onHashChange = () => {
            attempts = 0;
            tryScroll();
        };

        window.addEventListener('hashchange', onHashChange);
        window.addEventListener('popstate', onHashChange);
        return () => {
            window.removeEventListener('hashchange', onHashChange);
            window.removeEventListener('popstate', onHashChange);
        };
    }, []);

    return (
        <HomePersistence initialData={initialData}>
            <HomeContent hindiIds={hindiIds} todayName={todayName} />
        </HomePersistence>
    );
}
