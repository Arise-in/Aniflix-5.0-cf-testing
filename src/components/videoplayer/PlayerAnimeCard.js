"use client"
"use strict";

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import HindiBadge from '@/components/HindiBadge';
import { useHindiIdSet } from '@/components/providers/HindiAvailabilityProvider';
import { useTitle } from '../../lib/store';
import { useDataInfo } from '@/lib/store';
import { useStore } from "zustand";
import AnimeRouteLink from '@/components/AnimeRouteLink';

function PlayerAnimeCard({ data, id }) {
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const dataInfo = useStore(useDataInfo, (state) => state.dataInfo);
  const [visibleItems, setVisibleItems] = useState(4);
  const activeData = useMemo(() => {
    if (Array.isArray(data) && data.length > 0) return data;
    if (id === 'Recommendations' && Array.isArray(dataInfo?.recommendations?.nodes)) {
      return dataInfo.recommendations.nodes;
    }
    return [];
  }, [data, dataInfo?.recommendations?.nodes, id]);
  const rawEntries = useMemo(
    () => activeData.map((item) => item?.node || item?.mediaRecommendation || item).filter(Boolean),
    [activeData],
  );
  const hindiSet = useHindiIdSet(rawEntries);

  useEffect(() => {
    if (id === 'Recommendations') {
      setVisibleItems(15);
    }
  }, [data, id]);

  const handleShowMore = () => setVisibleItems(activeData.length);
  const handleShowLess = () => setVisibleItems(4);

  return (
    <>
      {/* Section heading */}
      <div className="px-[10px] mb-3 mx-0 mt-0 leading-tight lg:px-[2px] lg:mx-2 flex items-center gap-2">
        <span className="h-6 md:h-8 rounded-md w-[.35rem] md:w-[.3rem] bg-white" />
        <h2 className="lg:text-[22px] text-[21px]">{id}</h2>
      </div>

      {/* Cards list */}
      <div className="flex flex-col gap-2 px-2 lg:px-2">
        {activeData.length > 0 &&
          activeData.slice(0, visibleItems).map((item) => {
            const node = item?.node || item?.mediaRecommendation;
            const nodeId = node?.id;
            const isMangaOrNovel =
              node?.format?.toLowerCase() === 'manga' ||
              node?.format?.toLowerCase() === 'novel';

            const coverImg =
              node?.coverImage?.large ||
              node?.coverImage?.extraLarge;
            const bannerImg =
              node?.bannerImage ||
              node?.coverImage?.extraLarge ||
              node?.coverImage?.large;

            const title =
              node?.title?.[animetitle] ||
              node?.title?.english ||
              node?.title?.romaji ||
              node?.title?.native ||
              'Unknown';

            const relationType = item?.relationType;
            const format = node?.format;
            const season = node?.season
              ? node.season.charAt(0) + node.season.slice(1).toLowerCase()
              : null;
            const year = node?.seasonYear || node?.startDate?.year;
            const status = node?.status;
            const isHindi = hindiSet.has(String(nodeId));

            const metaParts = [format, season, year].filter(Boolean);

            const cardInner = (
              <div className="relative rounded-xl overflow-hidden h-[90px] w-full group cursor-pointer">
                {isHindi && <HindiBadge className="top-2 right-2 text-[9px] px-2 py-1" />}
                {/* Banner background */}
                {bannerImg ? (
                  <Image
                    src={bannerImg}
                    alt={title}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                    sizes="(max-width: 1024px) 95vw, 380px"
                  />
                ) : (
                  <div className="absolute inset-0 bg-white/5" />
                )}

                    {/* Gradient overlay */}
                    <div className="absolute inset-0" style={{background: 'linear-gradient(to right, rgba(0,0,0,0.90) 0%, rgba(0,0,0,0.80) 35%, rgba(0,0,0,0.55) 60%, rgba(0,0,0,0.30) 100%)'}} />

                {/* Content row */}
                <div className="absolute inset-0 flex flex-row items-center gap-3 px-3">
                  {/* Cover thumbnail */}
                  {coverImg && (
                    <div className="relative shrink-0 w-[46px] h-[65px] rounded-lg overflow-hidden shadow-lg ring-1 ring-white/10">
                      <Image
                        src={coverImg}
                        alt={title}
                        fill
                        className="object-cover"
                        sizes="46px"
                      />
                    </div>
                  )}

                  {/* Text info */}
                  <div className="flex flex-col min-w-0 gap-[3px]">
                    {relationType && (
                      <span className="text-[11px] font-semibold text-white/60 uppercase tracking-wide leading-none">
                        {relationType.replace(/_/g, ' ')}
                      </span>
                    )}
                    <p className="text-[14px] font-bold text-white leading-snug line-clamp-2 drop-shadow">
                      {title}
                    </p>
                    {metaParts.length > 0 && (
                      <p className="text-[11px] text-white/55 leading-none flex items-center gap-1">
                        {metaParts.map((part, i) => (
                          <React.Fragment key={i}>
                            {i > 0 && <span className="opacity-40">·</span>}
                            <span>{part}</span>
                          </React.Fragment>
                        ))}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );

            return (
              <div key={nodeId}>
                {isMangaOrNovel ? (
                  cardInner
                ) : (
                  <AnimeRouteLink href={`/anime/info/${nodeId}`} anime={node}>
                    {cardInner}
                  </AnimeRouteLink>
                )}
              </div>
            );
          })}

        {/* Show more / less buttons */}
        {id !== 'Recommendations' && activeData.length > visibleItems && (
          <button
            onClick={handleShowMore}
            className="mt-2 w-full text-center text-[0.9em] font-semibold rounded-lg py-3 bg-[#4D148C] hover:bg-[#5e1aad] transition-colors"
          >
            Show More
          </button>
        )}
        {id !== 'Recommendations' && visibleItems > 5 && (
          <button
            onClick={handleShowLess}
            className="mt-2 w-full text-center text-[0.9em] font-semibold rounded-lg py-3 bg-[#4D148C] hover:bg-[#5e1aad] transition-colors"
          >
            Show Less
          </button>
        )}
      </div>
    </>
  );
}

export default PlayerAnimeCard;
