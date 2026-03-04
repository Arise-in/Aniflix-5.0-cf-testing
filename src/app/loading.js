"use client"
import React from 'react'

export default function Loading() {
  return (
    <div className="fixed top-0 left-0 w-full h-1 z-[9999] pointer-events-none">
      <div className="h-full bg-primary animate-progress-loading shadow-[0_0_10px_rgb(var(--primary-color))]" />
    </div>
  )
}
