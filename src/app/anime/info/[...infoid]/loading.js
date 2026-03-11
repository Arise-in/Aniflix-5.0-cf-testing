"use client"
import React from 'react'

export default function InfoLoading() {
    return (
        <div className="w-full min-h-screen bg-background">
            {/* Top Banner Skeleton */}
            <div className="relative w-full h-[350px] md:h-[450px] lg:h-[500px] overflow-hidden bg-[#0d0d0d]">
                <div className="absolute inset-0 skel rounded-none opacity-40" />
                <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
            </div>

            {/* Content Area */}
            <div className="max-w-[1400px] mx-auto px-4 md:px-6 lg:px-8 -mt-32 md:-mt-40 lg:-mt-48 relative z-10">
                <div className="flex flex-col md:flex-row gap-6 md:gap-10">
                    {/* Poster Skeleton */}
                    <div className="flex-shrink-0 mx-auto md:mx-0">
                        <div className="skel w-[180px] h-[260px] md:w-[220px] md:h-[320px] lg:w-[240px] lg:h-[350px] rounded-xl shadow-2xl border border-white/5" />
                    </div>

                    {/* Info Text Skeleton */}
                    <div className="flex-1 space-y-4 pt-4 md:pt-12">
                        <div className="skel h-10 w-3/4 md:w-1/2 rounded-lg" />
                        <div className="skel h-6 w-1/2 md:w-1/3 rounded-md opacity-60" />

                        <div className="flex items-center gap-4 pt-2">
                            <div className="skel h-5 w-24 rounded-full" />
                            <div className="skel h-5 w-16 rounded-full" />
                            <div className="skel h-5 w-20 rounded-full" />
                        </div>

                        <div className="flex flex-wrap gap-3 pt-4">
                            <div className="skel h-11 w-32 rounded-xl" />
                            <div className="skel h-11 w-32 rounded-xl" />
                            <div className="skel h-11 w-11 rounded-xl" />
                        </div>
                    </div>
                </div>

                {/* Tabs / Bottom Content Skeleton */}
                <div className="mt-12 space-y-8">
                    <div className="flex items-center gap-6 border-b border-white/5 pb-1">
                        <div className="skel h-8 w-20 rounded-t-md" />
                        <div className="skel h-8 w-20 rounded-t-md opacity-40" />
                        <div className="skel h-8 w-20 rounded-t-md opacity-40" />
                        <div className="skel h-8 w-20 rounded-t-md opacity-40" />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
                        <div className="lg:col-span-2 space-y-6">
                            <div className="space-y-3">
                                <div className="skel h-4 w-32 rounded" />
                                <div className="space-y-2">
                                    <div className="skel h-3 w-full rounded" />
                                    <div className="skel h-3 w-full rounded" />
                                    <div className="skel h-3 w-5/6 rounded" />
                                    <div className="skel h-3 w-4/6 rounded" />
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="skel h-5 w-40 rounded" />
                                <div className="flex gap-4 overflow-hidden">
                                    {Array.from({ length: 6 }).map((_, i) => (
                                        <div key={i} className="skel flex-shrink-0 w-24 h-32 rounded-lg" />
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="skel h-[200px] w-full rounded-xl" />
                            <div className="skel h-[150px] w-full rounded-xl" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
