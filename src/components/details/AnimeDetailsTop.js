"use client"
import React, { useMemo, useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { Button, useDisclosure, Modal, ModalContent, ModalHeader, ModalBody } from "@nextui-org/react";
import { Pencil, Plus, Film } from 'lucide-react';
import styles from '../../styles/AnimeDetailsTop.module.css';
import HindiBadge from '@/components/HindiBadge';
import { useIsHindiAnime } from '@/components/providers/HindiAvailabilityProvider';
import { findAniflixMatchByTitles, findAniflixMatchByAnilistId } from '@/utils/aniflixFetcher';
import { useAuth } from '@/components/providers/AuthContext';
import { useAuthModal } from '@/components/AuthModal';
import { useTitle, useAccentColor } from '@/lib/store';
import { useStore } from 'zustand';
import { firestoreService } from '@/lib/firestoreService';
import Addtolist from '../details/Addtolist';
import AnimeRouteLink from '../AnimeRouteLink';
import ShareButton from '../ShareButton';
import Link from 'next/link';

// ── Aniflix title-matching helper (from details variant) ──────────────────────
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

function AnimeDetailsTop({ data, url, session }) {
    const { user } = useAuth();
    const { openAuthModal } = useAuthModal();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const accentColor = useStore(useAccentColor, (state) => state.accentColor);
    const [aniflixMatch, setAniflixMatch] = useState(null);
    const aniflixMatchKeyRef = useRef(null);
    const [list, setList] = useState(null);
    const { isOpen: openlist, onOpen: onOpenlist, onOpenChange: onOpenChangeList } = useDisclosure();

    // Trailer modal
    const { isOpen: isTrailerOpen, onOpen: onTrailerOpen, onOpenChange: onTrailerOpenChange } = useDisclosure();

    const isAnime = data?.type !== 'MANGA';
    const anilistId = data?.id;

    const bannerSrc = useMemo(() => {
        const raw = data?.bannerImage;
        if (typeof raw !== 'string') return null;
        const src = raw.trim();
        if (!src || src === 'N/A') return null;
        if (!/^https?:\/\//i.test(src)) return null;
        return src;
    }, [data?.bannerImage]);

    const posterSrc = useMemo(() => {
        const raw = data?.coverImage?.extraLarge || data?.coverImage?.large;
        if (typeof raw !== 'string') return null;
        const src = raw.trim();
        if (!src || src === 'N/A') return null;
        if (!/^https?:\/\//i.test(src)) return null;
        return src;
    }, [data?.coverImage?.extraLarge, data?.coverImage?.large]);

    const resolvedBannerSrc = bannerSrc || posterSrc;

    // Manga relation (from details variant)
    const mangaId = data?.relations?.edges?.find(edge =>
        edge.node.type === 'MANGA' &&
        (edge.relationType === 'SOURCE' || edge.relationType === 'ADAPTATION')
    )?.node?.id || data?.relations?.edges?.find(edge => edge.node.type === 'MANGA')?.node?.id;

    // Is it an Aniflix-exclusive/produced anime?
    const isAniflixProducer = useMemo(() => {
        const producers = data?.producers || [];
        const studios = data?.studios?.nodes || [];
        return (
            producers.some(p => p.toLowerCase().includes('aniflix')) ||
            studios.some(s => s.name?.toLowerCase().includes('aniflix')) ||
            data?._aniflixData?.producers?.some(p => p.toLowerCase().includes('aniflix'))
        );
    }, [data]);
    const hasHindiLookup = useIsHindiAnime(data, Boolean(data?._aniflixData || data?._isAniflixOnly));

    useEffect(() => {
        if (user && anilistId) {
            firestoreService.getAnimeStatus(user.uid, anilistId).then(setList);
        }
    }, [user, anilistId]);

    // Aniflix match — keyed only on anilistId + stable titles (not animetitle, which is a UI preference)
    useEffect(() => {
        if (!data) return;
        // Wait until we have at least one real title
        const baseTitles = [
            data.title?.romaji,
            data.title?.english,
            data.title?.native,
        ].filter(Boolean);
        if (baseTitles.length === 0) return;

        const titles = Array.from(new Set(baseTitles.flatMap(expandMatchTitles)));
        const resolvedAnilistId = anilistId && !String(anilistId).startsWith('a') ? String(anilistId) : null;
        const key = `${resolvedAnilistId || ''}|${titles.join('|')}`;

        // Skip if already fetched for this exact anime
        if (aniflixMatchKeyRef.current === key) return;
        aniflixMatchKeyRef.current = key;

        let cancelled = false;
        const tryMatch = async () => {
            let match = null;
            if (resolvedAnilistId) {
                match = await findAniflixMatchByAnilistId(resolvedAnilistId);
            }
            if (!match && titles.length > 0) {
                match = await findAniflixMatchByTitles(titles);
            }
            if (!cancelled) setAniflixMatch(match || null);
        };
        tryMatch();
        return () => { cancelled = true; };
    }, [data, anilistId]); // animetitle intentionally excluded — irrelevant for API matching

    const isHindiDubbed = useMemo(() => {
        return hasHindiLookup || Boolean(aniflixMatch);
    }, [aniflixMatch, hasHindiLookup]);

    const Handlelist = () => {
        if (!user) {
            openAuthModal();
            return;
        }
        if (openlist) {
            onOpenChangeList(false);
        } else {
            onOpenlist();
        }
    };

    return (
        <>
            <div className={styles.detailsbanner}>
                <div className={styles.detailsbgimage}>
                    {resolvedBannerSrc ? (
                        <Image src={resolvedBannerSrc} alt='Banner' fill priority className='object-cover' />
                    ) : (
                        <div className='w-full h-full bg-[#101010]' />
                    )}
                </div>
                <div className={styles.gradientOverlay}></div>

                {/* ── Desktop Trailer Button ── */}
                {data?.trailer?.id && (
                    <>

                        <Modal
                            backdrop='blur'
                            isOpen={isTrailerOpen}
                            onOpenChange={onTrailerOpenChange}
                            size="3xl"
                            placement="center"
                        >
                            <ModalContent>
                                {(onClose) => (
                                    <>
                                        <ModalHeader className="pb-1">
                                            {data.title?.[animetitle] || data?.title?.romaji} — Trailer
                                        </ModalHeader>
                                        <ModalBody className="p-0 overflow-hidden bg-black">
                                            <div className={styles.trailerContainer}>
                                                {data?.trailer?.thumbnailUrl && (
                                                    <div
                                                        className="thumbnail-bg"
                                                        style={{ backgroundImage: `url(${data.trailer.thumbnailUrl})` }}
                                                    />
                                                )}
                                                <div className={styles.videoAspectRatio}>
                                                    <iframe
                                                        className="trailer-iframe"
                                                        src={`https://www.youtube.com/embed/${data.trailer.id}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&loop=1&playlist=${data.trailer.id}&disablekb=1&fs=0&iv_load_policy=3&autohide=1`}
                                                        title="Anime Trailer"
                                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                                                        allowFullScreen
                                                    />
                                                </div>
                                                <div className={styles.videoOverlay}>
                                                    <div className={styles.playCircle}>▶</div>
                                                </div>
                                            </div>
                                        </ModalBody>
                                    </>
                                )}
                            </ModalContent>
                        </Modal>
                    </>
                )}

                <div className={styles.detailsinfo}>
                    <div
                        className={`${styles.detailsimgcon} ${data?.trailer?.id ? styles.clickablePoster : ''}`}
                        onClick={() => {
                            if (window.innerWidth < 640 && data?.trailer?.id) {
                                onTrailerOpen();
                            }
                        }}
                    >
                        {posterSrc ? (
                            <Image src={posterSrc} alt='Poster' fill priority className={styles.detailsimage} />
                        ) : (
                            <div className='w-full h-full bg-[#101010]' />
                        )}
                        {isHindiDubbed && (
                            <HindiBadge className="right-3 bottom-3 left-auto px-2.5 py-1 text-[10px]" />
                        )}

                        {isAniflixProducer && (
                            <span className={styles.aniflixMark} aria-label="Aniflix Exclusive">
                                <Image src="/branding/aniflix.svg" alt="Aniflix" width={120} height={28} className={styles.aniflixImg} />
                            </span>
                        )}
                    </div>
                    <div className={styles.detailstitle}>
                        <h1 className={styles.title}>
                            {data?.title?.[animetitle] || data?.title?.romaji}
                        </h1>
                        {/* Japanese native title — always show unless it's identical to the primary title */}
                        {(() => {
                            const primaryTitle = (animetitle && data?.title?.[animetitle]) || data?.title?.romaji || data?.title?.english || '';
                            const nativeTitle = data?.title?.native;
                            const romajiTitle = data?.title?.romaji;

                            let altToShow = null;
                            if (nativeTitle && nativeTitle !== primaryTitle) {
                                altToShow = nativeTitle;
                            } else if (romajiTitle && romajiTitle !== primaryTitle) {
                                altToShow = romajiTitle;
                            }

                            if (!altToShow) return null;
                            return <h4 className={styles.alttitle} title="Japanese Title">{altToShow}</h4>;
                        })()}
                        <div className={styles.scores}>
                            {data?.isAdult && <span className={styles.nsfwInline}>18+</span>}
                            <span className={styles.scoreGroup}>
                                {isHindiDubbed && <span className={styles.hindiInline} style={{ marginRight: '4px' }}>HINDI</span>}
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-[17px] h-[17px]">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                                </svg>
                                <span>{(data?.averageScore || data?.meanScore) ? (data.averageScore || data.meanScore) / 10 : 'N/A'}</span>
                                <span className={styles.scoreDivider}>|</span>
                                <span className={data?.status === 'RELEASING' ? styles.activestatus : styles.notactive}>
                                    {data?.status}
                                </span>
                            </span>
                        </div>

                        <div className={`${styles.genreRow} sm:justify-start`}>
                            {data?.genres?.slice(0, 3).map((genre, index) => (
                                <span key={index} className={styles.genreBadge}>{genre}</span>
                            ))}
                        </div>

                        <div className='flex flex-row flex-wrap items-center justify-center sm:justify-start gap-2.5 w-full mt-3 sm:mt-4 px-0'>
                            {isAnime ? (
                                <AnimeRouteLink
                                    className={`${styles.detailswatch} flex-1 sm:flex-none justify-center`}
                                    style={{ backgroundColor: accentColor, color: '#fff' }}
                                    href={url ?? ''}
                                    anime={data}
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 mr-1.5">
                                        <path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.33 2.779-1.643l11.54 6.348c1.295.712 1.295 2.573 0 3.285L7.28 19.991c-1.25.687-2.779-.217-2.779-1.643V5.653z" clipRule="evenodd" />
                                    </svg>
                                    {list !== null && list?.status === 'COMPLETED'
                                        ? 'Rewatch'
                                        : list !== null && list?.progress > 0
                                            ? `Ep ${list.progress + 1}`
                                            : 'Play'}
                                </AnimeRouteLink>
                            ) : (
                                <button className={`${styles.detailswatch} flex-1 sm:flex-none justify-center opacity-40 bg-black cursor-not-allowed`} disabled>
                                    Read Now
                                </button>
                            )}

                            <Button
                                className={`${styles.detailsaddlist} flex-1 sm:flex-none justify-center bg-white text-green-600 font-bold gap-1.5`}
                                onPress={Handlelist}
                            >
                                {list && list?.status !== null ? (
                                    <><Pencil size={16} strokeWidth={2.5} />Edit List</>
                                ) : (
                                    <><Plus size={16} strokeWidth={2.5} />Add to List</>
                                )}
                            </Button>



                            {/* Read Manga link */}
                            {process.env.NEXT_PUBLIC_SHOW_MANGA === 'on' && mangaId && (
                                <Link
                                    href={`/manga/anilist-${mangaId}`}
                                    className="px-4 py-2 bg-[#202020] hover:bg-[#252525] text-white rounded-xl font-bold text-sm hover:scale-105 transition-transform flex items-center gap-2 border border-white/5"
                                >
                                    <Image src="/anireads.svg" alt="Anireads" width={18} height={18} />
                                    read manga
                                </Link>
                            )}

                            <div className='flex items-center justify-center'>
                                <ShareButton
                                    animeData={data}
                                    className="p-3 bg-white/5 hover:bg-white/10 rounded-xl transition-colors text-white/70 hover:text-white border border-white/10 flex items-center justify-center h-[42px] w-[42px] sm:h-[46px] sm:w-[46px]"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {user && openlist && (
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
            )}
        </>
    );
}

export default AnimeDetailsTop;
