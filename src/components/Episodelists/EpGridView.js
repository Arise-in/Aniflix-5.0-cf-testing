"use client"
import React, { useRef, useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'

function formatEpisodeRating(rating) {
  const parsed = Number.parseFloat(rating);
  if (!Number.isFinite(parsed)) return null;
  return parsed.toFixed(2);
}

function EpGridView({ data, epdata, defaultProvider, subtype, epnum }) {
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
        const thumb = episode?.img || episode?.image || fallback
        const effectiveSubtype = episode?.isHindi ? 'hindi' : subtype
        const ratingLabel = formatEpisodeRating(episode?.rating)
        return (
          <Link
            key={episode?.id || episode?.episodeId || episode?.number}
            href={`/anime/watch/${data?.id}/${episode?.number}?host=${(defaultProvider || '').toUpperCase()}&type=${effectiveSubtype}&epid=${episode?.id || episode?.episodeId || ''}`}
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
                {(ratingLabel || episode?.isHindi) && (
                  <div className="absolute top-1 right-1 z-20 flex items-center gap-1">
                    {ratingLabel && (
                      <span className="inline-flex items-center gap-1 bg-[#7f5b80]/90 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-md shadow-sm">
                        <svg className="w-2.5 h-2.5 opacity-90" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.176 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.719c-.783-.57-.38-1.81.588-1.81h3.462a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                        {ratingLabel}
                      </span>
                    )}
                    {episode?.isHindi && (
                      <span className="inline-flex items-center bg-[#5d2c67]/90 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-md shadow-sm">
                        हिंदी
                      </span>
                    )}
                  </div>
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
                  <span className="absolute top-1 left-1 text-[9px] font-bold bg-yellow-500 text-black px-1 py-0.5 rounded">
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
