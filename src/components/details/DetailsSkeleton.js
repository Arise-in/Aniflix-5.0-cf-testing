import React from 'react';

const shimmer = `
  @keyframes shimmer {
    0% { background-position: -1000px 0; }
    100% { background-position: 1000px 0; }
  }
`;

const SkeletonBase = ({ className = '', style = {} }) => (
    <div 
        className={`bg-[#0d0d0d] overflow-hidden relative ${className}`}
        style={{
            backgroundImage: 'linear-gradient(90deg, #0d0d0d 0px, #222226 40px, #0d0d0d 80px)',
            backgroundSize: '1000px 100%',
            animation: 'shimmer 2s infinite linear',
            ...style
        }}
    >
        <style>{shimmer}</style>
    </div>
);

export function OverviewSkeleton() {
    return (
        <div className="mx-auto w-full max-w-[1400px] px-4 md:px-6 mt-6">
            {/* Tabs Skeleton */}
            <div className="flex gap-4 sm:gap-8 mb-6 border-b border-white/5 pb-2">
                <div className="relative pb-2">
                    <SkeletonBase className="h-4 w-20 rounded-md" />
                    <div className="absolute bottom-[-9px] left-0 right-0 h-[2px] bg-white/20 rounded-full" />
                </div>
                <SkeletonBase className="h-4 w-20 rounded-md opacity-40" />
                <SkeletonBase className="h-4 w-20 rounded-md opacity-40" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[7fr_3fr] gap-6 items-start">
                <div className="space-y-4">
                    {/* Top Bar Skeleton */}
                    <div className="bg-[#0d0d0d] rounded-xl p-3 flex justify-between items-center border border-white/5">
                         <div className="flex gap-2">
                            <SkeletonBase className="h-7 w-20 rounded-full opacity-60" />
                            <SkeletonBase className="h-7 w-32 rounded-full opacity-60" />
                         </div>
                         <SkeletonBase className="h-7 w-24 rounded-full opacity-40" />
                    </div>
                    
                    {/* Synopsis card skeleton */}
                    <div className="bg-[#0d0d0d] rounded-[16px] p-5 sm:p-6 space-y-4 shadow-[0_12px_30px_rgba(0,0,0,0.35)]">
                        <div className="flex items-center gap-2 mb-1">
                            <SkeletonBase className="h-4 w-24 rounded-md opacity-40" />
                        </div>
                        <div className="space-y-2.5">
                            <SkeletonBase className="h-3 w-full rounded-md opacity-70" />
                            <SkeletonBase className="h-3 w-full rounded-md opacity-70" />
                            <SkeletonBase className="h-3 w-[95%] rounded-md opacity-70" />
                            <SkeletonBase className="h-3 w-[80%] rounded-md opacity-70" />
                        </div>
                    </div>
                </div>

                {/* Sidebar skeleton */}
                <div className="bg-[#0d0d0d] rounded-[16px] p-4 sm:p-5 space-y-5 shadow-[0_12px_30px_rgba(0,0,0,0.35)] self-start w-full">
                    {[1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="space-y-3">
                            <div className="flex items-center gap-2">
                                <SkeletonBase className="h-3 w-20 rounded-md opacity-30" />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {[1, 2, 3].map((j) => (
                                    <SkeletonBase key={j} className="h-6 w-16 rounded-full opacity-50" />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export function EpisodeSectionSkeleton() {
    return (
        <div className="mx-auto w-full max-w-[1400px] px-4 md:px-6 mt-12">
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                    <div className="w-1.5 h-7 bg-white/10 rounded-full" />
                    <SkeletonBase className="h-7 w-32 rounded-md" />
                </div>
                <div className="flex gap-4">
                    <SkeletonBase className="h-10 w-10 rounded-xl opacity-40" />
                    <SkeletonBase className="h-10 w-10 rounded-xl opacity-40" />
                    <SkeletonBase className="h-10 w-10 rounded-xl opacity-40" />
                </div>
            </div>
            
            <div className="grid grid-cols-1 gap-4">
                {[1, 2, 3].map((i) => (
                    <div key={i} className="flex gap-5 p-4 bg-[#0d0d0d] rounded-[22px] border border-white/5">
                        <SkeletonBase className="w-40 sm:w-60 aspect-video rounded-xl flex-shrink-0" />
                        <div className="flex-1 space-y-4 py-2">
                            <div className="flex justify-between">
                                <SkeletonBase className="h-3 w-16 rounded-md opacity-40" />
                                <SkeletonBase className="h-3 w-12 rounded-md opacity-20" />
                            </div>
                            <SkeletonBase className="h-5 w-[70%] rounded-md" />
                            <div className="hidden sm:space-y-2.5 sm:block">
                                <SkeletonBase className="h-3 w-full rounded-md opacity-30" />
                                <SkeletonBase className="h-3 w-[85%] rounded-md opacity-30" />
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function RecommendationSkeleton() {
    return (
        <div className="mx-auto w-full max-w-[1400px] px-4 md:px-6 mt-16 pb-16">
            <div className="flex items-center gap-3 mb-8">
                <div className="w-1.5 h-7 bg-white/10 rounded-full" />
                <SkeletonBase className="h-7 w-56 rounded-md" />
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="space-y-4">
                        <SkeletonBase className="w-full aspect-[2/3] rounded-[24px]" />
                        <div className="space-y-2 px-1">
                            <SkeletonBase className="h-4 w-full rounded-md" />
                            <SkeletonBase className="h-3 w-2/3 rounded-md opacity-40" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
