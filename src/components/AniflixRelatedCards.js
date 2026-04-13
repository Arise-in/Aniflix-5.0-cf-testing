"use client";
import React, { useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSWR } from '@/lib/swrCache';
import { setCacheItem, CACHE_TTL } from '@/lib/cacheManager';

/**
 * Renders a titled list of aniflix anime cards (related or similar).
 * Each card links to /anime/info/a{aid} (always use Aniflix aid routing).
 *
 * Props:
 *  aid        – current anime's aid (to fetch from /api/aniflix/related)
 *  section    – 'related' | 'similar'   (which section to render)
 *  title      – heading string e.g. "Related Anime"
 *  initialData – optional pre-fetched array (skips client fetch if supplied)
 */
export default function AniflixRelatedCards({ aid, section = 'related', title, initialData }) {
  const swrKey = aid ? `aniflix_${section}_${aid}` : `aniflix_${section}_none`;

  const fetchSection = useCallback(async () => {
    if (!aid) return [];
    const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
    const apiUrl = workerUrl ? `${workerUrl}/api/aniflix/related?aid=${aid}` : `/api/aniflix/related?aid=${aid}`;
    const resp = await fetch(apiUrl);
    const json = resp.ok ? await resp.json() : { related: [], similar: [] };
    return section === 'similar' ? (json.similar || []) : (json.related || []);
  }, [aid, section]);

  useEffect(() => {
    if (!swrKey) return;
    if (initialData && initialData.length > 0) {
      setCacheItem(swrKey, initialData, CACHE_TTL.HOME_PAGE, 'aniflix_related').catch(() => {});
    }
  }, [initialData, swrKey]);

  const { data: swrItems, isValidating } = useSWR(swrKey, fetchSection, {
    ttl: CACHE_TTL.HOME_PAGE,
    category: 'aniflix_related',
  });

  const items = swrItems ?? initialData ?? [];
  const loading = isValidating && (!swrItems && !initialData);

  if (loading) return null;
  if (!items || items.length === 0) return null;

  return (
    <div className="mt-4">
      {/* Section heading */}
      <div className="flex items-center gap-2 mb-3 px-1">
        <span className="h-5 w-[3px] rounded-full bg-white/80" />
        <h2 className="text-[17px] font-semibold text-white">{title || (section === 'related' ? 'Related Anime' : 'Similar Anime')}</h2>
      </div>

      <div className="flex flex-col gap-2">
        {items.map((item) => {
          const href = `/anime/info/a${item.aid}`;

          return (
            <Link key={item.aid} href={href}>
              <div className="relative rounded-xl overflow-hidden h-[80px] w-full group cursor-pointer">
                {/* Background poster */}
                {item.poster ? (
                  <Image
                    src={item.poster}
                    alt={item.name}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                    sizes="(max-width: 1024px) 95vw, 420px"
                  />
                ) : (
                  <div className="absolute inset-0 bg-white/5" />
                )}

                {/* Gradient overlay */}
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.80) 40%, rgba(0,0,0,0.40) 100%)' }}
                />

                {/* Content */}
                <div className="absolute inset-0 flex items-center gap-3 px-3">
                  {/* Thumbnail */}
                  {item.poster && (
                    <div className="relative shrink-0 w-[40px] h-[56px] rounded-md overflow-hidden shadow-md ring-1 ring-white/10">
                      <Image src={item.poster} alt={item.name} fill className="object-cover" sizes="40px" />
                    </div>
                  )}

                  {/* Text */}
                  <div className="flex flex-col min-w-0 gap-[2px]">
                    <p className="text-[13px] font-bold text-white leading-snug line-clamp-2 drop-shadow">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-white/50 leading-none flex items-center gap-1">
                      {[item.type, item.total_episodes ? `${item.total_episodes} eps` : null, item.status]
                        .filter(Boolean)
                        .map((part, i) => (
                          <React.Fragment key={i}>
                            {i > 0 && <span className="opacity-40">·</span>}
                            <span>{part}</span>
                          </React.Fragment>
                        ))}
                    </p>
                  </div>

                  {/* Hindi badge */}
                  {(
                    <div className="ml-auto shrink-0">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 uppercase tracking-wide">
                        HIN
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
