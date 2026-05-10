"use client"
import React, { useRef, useState } from 'react';
import styles from '../../styles/Animecard.module.css';
import { useDraggable } from 'react-use-draggable-scroll';
import ItemContent from './ItemContent';
import SectionHeading from '../home/SectionHeading';
import UpcomingCard from './UpcomingCard';
import { buildWatchUrl, resolvePreferredWatchType } from '@/utils/watchUrl';
import AnimeRouteLink from '@/components/AnimeRouteLink';
import { useHindiIdSet } from '@/components/providers/HindiAvailabilityProvider';

function Animecards({ data, cardid, show = true, hindiIds = [], compactPadding = false }) {
  const hindiSet = useHindiIdSet(data, hindiIds);
  const containerRef = useRef();
  const { events } = useDraggable(containerRef);
  const [isLeftArrowActive, setIsLeftArrowActive] = useState(false);
  const [isRightArrowActive, setIsRightArrowActive] = useState(false);

  function handleScroll() {
    const container = containerRef.current;
    const scrollPosition = container.scrollLeft;
    const maxScroll = container.scrollWidth - container.clientWidth;

    setIsLeftArrowActive(scrollPosition > 30);
    setIsRightArrowActive(scrollPosition < maxScroll - 30);
  }

  const smoothScroll = (amount) => {
    const container = containerRef.current;
    const cont = document.getElementById(cardid);

    if (cont && container) {
      cont.classList.add('scroll-smooth');
      container.scrollLeft += amount;

      setTimeout(() => {
        cont.classList.remove('scroll-smooth');
      }, 300);
    }
  };


  function scrollLeft() {
    smoothScroll(-500);
  }

  function scrollRight() {
    smoothScroll(+500);
  }

    return (
      <div className={styles.animecard}>
      {show && (
        <SectionHeading title={cardid} />
      )}
        <div className={styles.animeitems}>
        <span className={`${styles.leftarrow} ${isLeftArrowActive ? styles.active : styles.notactive}`}>
          <svg onClick={scrollLeft} xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mb-4"><path d="m15 18-6-6 6-6"></path></svg>
        </span>
        <span className={`${styles.rightarrow} ${isRightArrowActive ? styles.active : styles.notactive}`}>
          <svg onClick={scrollRight} xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mb-4"><path d="m9 18 6-6-6-6"></path></svg>
        </span>
          <div
            className={`${styles.cardcontainer} ${compactPadding ? styles.cardcontainerCompact : ''}`}
            id={cardid}
            {...events}
            ref={containerRef}
            onScroll={handleScroll}
          >
            {cardid === 'upcoming' ? (
              data?.map((item) => (
                <AnimeRouteLink href={`/anime/info/${item.id}`} anime={item} key={item.id}>
                  <UpcomingCard anime={item} />
                </AnimeRouteLink>
              ))
            ) : cardid === 'Recent Episodes' ? (
              data?.map((item) => {
                const anime = {
                  id: item.id || '',
                  anilistId: item?.anilistId || '',
                  coverImage: item?.coverImage || '',
                  title: item.title || '',
                  status: item.status || '',
                  format: item.format || '',
                  episodes: item?.episodes || '',
                  totalEpisodes: item?.totalEpisodes || '',
                  currentEpisode: item?.currentEpisode || '',
                  bannerImage: item.bannerImage || '',
                  description: item.description || '',
                  genres: item.genres || [],
                  isAdult: Boolean(item?.isAdult),
                  seasonYear: item.seasonYear || '',
                  averageScore: item.averageScore || '',
                  trailer: item.trailer || null,
                };
                const hindiKey = anime.anilistId || anime.id;
                const isHindi = hindiSet.has(String(hindiKey));
                const watchType = resolvePreferredWatchType({
                  hasHindi: isHindi,
                  hasEnglish: Number(item?.episodes?.dub) > 0,
                  hasJapanese: Number(item?.episodes?.sub) > 0,
                });
                  return (
                      <AnimeRouteLink
                        href={buildWatchUrl({
                          animeId: anime.id,
                          episodeNumber: item?.currentEpisode,
                          type: watchType,
                          server: watchType === 'hindi' ? 'filemoon' : null,
                        })}
                        anime={anime}
                        key={anime.id}
                      >
                        <ItemContent anime={anime} cardid={cardid} isHindi={isHindi} />
                      </AnimeRouteLink>
                  );

              })
            ) : (
            cardid === 'Recommendations' ? (
              data?.map((item) => {
                const mediaRec = item?.mediaRecommendation || item;
                if (!mediaRec || !mediaRec.id) return null;
                const anime = {
                  id: mediaRec?.id || '',
                  coverImage: mediaRec?.coverImage?.extraLarge || mediaRec?.coverImage?.large || '',
                  title: mediaRec?.title || '',
                  status: mediaRec?.status || '',
                  format: mediaRec?.format || '',
                  episodes: mediaRec?.episodes || '',
                  nextAiringEpisode: mediaRec?.nextAiringEpisode || '',
                  bannerImage: mediaRec?.bannerImage || '',
                  description: mediaRec?.description || '',
                  genres: mediaRec?.genres || [],
                  isAdult: Boolean(mediaRec?.isAdult),
                  seasonYear: mediaRec?.seasonYear || '',
                  averageScore: mediaRec?.averageScore || '',
                  trailer: mediaRec?.trailer || null,
                };
                
                // Hide untitled/empty poster cards
                const hasTitle = anime.title?.english || anime.title?.romaji || anime.title?.native || anime.title?.userPreferred;
                if (!anime.id || !hasTitle || !anime.coverImage) return null;
                const isHindi = hindiSet.has(String(anime.id));

                return (
                  <AnimeRouteLink href={`/anime/info/${anime.id}`} anime={anime} key={anime.id}>
                    <ItemContent anime={anime} cardid={cardid} isHindi={isHindi} />
                  </AnimeRouteLink>
                );
              }).filter(Boolean)
            ) : (
            cardid === 'Related Anime' ? (
              data?.map((item) => {
                const anime = {
                  id: item?.node?.id || '',
                  coverImage: item?.node?.coverImage?.extraLarge || '',
                  title: item?.node?.title || '',
                  status: item?.node?.status || '',
                  format: item?.node?.format || '',
                  episodes: item?.node?.episodes || '',
                  nextAiringEpisode: item?.node?.nextAiringEpisode || '',
                  relationType : item?.relationType || '',
                  bannerImage: item?.node?.bannerImage || '',
                  description: item?.node?.description || '',
                  genres: item?.node?.genres || [],
                  isAdult: Boolean(item?.node?.isAdult),
                  seasonYear: item?.node?.seasonYear || '',
                  averageScore: item?.node?.averageScore || '',
                  trailer: item?.node?.trailer || null,
                };
                const isHindi = hindiSet.has(String(anime.id));
                return (
                  <AnimeRouteLink href={`/anime/info/${anime.id}`} anime={anime} key={anime.id}>
                    <ItemContent anime={anime} cardid={cardid} isHindi={isHindi} />
                  </AnimeRouteLink>
                );
              })
            ) : (
                data?.map((item) => {
                  const anime = {
                    id: item.id || '',
                    coverImage: item?.coverImage?.extraLarge || item?.coverImage?.large || '',
                    title: item.title || '',
                    status: item.status || '',
                    format: item.format || '',
                    episodes: item?.episodes || '',
                    nextAiringEpisode: item?.nextAiringEpisode || '',
                    bannerImage: item.bannerImage || '',
                    description: item.description || '',
                    genres: item.genres || [],
                    isAdult: Boolean(item?.isAdult),
                    seasonYear: item.seasonYear || '',
                    averageScore: item.averageScore || '',
                    trailer: item.trailer || null,
                  };
                  return (
                    <AnimeRouteLink href={`/anime/info/${anime.id}`} anime={anime} key={anime.id}>
                      <ItemContent anime={anime} cardid={cardid} isHindi={hindiSet.has(String(anime.id))} />
                    </AnimeRouteLink>
                  );
                })
            )
            )
            )}
            {!data?.length && (
              Array.from({ length: 15 }, (_, index) => (
                <div key={index} className={`${styles.carditem} ${styles.loading}`}>
                  <div
                    className={`${styles.cardimgcontainer} ${styles.pulse}`}
                    style={{ animationDelay: `${(index + 2) * 0.3}s` }}
                  ></div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
}

export default Animecards;
