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

// Borderless shimmer loading skeletons
const NewOnAniflixLoading = () => (
    <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-7 overflow-hidden pb-7">
        <div className="mb-4 flex flex-col px-2 sm:px-4">
            <div className="h-3 w-20 rounded bg-white/10 animate-pulse mb-2" />
            <div className="h-7 w-48 rounded bg-white/15 animate-pulse" />
        </div>
        <div className="flex gap-4 overflow-x-auto scrollbar-hide">
            {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="w-[min(78vw,360px)] flex-none sm:w-[330px] lg:w-[350px] xl:w-[370px]">
                    <div className="relative aspect-[1.94/1] w-full rounded-[22px] bg-[#121214] animate-pulse overflow-hidden">
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute top-4 right-4 h-6 w-20 rounded-full bg-white/10" />
                        <div className="absolute bottom-5 left-5 right-5 space-y-2">
                            <div className="h-4 w-32 rounded bg-white/20" />
                            <div className="h-5 w-3/4 rounded bg-white/15" />
                            <div className="h-3.5 w-1/2 rounded bg-white/10" />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    </div>
);

const AniflixExclusivesCarouselLoading = () => (
    <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4 py-12">
        <div className="mb-8 flex flex-col px-4">
            <div className="h-7 w-60 rounded bg-white/15 animate-pulse mb-2" />
            <div className="h-3 w-80 rounded bg-white/10 animate-pulse" />
        </div>
        <div className="relative flex h-[480px] w-full items-center justify-center overflow-hidden">
            <div className="absolute left-[5%] h-[380px] w-[240px] rounded-[24px] bg-[#121214] opacity-40 scale-90 hidden lg:block" />
            <div className="absolute left-[15%] h-[420px] w-[260px] rounded-[24px] bg-[#121214] opacity-70 scale-95 hidden md:block" />
            
            <div className="relative h-[480px] w-[320px] rounded-[32px] bg-[#141416] animate-pulse overflow-hidden shadow-2xl">
                <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0f] via-transparent to-transparent" />
                <div className="absolute bottom-8 left-6 right-6 space-y-3.5">
                    <div className="h-4 w-28 rounded bg-white/20" />
                    <div className="h-7 w-3/4 rounded bg-white/25" />
                    <div className="h-3.5 w-1/2 rounded bg-white/15" />
                    <div className="flex gap-2 pt-2">
                        <div className="h-8 w-24 rounded bg-white/10" />
                        <div className="h-8 w-24 rounded bg-white/10" />
                    </div>
                </div>
            </div>

            <div className="absolute right-[15%] h-[420px] w-[260px] rounded-[24px] bg-[#121214] opacity-70 scale-95 hidden md:block" />
            <div className="absolute right-[5%] h-[380px] w-[240px] rounded-[24px] bg-[#121214] opacity-40 scale-90 hidden lg:block" />
        </div>
    </div>
);

const SegmentedAnimeSectionLoading = () => (
    <div className="w-full mt-4">
        <div className="flex items-center justify-between px-1 mb-6">
            <div className="h-7 w-40 rounded bg-white/15 animate-pulse" />
        </div>
        <div className="flex gap-2 overflow-x-auto scrollbar-hide py-1 mb-6 border-b border-white/[0.03] pb-3">
            {['Trending', 'All Time Popular', 'Top Rated', 'Upcoming'].map((tab, idx) => (
                <div key={idx} className="h-10 w-24 rounded-full bg-white/10 animate-pulse flex-none" />
            ))}
        </div>
        <div className="flex gap-4 overflow-x-auto scrollbar-hide py-2">
            {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="w-[120px] sm:w-[150px] lg:w-[160px] flex-none">
                    <div className="relative aspect-[1/1.5] w-full rounded-2xl bg-[#121214] animate-pulse overflow-hidden" />
                    <div className="mt-3 space-y-2">
                        <div className="h-4.5 w-11/12 rounded bg-white/15 animate-pulse" />
                        <div className="h-3.5 w-7/12 rounded bg-white/10 animate-pulse" />
                    </div>
                </div>
            ))}
        </div>
    </div>
);

const ContinueWatchingLoading = () => (
    <div className="w-full flex flex-col mb-6 md:mb-5">
        <div className="mb-4 flex px-4 justify-between items-center">
            <div className="h-7 w-48 rounded bg-white/15 animate-pulse" />
        </div>
        <div className="flex gap-5 overflow-x-auto scrollbar-hide pl-3 xl:pl-0">
            {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="w-[280px] sm:w-[320px] md:w-[360px] flex-none">
                    <div className="relative aspect-video w-full rounded-2xl bg-[#121214] animate-pulse overflow-hidden">
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="h-12 w-12 rounded-full bg-white/10" />
                        </div>
                        <div className="absolute bottom-5 left-5 right-5 space-y-2">
                            <div className="h-4.5 w-2/3 rounded bg-white/20" />
                            <div className="flex gap-2">
                                <div className="h-3 w-10 rounded bg-white/10" />
                                <div className="h-3 w-16 rounded bg-white/15" />
                            </div>
                        </div>
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20" />
                    </div>
                </div>
            ))}
        </div>
    </div>
);

const CommunityScheduleSectionLoading = () => (
    <div className="w-full mt-4">
        <div className="flex items-center justify-between px-1 mb-6 flex-wrap gap-3">
            <div className="h-7 w-48 rounded bg-white/15 animate-pulse" />
            <div className="flex gap-2">
                <div className="h-9 w-28 rounded-full bg-white/10" />
                <div className="h-9 w-28 rounded-full bg-white/10" />
            </div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide py-1 mb-6 border-b border-white/[0.03] pb-3">
            {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day) => (
                <div key={day} className="h-9 w-14 rounded-full bg-white/10 animate-pulse flex-none" />
            ))}
        </div>
        <div className="grid gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex gap-4 p-3 rounded-2xl bg-[#121214] animate-pulse">
                    <div className="h-16 w-12 rounded-lg bg-white/10 flex-none" />
                    <div className="flex-1 flex flex-col justify-between py-1">
                        <div className="flex justify-between items-start gap-4">
                            <div className="h-4 w-1/2 rounded bg-white/20" />
                            <div className="h-4 w-16 rounded bg-white/15" />
                        </div>
                        <div className="h-3.5 w-20 rounded bg-white/10" />
                    </div>
                </div>
            ))}
        </div>
    </div>
);

const MovieCardsLoading = () => (
    <div className="w-full mt-4">
        <div className="mb-4 flex flex-col px-4">
            <div className="h-7 w-40 rounded bg-white/15 animate-pulse" />
        </div>
        <div className="flex gap-4 overflow-x-auto scrollbar-hide">
            {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="w-[280px] sm:w-[320px] lg:w-[350px] flex-none">
                    <div className="relative aspect-[2.35/1] w-full rounded-2xl bg-[#121214] animate-pulse overflow-hidden">
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute bottom-4 left-4 right-4 space-y-2">
                            <div className="h-4.5 w-10/12 rounded bg-white/20 animate-pulse" />
                            <div className="h-3.5 w-1/2 rounded bg-white/10 animate-pulse" />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    </div>
);

const RecentEpisodesLoading = () => (
    <div className="w-full mt-4">
        <div className="mb-4 flex flex-col px-4">
            <div className="h-7 w-48 rounded bg-white/15 animate-pulse" />
        </div>
        <div className="flex gap-4 overflow-x-auto scrollbar-hide">
            {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="w-[220px] sm:w-[260px] lg:w-[280px] flex-none">
                    <div className="relative aspect-[1.8/1] w-full rounded-2xl bg-[#121214] animate-pulse overflow-hidden">
                        <div className="absolute top-3 right-3 h-5.5 w-16 rounded bg-black/60 backdrop-blur-md" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                        <div className="absolute bottom-4 left-4 right-4 space-y-2">
                            <div className="h-4.5 w-10/12 rounded bg-white/20 animate-pulse" />
                            <div className="h-3.5 w-1/2 rounded bg-white/10 animate-pulse" />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    </div>
);

const BentoGridLoading = () => (
    <div className="w-full px-4 py-6">
        <div className="flex items-center justify-between mb-6">
            <div className="h-7 w-32 rounded bg-white/15 animate-pulse" />
            <div className="h-4 w-24 rounded bg-white/10 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 md:grid-rows-3 gap-4 h-auto md:h-[900px]">
            <div className="md:col-span-2 md:row-span-2 col-span-1 row-span-1 h-[300px] md:h-full rounded-3xl bg-[#121214] animate-pulse overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                <div className="absolute bottom-6 left-6 right-6 space-y-3">
                    <div className="h-4.5 w-24 rounded bg-white/20" />
                    <div className="h-8 w-2/3 rounded bg-white/25" />
                    <div className="h-3.5 w-11/12 rounded bg-white/10" />
                </div>
            </div>
            <div className="md:col-span-1 md:row-span-3 col-span-1 row-span-1 h-[400px] md:h-full rounded-3xl bg-[#121214] animate-pulse overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                <div className="absolute bottom-6 left-6 right-6 space-y-3">
                    <div className="h-4.5 w-20 rounded bg-white/20" />
                    <div className="h-6 w-3/4 rounded bg-white/25" />
                </div>
            </div>
            <div className="md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full rounded-3xl bg-[#121214] animate-pulse overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 space-y-2">
                    <div className="h-4 w-16 rounded bg-white/20" />
                    <div className="h-5 w-5/6 rounded bg-white/25" />
                </div>
            </div>
            <div className="md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full rounded-3xl bg-[#121214] animate-pulse overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 space-y-2">
                    <div className="h-4 w-16 rounded bg-white/20" />
                    <div className="h-5 w-5/6 rounded bg-white/25" />
                </div>
            </div>
            <div className="md:col-span-2 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full rounded-3xl bg-[#121214] animate-pulse overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 space-y-2">
                    <div className="h-4.5 w-20 rounded bg-white/20" />
                    <div className="h-6 w-1/2 rounded bg-white/25" />
                </div>
            </div>
            <div className="md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full rounded-3xl bg-[#121214] animate-pulse overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 space-y-2">
                    <div className="h-4 w-16 rounded bg-white/20" />
                    <div className="h-5 w-5/6 rounded bg-white/25" />
                </div>
            </div>
        </div>
    </div>
);

const sectionShellClass = 'w-full rounded-[28px] border border-white/5 bg-white/[0.03] skel'

const NewOnAniflix = dynamic(() => import('@/components/home/NewOnAniflix'), {
    loading: () => <NewOnAniflixLoading />,
})

const AniflixExclusivesCarousel = dynamic(() => import('@/components/home/AniflixExclusivesCarousel'), {
    ssr: false,
    loading: () => <AniflixExclusivesCarouselLoading />,
})

const SegmentedAnimeSection = dynamic(() => import('@/components/home/SegmentedAnimeSection'), {
    ssr: false,
    loading: () => <SegmentedAnimeSectionLoading />,
})

const ContinueWatching = dynamic(() => import('@/components/home/ContinueWatching'), {
    ssr: false,
    loading: () => <ContinueWatchingLoading />,
})

const CommunityScheduleSection = dynamic(() => import('@/components/home/CommunityScheduleSection'), {
    ssr: false,
    loading: () => <CommunityScheduleSectionLoading />,
})

const MovieCards = dynamic(() => import('@/components/home/MovieCards'), {
    ssr: false,
    loading: () => <MovieCardsLoading />,
})

const RecentEpisodes = dynamic(() => import('@/components/home/RecentEpisodes'), {
    ssr: false,
    loading: () => <RecentEpisodesLoading />,
})

const BentoGrid = dynamic(() => import('@/components/home/BentoGrid'), {
    ssr: false,
    loading: () => <BentoGridLoading />,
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
        exclusives: (
            <HomeSectionFrame id="exclusives" className="perf-section scroll-mt-[88px]">
                <DeferredSection
                    rootMargin="160px 0px"
                    fallback={<AniflixExclusivesCarouselLoading />}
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
                        fallback={<ContinueWatchingLoading />}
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
                        fallback={<SegmentedAnimeSectionLoading />}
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
                        fallback={<CommunityScheduleSectionLoading />}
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
                        fallback={<MovieCardsLoading />}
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
                        fallback={<RecentEpisodesLoading />}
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
                        fallback={<BentoGridLoading />}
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
            <HomeContent hindiIds={hindiIds} />
        </HomePersistence>
    );
}
