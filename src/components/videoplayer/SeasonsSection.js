"use client";
import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useStore } from "zustand";
import { useTitle } from "@/lib/store";
import { buildWatchUrl } from "@/utils/watchUrl";

const SEASON_TYPES = new Set([
  "PREQUEL",
  "SEQUEL",
  "ALTERNATIVE",
  "SIDE_STORY",
  "SPIN_OFF",
  "PARENT",
  "SUMMARY",
  "COMPILATION",
  "CONTAINS",
  "OTHER",
]);
const SEASON_FORMATS = new Set(["TV", "TV_SHORT", "MOVIE", "OVA", "ONA", "SPECIAL"]);

function getRelationTitle(node, preferredTitle) {
  return (
    node?.title?.[preferredTitle] ||
    node?.title?.userPreferred ||
    node?.title?.english ||
    node?.title?.romaji ||
    node?.title?.native ||
    ""
  ).trim();
}

function hasUsableSeason(edge, preferredTitle) {
  const node = edge?.node;
  if (node?.type !== "ANIME" || !node?.id) return false;

  const relationType = String(edge?.relationType || "").toUpperCase();
  const format = String(node?.format || "").toUpperCase();
  const title = getRelationTitle(node, preferredTitle);
  const visual = node?.bannerImage || node?.coverImage?.extraLarge || node?.coverImage?.large;

  if (!title || title.toLowerCase() === "unknown" || title.toLowerCase() === "untitled") return false;
  if (!visual) return false;

  return SEASON_TYPES.has(relationType) || SEASON_FORMATS.has(format);
}

function relationSortValue(edge) {
  const node = edge?.node || {};
  return (
    Number(node?.startDate?.year) ||
    Number(node?.seasonYear) ||
    Number(node?.id) ||
    0
  );
}

export default function SeasonsSection({ data, currentId }) {
  const animetitle = useStore(useTitle, (s) => s.animetitle);

  const relations = data?.relations?.edges || [];

  const seasons = relations
    .filter((edge) => hasUsableSeason(edge, animetitle))
    .sort((a, b) => relationSortValue(a) - relationSortValue(b));

  if (seasons.length === 0) return null;

  return (
    <div className="mb-6">
      {/* Section heading */}
      <div className="px-[10px] mb-3 mx-0 mt-0 leading-tight lg:px-[2px] lg:mx-2 flex items-center gap-2">
        <span className="h-6 md:h-8 rounded-md w-[.35rem] md:w-[.3rem] bg-white" />
        <h2 className="lg:text-[22px] text-[21px]">Watch More From This Anime</h2>
      </div>

      {/* Cards grid */}
      <div className="grid grid-cols-2 gap-2 px-2 lg:px-2">
        {seasons.map((edge) => {
          const node = edge.node;
          const id = node?.id;
          const isCurrent = String(id) === String(currentId);
          const banner = node?.bannerImage || node?.coverImage?.extraLarge || node?.coverImage?.large;
          const episodes = node?.episodes;
          const seasonTitle = getRelationTitle(node, animetitle);

          return (
            <Link key={id} href={buildWatchUrl({ animeId: id, episodeNumber: 1 })} className="block group">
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
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="absolute inset-0 bg-white/5" />
                )}

                {/* Gradient overlay — dark at bottom/left for title, fades up */}
                <div
                  className="absolute inset-0 transition-opacity duration-300"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.50) 45%, rgba(0,0,0,0.15) 100%)",
                  }}
                />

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
