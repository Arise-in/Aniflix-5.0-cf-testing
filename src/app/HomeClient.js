"use client"

import React, { useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
import HomePersistence, { useHomeData } from './HomePersistence'
import HomeLayoutEditor from '@/components/home/HomeLayoutEditor'
import DeferredSection from '@/components/home/DeferredSection'
import Herosection from '@/components/home/Herosection'
import SocialPrompt from '@/components/SocialPrompt'
import { useHomeLayoutEditor, useSettings } from '@/lib/store'
import { HOME_SECTION_ORDER, normalizeHomeLayoutSettings } from '@/lib/homeLayout'
import { useStore } from 'zustand'




const sectionShellClass = 'w-full rounded-[28px] border border-white/5 bg-white/[0.03] skel'

const NewOnAniflix = dynamic(() => import('@/components/home/NewOnAniflix'), {
    loading: () => (
        <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-7 overflow-hidden pb-7">
            <div className="mb-3 flex items-center gap-3">
                <div className="h-10 w-[6px] rounded-full skel" />
                <div className="space-y-2">
                    <div className="h-6 w-44 rounded-full skel" />
                </div>
            </div>
            <div className="flex gap-4 overflow-x-auto scrollbar-hide">
                {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="w-[min(78vw,360px)] flex-none sm:w-[330px] lg:w-[350px] xl:w-[370px]">
                        <div className="overflow-hidden rounded-[22px] bg-[#141414] shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
                            <div className="relative aspect-[1.94/1] w-full skel" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    ),
})

const HomeBanners = dynamic(() => import('@/components/home/HomeBanners'), {
    ssr: false,
    loading: () => (
        <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4 aspect-[6/1] sm:aspect-[7/1] md:aspect-[8/1] lg:aspect-[8.35/1] w-full rounded-[20px] sm:rounded-[24px] md:rounded-[28px] border border-white/5 bg-[#07070a] shadow-[0_12px_40px_rgba(0,0,0,0.5)] skel" />
    ),
})

const AniflixExclusivesCarousel = dynamic(() => import('@/components/home/AniflixExclusivesCarousel'), {
    ssr: false,
    loading: () => (
        <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
             <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[240px] h-[360px] rounded-2xl skel" />
                ))}
            </div>
        </div>
        </div>
    ),
})

const SegmentedAnimeSection = dynamic(() => import('@/components/home/SegmentedAnimeSection'), {
    ssr: false,
    loading: () =>  <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="w-full aspect-[2/3] rounded-xl skel" />
                ))}
            </div>
        </div>,
})

const ContinueWatching = dynamic(() => import('@/components/home/ContinueWatching'), {
    ssr: false,
    loading: () =>  <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[180px] h-[280px] rounded-xl skel" />
                ))}
            </div>
        </div>,
})

const CommunityScheduleSection = dynamic(() => import('@/components/home/CommunityScheduleSection'), {
    ssr: false,
    loading: () =>  <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 9 }).map((_, i) => (
                    <div key={i} className="w-full h-[90px] rounded-xl skel" />
                ))}
            </div>
        </div>,
})

const MovieCards = dynamic(() => import('@/components/home/MovieCards'), {
    ssr: false,
    loading: () =>  <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[280px] h-[160px] rounded-xl skel" />
                ))}
            </div>
        </div>,
})

const RecentEpisodes = dynamic(() => import('@/components/home/RecentEpisodes'), {
    ssr: false,
    loading: () =>  <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[180px] h-[280px] rounded-xl skel" />
                ))}
            </div>
        </div>,
})

const BentoGrid = dynamic(() => import('@/components/home/BentoGrid'), {
    ssr: false,
    loading: () =>  <div className="w-full mt-4 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="w-full h-[300px] rounded-3xl skel" />
            ))}
        </div>,
})

const MobileContinueWatchingToast = dynamic(() => import('@/components/home/MobileContinueWatchingToast'), {
    ssr: false,
    loading: () => null,
})

const homeWideContainerClass = 'sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto'

function HomeSectionFrame({ id, className = '', children }) {
    return (
        <section id={id} className={['w-full', className].filter(Boolean).join(' ')}>
            {children}
        </section>
    );
}

function HomeContent({ hindiIds }) {
    const data = useHomeData();
    const settings = useStore(useSettings, (state) => state.settings);
    const layout = useMemo(() => normalizeHomeLayoutSettings(settings ?? {}), [settings]);
    const openHomeLayout = useHomeLayoutEditor((state) => state.open);
    const continueLayout = settings?.continueWatchingLayout || 'toast';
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
        latestEpisodes = [],
    } = data || {};

    const sectionOrder = layout.mode === 'custom' ? layout.order : HOME_SECTION_ORDER;
    const visibleSectionIds = sectionOrder.filter(
        (id) => layout.mode !== 'custom' || layout.hidden?.[id] !== true,
    );

    const homeSections = {
        'social-prompt': (
            <HomeSectionFrame id="social-prompt" className="perf-section scroll-mt-[88px]">
                <SocialPrompt />
            </HomeSectionFrame>
        ),
        hero: (
            <HomeSectionFrame id="hero" className="scroll-mt-[88px]">
                <Herosection data={heroSorted} hindiIds={hindiIds} />
            </HomeSectionFrame>
        ),
        'new-on-aniflix': (
            <HomeSectionFrame id="new-on-aniflix" className="perf-section scroll-mt-[88px]">
                <NewOnAniflix />
            </HomeSectionFrame>
        ),
        'home-banners': (
            <HomeSectionFrame id="home-banners" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="160px 0px"
                        fallback={
                            <div className="w-full aspect-[6/1] sm:aspect-[7/1] md:aspect-[8/1] lg:aspect-[8.35/1] rounded-[20px] sm:rounded-[24px] md:rounded-[28px] border border-white/5 bg-[#07070a] shadow-[0_12px_40px_rgba(0,0,0,0.5)] skel" />
                        }
                    >
                        <HomeBanners />
                    </DeferredSection>
                </div>
            </HomeSectionFrame>
        ),
        exclusives: (
            <HomeSectionFrame id="exclusives" className="perf-section scroll-mt-[88px]">
                <DeferredSection
                    rootMargin="160px 0px"
                    fallback={ <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[240px] h-[360px] rounded-2xl skel" />
                ))}
            </div>
        </div>}
                >
                    <AniflixExclusivesCarousel />
                </DeferredSection>
            </HomeSectionFrame>
        ),
        'continue-watching': (
            <HomeSectionFrame
                id="continue-watching"
                className={`${homeWideContainerClass} scroll-mt-[88px] ${showStackedOnMobile ? 'mt-6' : 'md:mt-6'}`}
            >
                <div className={`${showStackedOnMobile ? '' : 'hidden md:block'} perf-section`}>
                    <DeferredSection
                        rootMargin="180px 0px"
                        fallback={ <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[180px] h-[280px] rounded-xl skel" />
                ))}
            </div>
        </div>}
                    >
                        <ContinueWatching />
                    </DeferredSection>
                </div>
            </HomeSectionFrame>
        ),
        'explore-anime': (
            <HomeSectionFrame id="explore-anime" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="220px 0px"
                        fallback={ <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="w-full aspect-[2/3] rounded-xl skel" />
                ))}
            </div>
        </div>}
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
            </HomeSectionFrame>
        ),
        schedule: (
            <HomeSectionFrame id="schedule" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="220px 0px"
                        fallback={ <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 9 }).map((_, i) => (
                    <div key={i} className="w-full h-[90px] rounded-xl skel" />
                ))}
            </div>
        </div>}
                    >
                        <CommunityScheduleSection
                            genreData={genreStripData}
                            scheduleData={scheduleData}
                        />
                    </DeferredSection>
                </div>
            </HomeSectionFrame>
        ),
        movies: (
            <HomeSectionFrame id="movies" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="220px 0px"
                        fallback={ <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[280px] h-[160px] rounded-xl skel" />
                ))}
            </div>
        </div>}
                    >
                        <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
                    </DeferredSection>
                </div>
            </HomeSectionFrame>
        ),
        'recent-updates': (
            <HomeSectionFrame id="recent-updates" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="240px 0px"
                        fallback={ <div className="w-full mt-4 flex flex-col gap-4">
            <div className="h-6 w-48 rounded-md skel mb-2" />
            <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex-shrink-0 w-[180px] h-[280px] rounded-xl skel" />
                ))}
            </div>
        </div>}
                    >
                        <RecentEpisodes cardid="Recently Updated" data={latestEpisodes} hindiIds={hindiIds} />
                    </DeferredSection>
                </div>
            </HomeSectionFrame>
        ),
        'featured-grid': (
            <HomeSectionFrame id="featured-grid" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <DeferredSection
                        rootMargin="260px 0px"
                        fallback={ <div className="w-full mt-4 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="w-full h-[300px] rounded-3xl skel" />
            ))}
        </div>}
                    >
                        <BentoGrid
                            trending={heroSorted}
                            popular={popularSorted}
                            seasonal={seasonalSorted}
                            movies={moviesdata}
                            hindiIds={hindiIds}
                        />
                    </DeferredSection>
                </div>
            </HomeSectionFrame>
        ),
    };

    const renderedSections = visibleSectionIds.map((sectionId) => (
        <React.Fragment key={sectionId}>
            {homeSections[sectionId] || null}
        </React.Fragment>
    ));
    const showEmptyState = layout.mode === 'custom' && renderedSections.length === 0;

    return (
        <>
            {showEmptyState ? (
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-10 rounded-[28px] border border-white/8 bg-white/[0.04] px-6 py-8 text-center shadow-[0_22px_70px_rgba(0,0,0,0.22)]">
                    <p className="text-[20px] font-semibold tracking-[-0.03em] text-white">
                        All home sections are hidden
                    </p>
                    <p className="mx-auto mt-2 max-w-[42ch] text-[13px] leading-snug text-white/52">
                        Open Home Layout to bring sections back, or switch to Default mode to restore the curated home screen.
                    </p>
                    <button
                        type="button"
                        onClick={() => openHomeLayout('empty-state')}
                        className="mt-5 inline-flex items-center justify-center rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-[12px] font-semibold text-white/85 transition hover:bg-white/[0.1] hover:text-white"
                    >
                        Open Home Layout
                    </button>
                </div>
            ) : (
                renderedSections
            )}
            {showToastOnMobile && <MobileContinueWatchingToast />}
            <HomeLayoutEditor />
        </>
    );
}

export default function HomeClient({ initialData, hindiIds }) {
    useEffect(() => {
        return () => {
            useHomeLayoutEditor.getState().close();
        };
    }, []);

    useEffect(() => {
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
            <HomeContent hindiIds={hindiIds} />
        </HomePersistence>
    );
}
