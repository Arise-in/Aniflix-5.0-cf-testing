"use client"
import React, { useState, useEffect, useMemo, useRef } from 'react'
import Image from 'next/image'
import styles from '../../styles/AnimeDetailsTop.module.css'
import { Modal, ModalContent, ModalHeader, ModalBody, Button, useDisclosure } from "@nextui-org/react";
import Link from 'next/link'
import Addtolist from './Addtolist';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuthModal } from '@/components/AuthModal';
import { useAuth } from '@/components/providers/AuthContext';
import ShareButton from '@/components/ShareButton';
import { findAniflixMatchByTitles, findAniflixMatchByAnilistId } from '@/utils/aniflixFetcher';
import AnimeRouteLink from '@/components/AnimeRouteLink';

function expandMatchTitles(value) {
  if (!value) return [];
  const raw = String(value).trim();
  if (!raw) return [];
  const variants = new Set([raw]);
  if (raw.includes(':')) {
    const beforeColon = raw.split(':')[0]?.trim();
    if (beforeColon) variants.add(beforeColon);
  }
  if (raw.includes(' - ')) {
    const beforeDash = raw.split(' - ')[0]?.trim();
    if (beforeDash) variants.add(beforeDash);
  }
  const noPart = raw.replace(/\bpart\s*\d+\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  if (noPart && noPart !== raw) variants.add(noPart);
  return Array.from(variants);
}

function AnimeDetailsTop({ data, list, session, setList, url }) {
  const { user } = useAuth();
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const [openlist, setOpenlist] = useState(false);
  const { openAuthModal } = useAuthModal();
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const aniflixMatchKeyRef = useRef(null);
    const mangaId = data?.relations?.edges?.find(edge => 
      edge.node.type === 'MANGA' && 
      (edge.relationType === 'SOURCE' || edge.relationType === 'ADAPTATION')
    )?.node?.id || data?.relations?.edges?.find(edge => edge.node.type === 'MANGA')?.node?.id;

    useEffect(() => {
    if (!data) return;
    const baseTitles = [
      data.title?.[animetitle],
      data.title?.romaji,
      data.title?.english,
      data.title?.native
    ].filter(Boolean);
    const titles = Array.from(new Set(baseTitles.flatMap(expandMatchTitles)));

    const anilistId = data?.id && !String(data.id).startsWith('a') ? String(data.id) : null;
    const key = `${anilistId || ''}|${titles.join('|')}`;
    if (aniflixMatchKeyRef.current === key) return;
    aniflixMatchKeyRef.current = key;

    let cancelled = false;
    const tryMatch = async () => {
      let match = null;
      if (anilistId) {
        match = await findAniflixMatchByAnilistId(anilistId);
      }
      if (!match) {
        match = await findAniflixMatchByTitles(titles);
      }
      if (!cancelled) {
        setAniflixMatch(match || null);
      }
    };
    tryMatch();
    return () => { cancelled = true; };
  }, [data, animetitle]);

  const isAnime = data?.type === 'ANIME' || true;
  const isAniflixProducer = useMemo(() => {
    const producers = data?._aniflixData?.producers || aniflixMatch?.producers || [];
    return producers.some((p) => String(p).toLowerCase().includes('aniflix'));
  }, [aniflixMatch, data]);
  const isHindiDubbed = useMemo(() => {
    if (data?._aniflixData) return true;
    if (aniflixMatch) return true;
    return false;
  }, [aniflixMatch, data]);

  function Handlelist() {
    setOpenlist(!openlist);
  }

  const { isOpen, onOpen, onOpenChange } = useDisclosure();

  return (
    <div className={styles.detailsbanner}>
      <div
        className={styles.detailsbgimage}
        style={{ backgroundImage: `url(${data?.bannerImage || data?.coverImage?.extraLarge || null})`, backgroundPosition: "center", backgroundSize: "cover", height: "100%" }}
      ></div>
      <div className={styles.gradientOverlay}></div>
      <>
        {data?.trailer?.id && (
          <>
        <Button className={styles.detailstrailer} onPress={onOpen}>Watch Trailer</Button>
          <Modal backdrop='blur' isOpen={isOpen} onOpenChange={onOpenChange} size={"3xl"} placement="center">
            <ModalContent>
              {(onClose) => (
                <>
                  <ModalHeader className="pb-1">
                    {data.title?.[animetitle] || data?.title?.romaji} — Trailer
                  </ModalHeader>
                  
                  <ModalBody className="p-0">
                    <div className="trailer-container">
                      {/* Optional thumbnail as background fallback */}
                      {data?.trailer?.thumbnailUrl && (
                        <div 
                          className="thumbnail-bg"
                          style={{ backgroundImage: `url(${data.trailer.thumbnailUrl})` }}
                        />
                      )}
                      
                      <div className="video-aspect-ratio">
                        <iframe
                          className="trailer-iframe"
                          src={`https://www.youtube.com/embed/${data?.trailer?.id}?autoplay=1&mute=1&controls=1&rel=0&modestbranding=1&loop=1&playlist=${data?.trailer?.id}`}
                          title="Anime Trailer"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                          allowFullScreen
                        />
                      </div>

                      {/* Optional overlay elements */}
                      <div className="video-overlay">
                        <div className="play-circle">▶</div>
                      </div>
                    </div>
                  </ModalBody>
                </>
              )}
            </ModalContent>
          </Modal>
          </>
        )}
      </>
      <div className={styles.detailsinfo}>
        <div className={styles.detailsimgcon}>
          {data?.coverImage?.extraLarge && (
            <Image src={data.coverImage.extraLarge} alt='Image' width={200} height={200} className={styles.detailsimage} />
          )}
          {isAniflixProducer && (
            <span className={styles.aniflixMark} aria-label="Aniflix Exclusive">
              <Image src="/branding/aniflix.svg" alt="Aniflix" width={120} height={28} className={styles.aniflixImg} />
            </span>
          )}
        </div>
        <div className={styles.detailstitle}>
          <h1 className={`${styles.title} text-[1.7rem] font-[500]`}>
            {data?.title?.[animetitle] || data?.title?.romaji}
          </h1>
          <h4 className={`${styles.alttitle}`}>
            {animetitle === 'romaji' ? data?.title?.english : data?.title?.romaji}
          </h4>
          <p className={styles.scores}>
            {isHindiDubbed && <span className={styles.hindiInline}>Hindi Dubbed</span>}
            <span className={styles.scoreGroup}>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-[17px] h-[17px]">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
              </svg>
              <span>{data?.averageScore ? data.averageScore / 10 : 'N/A'}</span>
              <span className={styles.scoreDivider}>|</span>
              <span className={`${data?.status === 'RELEASING' ? styles.activestatus : styles.notactive}`}>{data?.status}</span>
            </span>
          </p>
            <div className='flex flex-wrap gap-2 items-center'>
              {isAnime ? (
                <AnimeRouteLink
                  className={`${styles.detailswatch} ${!url && 'opacity-50 bg-black pointer-events-none'} hover:opacity-80 transition-all`}
                  href={url ?? ''}
                  anime={data}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-5 h-5 mr-1"><path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.33 2.779-1.643l11.54 6.348c1.295.712 1.295 2.573 0 3.285L7.28 19.991c-1.25.687-2.779-.217-2.779-1.643V5.653z" clipRule="evenodd"></path></svg>
                  {list !== null && list?.status === 'COMPLETED' ? 'Rewatch' : list !== null && list?.progress > 0 ? `Watch Ep ${list?.progress+1}` : `Play Now`}
                </AnimeRouteLink>
              ) : (
                <button className={`${styles.detailswatch} opacity-40 bg-black`} disabled>
                  Read Now
                </button>
              )}
              <Button className={styles.detailsaddlist} onClick={Handlelist}>{
                list && list?.status !== null
                  ? 'Edit List'
                    : 'Add to List'
                }</Button>



                  {process.env.NEXT_PUBLIC_SHOW_MANGA === 'on' && mangaId && (
                    <Link 
                      href={`/manga/anilist-${mangaId}`}
                      className="px-4 py-2 bg-[#202020] hover:bg-[#252525] text-white rounded-xl font-bold text-sm hover:scale-105 transition-transform flex items-center gap-2 border border-white/5"
                    >
                      <Image src="/anireads.svg" alt="Anireads" width={18} height={18} />
                      read manga
                    </Link>
                  )}

                <ShareButton 
                  animeData={data} 
                  className="p-3 bg-white/5 hover:bg-white/10 rounded-xl transition-colors text-white/70 hover:text-white border border-white/10"
                />
            </div>
        </div>
      </div>

      {/* Add to List Modal */}
      {user ? (
        <Modal 
          isOpen={openlist} 
          onOpenChange={Handlelist} 
          size="2xl" 
          backdrop="blur" 
          placement="center"
          scrollBehavior="inside"
          classNames={{
            base: "max-sm:m-0 max-sm:rounded-b-none max-sm:fixed max-sm:bottom-0",
            wrapper: "max-sm:items-end"
          }}
        >
          <ModalContent>
            {(onClose) => (
              <>
                <ModalHeader className="flex flex-col gap-1 border-b border-white/5 pb-4">Manage Your List</ModalHeader>
                <ModalBody className="py-6">
                  <Addtolist 
                    session={session} 
                    setList={setList} 
                    list={list}
                    id={data?.id} 
                    eplength={data?.episodes || data?.nextAiringEpisode?.episode - 1 || 24} 
                    Handlelist={Handlelist}
                    title={data?.title?.[animetitle] || data?.title?.romaji}
                    coverImage={data?.coverImage?.extraLarge}
                    genres={data?.genres || []}
                    isAdult={Boolean(data?.isAdult || data?._aniflixData?.isAdult)}
                  />
                </ModalBody>
              </>
            )}
          </ModalContent>
        </Modal>
      ) : (
        <Modal 
          isOpen={openlist} 
          onOpenChange={Handlelist} 
          size="xs" 
          backdrop="blur" 
          hideCloseButton={true} 
          placement="center" 
          radius="lg"
        >
          <ModalContent>
            {(onClose) => (
              <>
                <ModalBody className="py-8 px-6">
                  <div className="text-center flex flex-col justify-center items-center">
                    <p className="text-lg mb-6 font-medium">Sign in to manage your list</p>
                    <Button 
                      className="font-semibold py-6 px-8 bg-[#ef4444] text-white rounded-xl flex items-center gap-2 w-full shadow-lg" 
                      onPress={() => {
                        Handlelist();
                        openAuthModal();
                      }}
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                      </svg>
                      Sign In to Aniflix
                    </Button>
                  </div>
                </ModalBody>
              </>
            )}
          </ModalContent>
        </Modal>
      )}
    </div>
  )
}

export default AnimeDetailsTop

