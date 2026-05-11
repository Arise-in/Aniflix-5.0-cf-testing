"use client";

import React, { memo } from "react";
import SeasonsSection from "./SeasonsSection";
import PlayerAnimeCard from "./PlayerAnimeCard";
import AniflixRelatedCards from "@/components/AniflixRelatedCards";

const WATCH_RELATION_TYPES = new Set([
  "SEQUEL",
  "PREQUEL",
  "SIDE_STORY",
  "ALTERNATIVE",
  "SPIN_OFF",
  "PARENT",
  "SUMMARY",
  "COMPILATION",
  "CONTAINS",
  "OTHER",
]);
const WATCH_RELATION_FORMATS = new Set(["MOVIE", "OVA", "ONA", "SPECIAL"]);

function hasUsableRelation(edge) {
  const node = edge?.node;
  const relationType = String(edge?.relationType || "").toUpperCase();
  const format = String(node?.format || "").toUpperCase();
  const title = node?.title?.userPreferred || node?.title?.english || node?.title?.romaji || node?.title?.native;
  const cover = node?.coverImage?.large || node?.coverImage?.extraLarge;
  return Boolean(
    node?.id &&
    title &&
    String(title).toLowerCase() !== "unknown" &&
    String(title).toLowerCase() !== "untitled" &&
    cover &&
    (WATCH_RELATION_TYPES.has(relationType) || WATCH_RELATION_FORMATS.has(format))
  );
}

function WatchDiscoveryPane({
  data,
  currentId,
  recommendationsAnimeId,
  recommendationData,
  aniflixAid,
}) {
  const relationData = data?.relations?.edges || [];
  const hasRelations = relationData.some(hasUsableRelation);
  const recommendations = recommendationData || data?.recommendations?.nodes || [];

  return (
    <aside className="hidden lg:block lg:w-[320px] xl:w-[380px] lg:shrink-0">
      <div
        className="sticky top-[70px] flex max-h-[calc(100vh-80px)] flex-col gap-4 overflow-y-auto overscroll-contain pr-1 scrollbar-hide"
        data-lenis-prevent
        data-lenis-prevent-wheel
        data-lenis-prevent-touch
      >
        <SeasonsSection data={data} currentId={currentId} variant="sidebar" />

        {hasRelations ? (
          <section className="rounded-xl border border-white/[0.06] bg-[#0b0b0f]/95 p-3 shadow-[0_18px_50px_rgba(0,0,0,0.26)]">
            <PlayerAnimeCard data={relationData} id="Watch More From This Anime" animeId={currentId} />
          </section>
        ) : aniflixAid ? (
          <section className="rounded-xl border border-white/[0.06] bg-[#0b0b0f]/95 p-3 shadow-[0_18px_50px_rgba(0,0,0,0.26)]">
            <AniflixRelatedCards aid={aniflixAid} section="related" title="Relations" />
          </section>
        ) : null}

        {(recommendationsAnimeId || recommendations.length > 0) ? (
          <section className="rounded-xl border border-white/[0.06] bg-[#0b0b0f]/95 p-3 shadow-[0_18px_50px_rgba(0,0,0,0.26)]">
            <PlayerAnimeCard
              data={recommendations}
              id="Recommendations"
              animeId={recommendationsAnimeId || currentId}
            />
          </section>
        ) : null}
      </div>
    </aside>
  );
}

export default memo(WatchDiscoveryPane);
