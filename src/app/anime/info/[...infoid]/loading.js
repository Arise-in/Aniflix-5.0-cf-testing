"use client"
import React from 'react'
import topStyles from '@/styles/AnimeDetailsTop.module.css'
import bottomStyles from '@/styles/AnimeDetailsBottom.module.css'

export default function InfoLoading() {
    return (
        <div className="w-full min-h-screen bg-background">
            <div className="h-[500px]">
                <div className={topStyles.detailsbanner}>
                    <div className={topStyles.detailsbgimage}>
                        <div className="absolute inset-0 skel rounded-none opacity-40" />
                    </div>
                    <div className={topStyles.gradientOverlay}></div>
                    <div className={topStyles.detailsinfo}>
                        <div className={topStyles.detailsimgcon}>
                            <div className="skel w-full h-full rounded-xl border border-white/5" />
                        </div>
                        <div className={topStyles.detailstitle}>
                            <div className="skel h-9 w-[420px] max-w-full rounded-md" />
                            <div className="skel h-5 w-[260px] max-w-[70%] rounded-md mt-2 opacity-60" />
                            <div className="flex items-center gap-3 mt-3">
                                <div className="skel h-5 w-20 rounded-full" />
                                <div className="skel h-5 w-16 rounded-full" />
                                <div className="skel h-5 w-24 rounded-full" />
                            </div>
                            <div className="flex flex-wrap gap-3 mt-4">
                                <div className="skel h-10 w-28 rounded-xl" />
                                <div className="skel h-10 w-28 rounded-xl" />
                                <div className="skel h-10 w-10 rounded-xl" />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className={bottomStyles.detailstabs}>
                <div className={bottomStyles.tabHeader}>
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className={bottomStyles.tabItem}>
                            <div className="skel h-6 w-20 rounded-md" />
                        </div>
                    ))}
                </div>

                <div className={bottomStyles.detailscard}>
                    <div className={bottomStyles.card1}>
                        <div className="space-y-3">
                            <div className="skel h-4 w-32 rounded" />
                            <div className="skel h-3 w-full rounded" />
                            <div className="skel h-3 w-5/6 rounded" />
                            <div className="skel h-3 w-4/6 rounded" />
                            <div className="skel h-3 w-3/4 rounded" />
                        </div>
                    </div>
                    <div className={bottomStyles.card2}>
                        <div className="space-y-3">
                            <div className="skel h-4 w-28 rounded" />
                            <div className="skel h-3 w-5/6 rounded" />
                            <div className="skel h-3 w-2/3 rounded" />
                            <div className="skel h-3 w-3/4 rounded" />
                            <div className="skel h-3 w-1/2 rounded" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
