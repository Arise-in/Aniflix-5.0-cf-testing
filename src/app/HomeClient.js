"use client"

import React, { useEffect, useMemo } from 'react'
import HomePersistence, { useHomeData } from './HomePersistence'
import HomeLayoutEditor from '@/components/home/HomeLayoutEditor'
import Herosection from '@/components/home/Herosection'
import SocialPrompt from '@/components/SocialPrompt'
import { useHomeLayoutEditor, useSettings } from '@/lib/store'
import { HOME_SECTION_ORDER, normalizeHomeLayoutSettings } from '@/lib/homeLayout'
import { useStore } from 'zustand'

import NewOnAniflix from '@/components/home/NewOnAniflix'
import HomeBanners from '@/components/home/HomeBanners'
import AniflixExclusivesCarousel from '@/components/home/AniflixExclusivesCarousel'
import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import ContinueWatching from '@/components/home/ContinueWatching'
import CommunityScheduleSection from '@/components/home/CommunityScheduleSection'
import MovieCards from '@/components/home/MovieCards'
import RecentEpisodes from '@/components/home/RecentEpisodes'
import BentoGrid from '@/components/home/BentoGrid'
import MobileContinueWatchingToast from '@/components/home/MobileContinueWatchingToast'

const sectionShellClass = 'w-full rounded-[28px] border border-white/5 bg-white/[0.03] skel'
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
            <HomeSectionFrame id="home-banners" className={`${homeWideContainerClass} mt-2 mb-2 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <HomeBanners />
                </div>
            </HomeSectionFrame>
        ),
        exclusives: (
            <HomeSectionFrame id="exclusives" className="perf-section scroll-mt-[88px]">
                <AniflixExclusivesCarousel />
            </HomeSectionFrame>
        ),
        'continue-watching': (
            <HomeSectionFrame
                id="continue-watching"
                className={`${homeWideContainerClass} scroll-mt-[88px] ${showStackedOnMobile ? 'mt-6' : 'md:mt-6'}`}
            >
                <div className={`${showStackedOnMobile ? '' : 'hidden md:block'} perf-section`}>
                    <ContinueWatching />
                </div>
            </HomeSectionFrame>
        ),
        'explore-anime': (
            <HomeSectionFrame id="explore-anime" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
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
            </HomeSectionFrame>
        ),
        schedule: (
            <HomeSectionFrame id="schedule" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <CommunityScheduleSection
                        genreData={genreStripData}
                        scheduleData={scheduleData}
                    />
                </div>
            </HomeSectionFrame>
        ),
        movies: (
            <HomeSectionFrame id="movies" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
                </div>
            </HomeSectionFrame>
        ),
        'recent-updates': (
            <HomeSectionFrame id="recent-updates" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <RecentEpisodes cardid="Recently Updated" data={latestEpisodes} hindiIds={hindiIds} />
                </div>
            </HomeSectionFrame>
        ),
        'featured-grid': (
            <HomeSectionFrame id="featured-grid" className={`${homeWideContainerClass} mt-4 scroll-mt-[88px]`}>
                <div className="perf-section">
                    <BentoGrid
                        trending={heroSorted}
                        popular={popularSorted}
                        seasonal={seasonalSorted}
                        movies={moviesdata}
                        hindiIds={hindiIds}
                    />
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
