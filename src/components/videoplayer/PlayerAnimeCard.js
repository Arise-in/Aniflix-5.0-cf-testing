"use client"
"use strict";

import React, { memo, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import HindiBadge from '@/components/HindiBadge';
import { useHindiIdSet } from '@/components/providers/HindiAvailabilityProvider';
import { useTitle } from '../../lib/store';
import { useDataInfo } from '@/lib/store';
import { useStore } from "zustand";
import AnimeRouteLink from '@/components/AnimeRouteLink';

function getEntryMedia(item) {
  return item?.node || item?.mediaRecommendation || item?.media || item || null;
}

function getMediaTitle(media, preferredTitle) {
  return (
    media?.title?.[preferredTitle] ||
    media?.title?.userPreferred ||
    media?.title?.english ||
    media?.title?.romaji ||
    media?.title?.native ||
    ''
  ).trim();
}

function getMediaCover(media) {
  return media?.coverImage?.large || media?.coverImage?.extraLarge || '';
}

function isRenderableMedia(media, preferredTitle) {
  if (!media?.id) return false;
  const title = getMediaTitle(media, preferredTitle);
  if (!title) return false;

  const normalizedTitle = title.toLowerCase();
  if (normalizedTitle === 'unknown' || normalizedTitle === 'untitled') return false;

  return Boolean(getMediaCover(media));
}

function PlayerAnimeCard({ data, id, animeId }) {
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const dataInfo = useStore(useDataInfo, (state) => state.dataInfo);
  const defaultVisibleItems = id === 'Recommendations' ? 8 : 4;
  const [visibleItems, setVisibleItems] = useState(defaultVisibleItems);
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(false);

  const activeData = useMemo(() => {
    if (Array.isArray(data) && data.length > 0) return data;
    if (id === 'Recommendations') {
      if (recommendations.length > 0) return recommendations;
      const dataInfoMatches = !animeId || String(dataInfo?.id || '') === String(animeId);
      if (dataInfoMatches && Array.isArray(dataInfo?.recommendations?.nodes)) return dataInfo.recommendations.nodes;
    }
    return [];
  }, [animeId, data, dataInfo?.id, dataInfo?.recommendations?.nodes, id, recommendations]);
  const entries = useMemo(
    () => activeData
      .map((item) => ({
        media: getEntryMedia(item),
        relationType: item?.relationType || null,
      }))
      .filter((entry) => {
        if (!isRenderableMedia(entry.media, animetitle)) return false;
        if (id !== 'Recommendations' && entry.media?.type && entry.media.type !== 'ANIME') return false;
        return true;
      }),
    [activeData, animetitle, id],
  );
  const rawEntries = useMemo(
    () => entries.map((entry) => entry.media).filter(Boolean),
    [entries],
  );
  const visibleEntries = useMemo(
    () => entries.slice(0, visibleItems),
    [entries, visibleItems],
  );
  const hindiSet = useHindiIdSet(rawEntries);

  useEffect(() => {
      let cancelled = false;
      const controller = new AbortController();
      const resolvedAnimeId = animeId || dataInfo?.id;
      const resolvedAnimeNumericId = Number.parseInt(String(resolvedAnimeId || ''), 10);
      const hasNumericAnimeId = Number.isFinite(resolvedAnimeNumericId) && resolvedAnimeNumericId > 0;
      const dataInfoMatches = !resolvedAnimeId || String(dataInfo?.id || '') === String(resolvedAnimeId);
      const hasInitialData =
        (data && data.length > 0) ||
        (dataInfoMatches && dataInfo?.recommendations?.nodes && dataInfo?.recommendations?.nodes.length > 0);
      setRecommendations([]);
      
      if (hasNumericAnimeId && !hasInitialData) {
        setLoading(true);
        fetch(`/api/anime/recommendations?id=${resolvedAnimeNumericId}`, { signal: controller.signal })
          .then(res => res.json())
          .then(json => {
            if (!cancelled && json.data) setRecommendations(json.data);
          })
          .catch(err => {
            if (err?.name !== 'AbortError') {
              console.error('Failed to fetch recommendations:', err);
            }
          })
          .finally(() => {
            if (!cancelled) {
              setLoading(false);
            }
          });
        return () => {
          cancelled = true;
          controller.abort();
        };
      }
      setLoading(false);
      return () => {
        cancelled = true;
        controller.abort();
      };
  }, [data, animeId, dataInfo?.id, dataInfo?.recommendations?.nodes]);

  useEffect(() => {
    setVisibleItems(defaultVisibleItems);
  }, [defaultVisibleItems, animeId, id]);

  const handleShowMore = () => setVisibleItems(entries.length);
  const handleShowLess = () => setVisibleItems(defaultVisibleItems);

  if (!loading && entries.length === 0) return null;

  return (
    <>
      {/* Section heading */}
      <div className="px-[10px] mb-3 mx-0 mt-0 leading-tight lg:px-[2px] lg:mx-2 flex items-center gap-2">
        <span className="h-6 md:h-8 rounded-md w-[.35rem] md:w-[.3rem] bg-white" />
        <h2 className="lg:text-[22px] text-[21px]">{id}</h2>
      </div>

      {/* Cards list */}
      <div className="flex flex-col gap-2 px-2 lg:px-2">
        {loading && (
          <div className="flex flex-col gap-2 animate-pulse">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="h-[90px] w-full rounded-xl bg-white/5" />
            ))}
          </div>
        )}
        {entries.length > 0 &&
          visibleEntries.map(({ media: node, relationType }) => {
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
              getMediaTitle(node, animetitle);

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
                {isHindi && <HindiBadge variant="glass" className="bottom-2 right-2" />}
                {/* Banner background */}
                {bannerImg ? (
                  <Image
                    src={bannerImg}
                    alt={title}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                    sizes="(max-width: 1024px) 95vw, 380px"
                    referrerPolicy="no-referrer"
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
                    <div className="relative shrink-0 w-[46px] h-[65px] rounded-lg overflow-hidden shadow-lg">
                      <Image
                        src={coverImg}
                        alt={title}
                        fill
                        className="object-cover"
                        sizes="46px"
                        referrerPolicy="no-referrer"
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
        {entries.length > visibleItems && (
          <button
            onClick={handleShowMore}
            className="mt-2 w-full text-center text-[0.9em] font-semibold rounded-lg py-3 bg-[#4D148C] hover:bg-[#5e1aad] transition-colors"
          >
            Show More
          </button>
        )}
        {visibleItems > defaultVisibleItems && (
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

export default memo(PlayerAnimeCard);
