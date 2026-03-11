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

function HomeContent({ hindiIds, todayName }) {
    const data = useHomeData();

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
            <AniflixExclusivesCarousel />
            <div className='sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto flex flex-col md:gap-11 sm:gap-7 gap-5 mt-8'>
                <div>
                    <ContinueWatching />
                </div>
                <div>
                    <SegmentedAnimeSection
                        trending={heroSorted}
                        popular={popularSorted}
                        upcoming={upcomingSorted}
                        top100={top100Sorted}
                        seasonal={seasonalSorted}
                        hindiIds={hindiIds}
                    />
                </div>
                <div>
                    <CommunityScheduleSection
                        genreData={genreStripData}
                        scheduleData={scheduleData}
                        todayName={todayName}
                    />
                </div>
                <div id="movies">
                    <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
                </div>
                <div>
                    <RecentEpisodes cardid="Recently Updated" data={latestEpisodes} hindiIds={hindiIds} />
                </div>
                <div>
                    <BentoGrid trending={heroSorted} popular={popularSorted} seasonal={seasonalSorted} movies={moviesdata} hindiIds={hindiIds} />
                </div>
            </div>
            <MobileContinueWatchingToast />
        </>
    );
}

export default function HomeClient({ initialData, hindiIds, todayName }) {
    useEffect(() => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        const prevRoot = root.style.scrollBehavior;
        const prevBody = document.body.style.scrollBehavior;
        root.style.scrollBehavior = 'smooth';
        document.body.style.scrollBehavior = 'smooth';
        return () => {
            root.style.scrollBehavior = prevRoot;
            document.body.style.scrollBehavior = prevBody;
        };
    }, []);

    return (
        <HomePersistence initialData={initialData}>
            <HomeContent hindiIds={hindiIds} todayName={todayName} />
        </HomePersistence>
    );
}
