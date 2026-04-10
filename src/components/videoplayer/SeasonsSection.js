"use client";
import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useStore } from "zustand";
import { useTitle } from "@/lib/store";
import { buildWatchUrl } from "@/utils/watchUrl";

// Relation types we treat as "seasons"
const SEASON_TYPES = ["PREQUEL", "SEQUEL", "ALTERNATIVE", "SIDE_STORY", "SPIN_OFF", "PARENT", "SUMMARY"];

export default function SeasonsSection({ data, currentId }) {
  const animetitle = useStore(useTitle, (s) => s.animetitle);

  const relations = data?.relations?.edges || [];

  const seasons = relations.filter(
    (e) =>
      e?.node?.type === "ANIME" &&
      SEASON_TYPES.includes(e?.relationType)
  );

  if (seasons.length === 0) return null;

  return (
    <div className="mb-6">
      {/* Section heading */}
      <div className="px-[10px] mb-3 mx-0 mt-0 leading-tight lg:px-[2px] lg:mx-2 flex items-center gap-2">
        <span className="h-6 md:h-8 rounded-md w-[.35rem] md:w-[.3rem] bg-white" />
        <h2 className="lg:text-[22px] text-[21px]">Seasons</h2>
      </div>

      {/* Cards grid */}
      <div className="grid grid-cols-2 gap-2 px-2 lg:px-2">
        {seasons.map((edge) => {
          const node = edge.node;
          const id = node?.id;
            const isCurrent = String(id) === String(currentId);
            const banner = node?.bannerImage || node?.coverImage?.extraLarge || node?.coverImage?.large;
            const episodes = node?.episodes;
            const seasonTitle =
            node?.title?.[animetitle] ||
            node?.title?.english ||
            node?.title?.romaji ||
            node?.title?.native ||
            "Unknown";

          return (
            <Link key={id} href={buildWatchUrl({ animeId: id, episodeNumber: 1, type: 'dub' })} className="block group">
              <div
          className={`relative rounded-xl overflow-hidden aspect-[16/9] ${
                    isCurrent ? "ring-2 ring-white/60" : ""
                  }`}
              >
                {/* Banner background */}
                {banner ? (
                  <Image
                    src={banner}
                    alt={seasonTitle}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                    sizes="(max-width: 640px) 50vw, 200px"
                  />
                ) : (
                  <div className="absolute inset-0 bg-white/5" />
                )}

                  {/* Gradient overlay — dark at bottom/left for title, fades up */}
                  <div className="absolute inset-0 transition-opacity duration-300" style={{background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.50) 45%, rgba(0,0,0,0.15) 100%)'}} />

                {/* Currently watching badge */}
                {isCurrent && (
                  <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-[10px] font-bold text-white border border-white/30">
                    Watching
                  </div>
                )}

                {/* Title + episodes */}
                  <div className="absolute bottom-0 left-0 right-0 px-3 pb-3 pt-4">
                    <p className="text-[13px] font-bold text-white leading-snug line-clamp-2 drop-shadow-md">
                      {seasonTitle}
                    </p>
                    {episodes && (
                      <p className="text-[11px] text-white/60 mt-0.5 leading-none">{episodes} eps</p>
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
