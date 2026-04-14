"use client"
import React from 'react'

export default function HomeLoading() {
    return (
        <div className="w-full flex flex-col" style={{ minHeight: 'calc(100vh - 70px)' }}>
            {/* Main content skeleton - Home Page specific */}
            <div className="flex-1 px-4 md:px-8 lg:px-12 pt-8 pb-12 space-y-10 mt-[70px]">

                {/* Hero / spotlight skeleton */}
                <div className="skel w-full rounded-xl" style={{ height: 'clamp(180px, 35vw, 420px)' }} />

                {/* Section 1 */}
                <div className="space-y-4">
                    <div className="skel h-6 w-40 rounded-md" />
                    <div className="flex gap-3 overflow-hidden">
                        {Array.from({ length: 7 }).map((_, i) => (
                            <div key={i} className="skel flex-shrink-0 rounded-xl" style={{ width: 'clamp(100px, 12vw, 155px)', height: 'clamp(140px, 17vw, 215px)' }} />
                        ))}
                    </div>
                </div>

                {/* Section 2 */}
                <div className="space-y-4">
                    <div className="skel h-6 w-52 rounded-md" />
                    <div className="flex gap-3 overflow-hidden">
                        {Array.from({ length: 7 }).map((_, i) => (
                            <div key={i} className="skel flex-shrink-0 rounded-xl" style={{ width: 'clamp(100px, 12vw, 155px)', height: 'clamp(140px, 17vw, 215px)' }} />
                        ))}
                    </div>
                </div>

                {/* Section 3 — wider cards (movies/trending) */}
                <div className="space-y-4">
                    <div className="skel h-6 w-36 rounded-md" />
                    <div className="flex gap-3 overflow-hidden">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <div key={i} className="skel flex-shrink-0 rounded-xl" style={{ width: 'clamp(160px, 18vw, 230px)', height: 'clamp(90px, 10vw, 130px)' }} />
                        ))}
                    </div>
                </div>

            </div>
        </div>
    )
}
