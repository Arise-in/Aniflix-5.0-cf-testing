"use client"
import React from 'react'

export default function Loading() {
    return (
        <div className="w-full">
            <div className="fixed top-0 left-0 w-full h-[3px] z-[9999] pointer-events-none overflow-hidden bg-white/10">
                <div
                    className="h-full bg-primary"
                    style={{
                        background: 'rgb(var(--primary-color))',
                        boxShadow: '0 0 10px rgb(var(--primary-color))',
                        animation: 'arise-loading-bar 1.4s ease-in-out infinite',
                    }}
                />
            </div>
        </div>
    )
}
