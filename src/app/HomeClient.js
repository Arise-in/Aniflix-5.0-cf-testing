"use client"

import React, { useEffect } from 'react'
import dynamic from 'next/dynamic'
import HomePersistence, { useHomeData } from './HomePersistence'
import DeferredSection from '@/components/home/DeferredSection'
import Herosection from '@/components/home/Herosection'
import SocialPrompt from '@/components/SocialPrompt'
import { useSettings } from '@/lib/store'
import { useStore } from 'zustand'

const sectionShellClass = 'w-full rounded-[28px] border border-white/5 bg-white/[0.03] animate-pulse'

const NewOnAniflix = dynamic(() => import('@/components/home/NewOnAniflix'), {
    loading: () => (
        <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-7 overflow-hidden pb-7">
            <div className="mb-3 flex items-center gap-3">
                <div className="h-10 w-[6px] rounded-full bg-red-500" />
                <div className="space-y-2">
                    <div className="h-6 w-44 rounded-full bg-white/10" />
                </div>
            </div>
            <div className="flex gap-4 overflow-x-auto scrollbar-hide">
                {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="w-[min(78vw,360px)] flex-none sm:w-[330px] lg:w-[350px] xl:w-[370px]">
                        <div className="overflow-hidden rounded-[22px] bg-[#141414] shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
                            <div className="relative aspect-[1.94/1] animate-pulse bg-white/5">
                                <div className="absolute right-0 top-0 h-12 w-36 rounded-bl-[24px] bg-white/10" />
                                <div className="absolute inset-x-0 bottom-0 p-4">
                                    <div className="h-4 w-3/4 rounded-full bg-white/10" />
                                    <div className="mt-2 h-3.5 w-1/2 rounded-full bg-white/5" />
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    ),
})

const AniflixExclusivesCarousel = dynamic(() => import('@/components/home/AniflixExclusivesCarousel'), {
    ssr: false,
    loading: () => (
        <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
            <div className="h-[560px] rounded-[32px] border border-white/5 bg-white/[0.03] animate-pulse" />
        </div>
    ),
})

const SegmentedAnimeSection = dynamic(() => import('@/components/home/SegmentedAnimeSection'), {
    ssr: false,
    loading: () => <div className={`${sectionShellClass} h-[560px]`} />,
})

const ContinueWatching = dynamic(() => import('@/components/home/ContinueWatching'), {
    ssr: false,
    loading: () => <div className={`${sectionShellClass} h-[360px]`} />,
})

const CommunityScheduleSection = dynamic(() => import('@/components/home/CommunityScheduleSection'), {
    ssr: false,
    loading: () => <div className={`${sectionShellClass} h-[620px]`} />,
})

const MovieCards = dynamic(() => import('@/components/home/MovieCards'), {
    ssr: false,
    loading: () => <div className={`${sectionShellClass} h-[320px]`} />,
})

const RecentEpisodes = dynamic(() => import('@/components/home/RecentEpisodes'), {
    ssr: false,
    loading: () => <div className={`${sectionShellClass} h-[360px]`} />,
})

const BentoGrid = dynamic(() => import('@/components/home/BentoGrid'), {
    ssr: false,
    loading: () => <div className={`${sectionShellClass} h-[920px]`} />,
})

const MobileContinueWatchingToast = dynamic(() => import('@/components/home/MobileContinueWatchingToast'), {
    ssr: false,
    loading: () => null,
})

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
            <NewOnAniflix />
            <div className="perf-section">
                <DeferredSection
                    rootMargin="160px 0px"
                    fallback={<div className="h-[560px] rounded-[32px] border border-white/5 bg-white/[0.03] animate-pulse" />}
                >
                    <AniflixExclusivesCarousel />
                </DeferredSection>
            </div>
            <div className='sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto flex flex-col md:gap-8 sm:gap-6 gap-4 mt-6'>
                <div className={`${showStackedOnMobile ? '' : 'hidden md:block'} perf-section`}>
                    <DeferredSection
                        rootMargin="180px 0px"
                        fallback={<div className={`${sectionShellClass} h-[360px]`} />}
                    >
                        <ContinueWatching />
                    </DeferredSection>
                </div>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="220px 0px"
                        fallback={<div className={`${sectionShellClass} h-[560px]`} />}
                    >
                        <SegmentedAnimeSection
                            trending={heroSorted}
                            popular={popularSorted}
                            upcoming={upcomingSorted}
                            top100={top100Sorted}
                            seasonal={seasonalSorted}
                            hindiIds={hindiIds}
                        />
                    </DeferredSection>
                </div>
                <div id="schedule" className="perf-section">
                    <DeferredSection
                        rootMargin="220px 0px"
                        fallback={<div className={`${sectionShellClass} h-[620px]`} />}
                    >
                        <CommunityScheduleSection
                            genreData={genreStripData}
                            scheduleData={scheduleData}
                            todayName={todayName}
                        />
                    </DeferredSection>
                </div>
                <div id="movies" className="perf-section">
                    <DeferredSection
                        rootMargin="220px 0px"
                        fallback={<div className={`${sectionShellClass} h-[320px]`} />}
                    >
                        <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
                    </DeferredSection>
                </div>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="240px 0px"
                        fallback={<div className={`${sectionShellClass} h-[360px]`} />}
                    >
                        <RecentEpisodes cardid="Recently Updated" data={latestEpisodes} hindiIds={hindiIds} />
                    </DeferredSection>
                </div>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="260px 0px"
                        fallback={<div className={`${sectionShellClass} h-[920px]`} />}
                    >
                        <BentoGrid trending={heroSorted} popular={popularSorted} seasonal={seasonalSorted} movies={moviesdata} hindiIds={hindiIds} />
                    </DeferredSection>
                </div>
            </div>
            {showToastOnMobile && <MobileContinueWatchingToast />}
        </>
    );
}

export default function HomeClient({ initialData, hindiIds, todayName }) {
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
