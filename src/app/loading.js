import React from 'react'

export default function Loading() {
  return (
    <div className="w-full h-full min-h-screen bg-background flex flex-col gap-8 animate-pulse">
      {/* Hero Skeleton */}
      <div className="w-full h-[70vh] bg-white/5 rounded-b-[2rem]" />
      
      <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto w-full flex flex-col gap-10">
        {/* Row 1 */}
        <div className="flex flex-col gap-4">
          <div className="w-48 h-8 bg-white/5 rounded-lg" />
          <div className="flex gap-4 overflow-hidden">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <div key={i} className="min-w-[180px] h-[270px] bg-white/5 rounded-2xl flex-shrink-0" />
            ))}
          </div>
        </div>

        {/* Row 2 */}
        <div className="flex flex-col gap-4">
          <div className="w-48 h-8 bg-white/5 rounded-lg" />
          <div className="flex gap-4 overflow-hidden">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <div key={i} className="min-w-[180px] h-[270px] bg-white/5 rounded-2xl flex-shrink-0" />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
