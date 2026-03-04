"use client";
import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';

/**
 * Renders a titled list of aniflix anime cards (related or similar).
 * Each card links to /anime/info/a{aid} for aniflix-only entries,
 * or /anime/info/{anilist_id} for entries that have an AniList ID.
 *
 * Props:
 *  aid        – current anime's aid (to fetch from /api/aniflix/related)
 *  section    – 'related' | 'similar'   (which section to render)
 *  title      – heading string e.g. "Related Anime"
 *  initialData – optional pre-fetched array (skips client fetch if supplied)
 */
export default function AniflixRelatedCards({ aid, section = 'related', title, initialData }) {
  const [items, setItems] = useState(initialData || null);
  const [loading, setLoading] = useState(!initialData);

  useEffect(() => {
    if (initialData) { setItems(initialData); setLoading(false); return; }
    if (!aid) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/aniflix/related?aid=${aid}`)
      .then(r => r.ok ? r.json() : { related: [], similar: [] })
      .then(json => {
        if (!cancelled) {
          setItems(section === 'similar' ? (json.similar || []) : (json.related || []));
          setLoading(false);
        }
      })
      .catch(() => { if (!cancelled) { setItems([]); setLoading(false); } });
    return () => { cancelled = true; };
  }, [aid, section, initialData]);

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
          const href = item.anilist_id
            ? `/anime/info/${item.anilist_id}`
            : `/anime/info/a${item.aid}`;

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
                  {!item.anilist_id && (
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
