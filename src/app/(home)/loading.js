import React from 'react'

export default function HomeLoading() {
    return (
        <div className="w-full flex flex-col min-h-screen">
            {/* 1. Hero Section Skeleton */}
            <div className="relative w-full h-[clamp(380px,50vw,780px)] bg-[#0c0c10] overflow-hidden flex items-end pb-20">
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent z-10" />
                <div className="absolute inset-0 skel z-0" />
                <div className="relative z-20 w-full max-w-[90%] mx-auto px-4 md:px-8">
                    <div className="h-12 w-[45%] rounded-lg skel mb-4" />
                    <div className="flex gap-4 mb-6">
                        <div className="h-5 w-20 rounded skel" />
                        <div className="h-5 w-24 rounded skel" />
                        <div className="h-5 w-28 rounded skel" />
                    </div>
                    <div className="space-y-2 mb-8 w-full max-w-[650px]">
                        <div className="h-4 w-full rounded skel" />
                        <div className="h-4 w-[90%] rounded skel" />
                        <div className="h-4 w-[60%] rounded skel" />
                    </div>
                    <div className="flex gap-4">
                        <div className="h-11 w-32 rounded-full skel" />
                        <div className="h-11 w-11 rounded-full skel" />
                    </div>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="w-full space-y-10 py-8">
                
                {/* 2. New On Aniflix Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto overflow-hidden">
                    <div className="mb-6 flex items-center gap-3 px-4 md:px-0">
                        <div className="h-8 w-[6px] rounded-full skel" />
                        <div className="h-7 w-48 rounded-md skel" />
                    </div>
                    <div className="flex gap-4 px-4 md:px-0 overflow-x-auto scrollbar-hide">
                        {Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`w-[min(78vw,360px)] flex-none sm:w-[330px] lg:w-[350px] xl:w-[370px] ${displayClass}`}>
                                    <div className="overflow-hidden rounded-[22px] bg-white/[0.02] shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
                                        <div className="relative aspect-[1.94/1] w-full skel" />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* 3. Promo Banners Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4 px-4 md:px-0">
                    <div className="aspect-[6/1] sm:aspect-[7/1] md:aspect-[8/1] lg:aspect-[8.35/1] w-full rounded-[20px] sm:rounded-[24px] md:rounded-[28px] border border-white/5 bg-[#07070a] shadow-[0_12px_40px_rgba(0,0,0,0.5)] skel" />
                </div>

                {/* 4. Aniflix Exclusives Carousel Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
                    <div className="mb-6 flex items-center gap-3 px-4 md:px-0">
                        <div className="h-8 w-[6px] rounded-full skel" />
                        <div className="h-7 w-48 rounded-md skel" />
                    </div>
                    <div className="flex gap-4 px-4 md:px-0 overflow-hidden">
                        {Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`flex-shrink-0 w-[240px] h-[360px] rounded-2xl skel ${displayClass}`} />
                            );
                        })}
                    </div>
                </div>

                {/* 5. Continue Watching Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-6">
                    <div className="mb-6 flex items-center gap-3 px-4 md:px-0">
                        <div className="h-8 w-[6px] rounded-full skel" />
                        <div className="h-7 w-48 rounded-md skel" />
                    </div>
                    <div className="flex gap-4 px-4 md:px-0 overflow-hidden">
                        {Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`flex-shrink-0 w-[280px] sm:w-[320px] md:w-[360px] aspect-video rounded-xl skel ${displayClass}`} />
                            );
                        })}
                    </div>
                </div>

                {/* 6. Explore Anime Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
                    <div className="flex items-center justify-between px-4 md:px-0 mb-6 flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                            <div className="h-8 w-[6px] rounded-full skel" />
                            <div className="h-7 w-48 rounded-md skel" />
                        </div>
                        {/* Segmented controls skeleton */}
                        <div className="flex gap-2">
                            <div className="h-10 w-24 rounded-full skel" />
                            <div className="h-10 w-24 rounded-full skel" />
                            <div className="h-10 w-24 rounded-full skel" />
                        </div>
                    </div>
                    <div className="grid grid-cols-3 md:grid-cols-6 lg:grid-cols-8 gap-4 px-4 md:px-0">
                        {Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`w-full aspect-[2/3] rounded-xl skel ${displayClass}`} />
                            );
                        })}
                    </div>
                </div>

                {/* 7. Schedule Section Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
                    <div className="flex items-center justify-between px-4 md:px-0 mb-6 flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                            <div className="h-8 w-[6px] rounded-full skel" />
                            <div className="h-7 w-48 rounded-md skel" />
                        </div>
                        {/* Tabs */}
                        <div className="flex gap-2">
                            <div className="h-10 w-32 rounded-full skel" />
                            <div className="h-10 w-32 rounded-full skel" />
                        </div>
                    </div>
                    {/* Airing Schedule subtabs skeleton */}
                    <div className="flex gap-1 mb-6 border-b border-white/5 pb-3 overflow-x-auto scrollbar-hide px-4 md:px-0">
                        {Array.from({ length: 7 }).map((_, index) => (
                            <div key={index} className="h-10 flex-1 min-w-[60px] rounded skel" />
                        ))}
                    </div>
                    {/* List Skeletons */}
                    <div className="space-y-3 px-4 md:px-0">
                        {Array.from({ length: 6 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 5) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`h-[100px] w-full rounded-2xl skel ${displayClass}`} />
                            );
                        })}
                    </div>
                </div>

                {/* 8. Movies Section Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
                    <div className="mb-6 flex items-center gap-3 px-4 md:px-0">
                        <div className="h-8 w-[6px] rounded-full skel" />
                        <div className="h-7 w-32 rounded-md skel" />
                    </div>
                    <div className="flex gap-4 px-4 md:px-0 overflow-hidden">
                        {Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`flex-shrink-0 w-[240px] h-[360px] rounded-2xl skel ${displayClass}`} />
                            );
                        })}
                    </div>
                </div>

                {/* 9. Recently Updated Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4">
                    <div className="mb-6 flex items-center gap-3 px-4 md:px-0">
                        <div className="h-8 w-[6px] rounded-full skel" />
                        <div className="h-7 w-48 rounded-md skel" />
                    </div>
                    <div className="flex gap-4 px-4 md:px-0 overflow-hidden">
                        {Array.from({ length: 8 }).map((_, index) => {
                            let displayClass = "";
                            if (index >= 6) displayClass = "hidden lg:block";
                            else if (index >= 3) displayClass = "hidden md:block";
                            return (
                                <div key={index} className={`flex-shrink-0 w-[240px] h-[360px] rounded-2xl skel ${displayClass}`} />
                            );
                        })}
                    </div>
                </div>

                {/* 10. Featured Grid (BentoGrid) Skeleton */}
                <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-4 px-4 md:px-0">
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                            <div className="h-8 w-[6px] rounded-full skel" />
                            <div className="h-7 w-32 rounded-md skel" />
                        </div>
                        <div className="h-5 w-24 rounded skel" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 md:grid-rows-3 gap-4 h-auto md:h-[900px]">
                        {[
                            'md:col-span-2 md:row-span-2 col-span-1 row-span-1 h-[300px] md:h-full',
                            'md:col-span-1 md:row-span-3 col-span-1 row-span-1 h-[400px] md:h-full',
                            'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
                            'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
                            'md:col-span-2 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
                            'md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full',
                        ].map((className, index) => (
                            <div key={index} className={`rounded-3xl bg-white/[0.03] skel ${className}`} />
                        ))}
                    </div>
                </div>

            </div>
        </div>
    )
}
