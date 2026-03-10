"use client"

import React from 'react'
import HomePersistence, { useHomeData } from './HomePersistence'
import Herosection from '@/components/home/Herosection'
import AniflixExclusivesCarousel from '@/components/home/AniflixExclusivesCarousel'
import SegmentedAnimeSection from '@/components/home/SegmentedAnimeSection'
import ContinueWatching from '@/components/home/ContinueWatching'
import SocialPrompt from '@/components/SocialPrompt'
import BrowseGenresStrip from '@/components/home/BrowseGenresStrip'
import { LatestComments } from '@/components/home/LatestComments'
import MovieCards from '@/components/home/MovieCards'
import EstimatedSchedule from '@/components/home/EstimatedSchedule'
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

    const initialSchedule = {
        data: {
            scheduledAnimes: scheduleData || []
        }
    };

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
                    <BrowseGenresStrip data={genreStripData} />
                </div>
                <div>
                    <LatestComments />
                </div>
                <div id="movies">
                    <MovieCards cardid="Movies" data={moviesdata} hindiIds={hindiIds} />
                </div>
                <div id="schedule">
                    <EstimatedSchedule initialData={initialSchedule.data.scheduledAnimes} initialActiveTab={todayName} />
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
    return (
        <HomePersistence initialData={initialData}>
            <HomeContent hindiIds={hindiIds} todayName={todayName} />
        </HomePersistence>
    );
}
