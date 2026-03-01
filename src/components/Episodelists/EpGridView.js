"use client"
import React, { useRef, useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'

function EpGridView({ data, epdata, defaultProvider, subtype, epnum, hindiEpisodes = [] }) {
  const activeRef = useRef(null)

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [epnum, epdata])

  if (!epdata) return null

  const fallback = data?.bannerImage || data?.coverImage?.extraLarge

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {epdata.map((episode) => {
        const isActive = episode.number === parseInt(epnum)
        const isHindi = hindiEpisodes.includes(episode.number);
        const thumb = episode?.img || episode?.image || fallback
        return (
          <Link
            key={episode?.id || episode?.episodeId}
            href={`/anime/watch/${data?.id}/${episode?.number}?host=${(defaultProvider || '').toUpperCase()}&type=${subtype}&epid=${episode?.id || episode?.episodeId}`}
            ref={isActive ? activeRef : null}
          >
            <div
              className={`relative rounded-lg overflow-hidden group transition-all duration-200 ${isActive ? 'ring-2 ring-white/60 opacity-60 pointer-events-none scale-[0.97]' : 'hover:scale-[0.97] hover:ring-1 hover:ring-white/20'} ${episode?.isFiller ? 'ring-1 ring-yellow-500/50' : ''}`}
            >
              {/* Thumbnail */}
              <div className="relative w-full aspect-video bg-[#18181b]">
                <EpGridThumb src={thumb} alt={episode?.title || 'Episode ' + episode?.number} />
                {/* EP number badge */}
                <span className="absolute bottom-1 left-1 text-[10px] font-bold bg-black/70 text-white px-1.5 py-0.5 rounded">
                  EP {episode.number}
                </span>
                {/* Hindi badge */}
                {isHindi && (
                  <span className="absolute top-1 left-1 text-[9px] font-bold bg-orange-600 text-white px-1.5 py-0.5 rounded shadow-lg z-10">
                    HINDI
                  </span>
                )}
                {/* Playing indicator */}
                {isActive && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8 text-white drop-shadow-lg" viewBox="0 0 24 24">
                      <path fill="currentColor" d="M21.409 9.353a2.998 2.998 0 0 1 0 5.294L8.597 21.614C6.534 22.737 4 21.277 4 18.968V5.033c0-2.31 2.534-3.769 4.597-2.648z" />
                    </svg>
                  </div>
                )}
                {/* Filler badge */}
                {episode?.isFiller && (
                  <span className="absolute top-1 right-1 text-[9px] font-bold bg-yellow-500 text-black px-1 py-0.5 rounded">
                    FILLER
                  </span>
                )}
              </div>
              {/* Title */}
              <div className="px-1.5 py-1.5 bg-[#18181b]">
                <p className="text-[11px] text-white/80 leading-tight line-clamp-1">
                  {episode?.title || `Episode ${episode.number}`}
                </p>
              </div>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

function EpGridThumb({ src, alt }) {
  const [imgSrc, setImgSrc] = useState(src)
  return (
    <Image
      src={imgSrc}
      alt={alt}
      fill
      className="object-cover"
      sizes="(max-width: 640px) 50vw, 33vw"
      onError={() => setImgSrc('/placeholder.png')}
    />
  )
}

export default EpGridView
