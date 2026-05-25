import React from 'react'

export default function HomeLoading() {
    return (
        <div className="w-full flex flex-col bg-[#050508]" style={{ minHeight: 'calc(100vh - 70px)' }}>
            <div className="flex-1 px-4 md:px-8 lg:px-12 pt-8 pb-12 space-y-12 mt-[70px]">

                {/* 1. Spotlight Hero Banner Placeholder */}
                <div className="w-full rounded-[32px] bg-white/[0.02] animate-pulse relative overflow-hidden" style={{ height: 'clamp(220px, 45vw, 560px)' }}>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    <div className="absolute bottom-10 left-8 right-8 space-y-4">
                        <div className="h-4.5 w-32 rounded bg-white/20" />
                        <div className="h-9 w-2/3 md:w-1/3 rounded bg-white/25" />
                        <div className="h-4 w-11/12 md:w-1/2 rounded bg-white/10" />
                        <div className="flex gap-3 pt-2">
                            <div className="h-10 w-28 rounded-full bg-white/15" />
                            <div className="h-10 w-28 rounded-full bg-white/10" />
                        </div>
                    </div>
                </div>

                {/* 2. Horizontal Cards Row (New On Aniflix / Continue Watching) */}
                <div className="space-y-4">
                    <div className="h-6 w-48 rounded bg-white/15 animate-pulse" />
                    <div className="flex gap-4 overflow-hidden">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div 
                                key={i} 
                                className="flex-shrink-0 w-[240px] sm:w-[280px] aspect-video rounded-2xl bg-white/[0.02] animate-pulse overflow-hidden relative"
                            >
                                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                                <div className="absolute bottom-4 left-4 right-4 space-y-2">
                                    <div className="h-4 w-3/4 rounded bg-white/20" />
                                    <div className="h-3 w-1/2 rounded bg-white/10" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 3. Vertical Cards Row (Trending / Popular) */}
                <div className="space-y-4">
                    <div className="h-6 w-40 rounded bg-white/15 animate-pulse" />
                    <div className="flex gap-4 overflow-hidden">
                        {Array.from({ length: 8 }).map((_, i) => (
                            <div 
                                key={i} 
                                className="flex-shrink-0 w-[110px] sm:w-[140px] lg:w-[155px]"
                            >
                                <div className="relative aspect-[1/1.5] w-full rounded-2xl bg-white/[0.02] animate-pulse overflow-hidden" />
                                <div className="mt-3 space-y-2">
                                    <div className="h-4 w-11/12 rounded bg-white/15" />
                                    <div className="h-3 w-2/3 rounded bg-white/10" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 4. Landscape Cards Row (Movies / Recents) */}
                <div className="space-y-4">
                    <div className="h-6 w-36 rounded bg-white/15 animate-pulse" />
                    <div className="flex gap-4 overflow-hidden">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div 
                                key={i} 
                                className="flex-shrink-0 w-[200px] sm:w-[240px] lg:w-[280px]"
                            >
                                <div className="relative aspect-[1.8/1] w-full rounded-2xl bg-white/[0.02] animate-pulse overflow-hidden" />
                                <div className="mt-3 space-y-2">
                                    <div className="h-4.5 w-11/12 rounded bg-white/15" />
                                    <div className="h-3.5 w-2/3 rounded bg-white/10" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

            </div>
        </div>
    )
}
