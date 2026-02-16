"use client";
import React, { useEffect, useRef, useState } from 'react';
import styles from '../../styles/Animecard.module.css';
import { useDraggable } from 'react-use-draggable-scroll';
import Link from 'next/link';
import ItemContent from '../CardComponent/ItemContent';
import { getRecentEpisodes } from '@/lib/getData';
import SectionHeading from './SectionHeading';

function RecentEpisodes({ cardid, data: propData }) {
    const containerRef = useRef();
    const { events } = useDraggable(containerRef);
    const [isLeftArrowActive, setIsLeftArrowActive] = useState(false);
    const [isRightArrowActive, setIsRightArrowActive] = useState(false);
    const [data, setData] = useState([]);

    useEffect(() => {
        if (propData) {
            setData(propData);
        } else {
            const getRecent = async () => {
                const response = await getRecentEpisodes();
                setData(response);
            };
            getRecent();
        }
    }, [propData]);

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
        smoothScroll(500);
    }

    const getAnimeId = (item) => {
        return item.anilistId || item.id;
    };

    return (
        <div className={styles.animecard}>
            <SectionHeading title={cardid} />
            <div className={styles.animeitems}>
                <span className={`${styles.leftarrow} ${isLeftArrowActive ? styles.active : styles.notactive}`}>
                    <svg onClick={scrollLeft} xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mb-4"><path d="m15 18-6-6 6-6"></path></svg>
                </span>
                <span className={`${styles.rightarrow} ${isRightArrowActive ? styles.active : styles.notactive}`}>
                    <svg onClick={scrollRight} xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mb-4"><path d="m9 18 6-6-6-6"></path></svg>
                </span>
                <div className={`${styles.cardcontainer} ${cardid === "Recently Updated" ? styles.recentlyUpdatedGrid : ""}`} id={cardid} {...events} ref={containerRef} onScroll={handleScroll}>
                    {data && data?.map((item) => {
                        const animeId = getAnimeId(item);
                        const anime = {
                            id: animeId,
                            coverImage: item?.poster || item?.coverImage || '',
                            bannerImage: item?.banner || '',
                            title: {
                                romaji: item.name || item.title?.romaji || '',
                                english: item.name || item.title?.english || ''
                            },
                            status: item.type || item.status || '',
                            format: item.type || item.format || '',
                            latestEpisode: item?.latestEpisode || '',
                            totalEpisodes: (item?.episodes?.sub > 10000 ? 0 : item?.episodes?.sub || 0) + (item?.episodes?.dub > 10000 ? 0 : item?.episodes?.dub || 0) || item?.totalEpisodes || '',
                            currentEpisode: item?.episodes?.sub || item?.episodes?.dub || item?.currentEpisode || '',
                            genres: item.genres || []
                        };
                        
                        // Robust latestEpisode detection
                        let latestEpisode = item?.latestEpisode || '';
                        if (!latestEpisode && item?.id && (item?.episodes?.sub || item?.episodes?.dub)) {
                            const epId = item.episodes.sub || item.episodes.dub;
                            // If it looks like an ID (large number), construct the epid
                            if (typeof epId === 'number' && epId > 10000) {
                                latestEpisode = `${item.id}?ep=${epId}`;
                            } else if (typeof epId === 'string' && epId.includes('?ep=')) {
                                latestEpisode = epId;
                            }
                        }

                        const isLandscape = cardid === "Recently Updated";
                        const watchUrl = `/anime/watch/${animeId}/${anime?.currentEpisode}?host=ZORO&type=sub`;

                        return (
                            latestEpisode !== '' ? (
                                <Link href={watchUrl} key={item.id}>
                                    <ItemContent anime={anime} cardid={cardid} landscape={isLandscape} />
                                </Link>
                            ) : (
                                <Link href={`/anime/info/${animeId}`} key={item.id}>
                                    <ItemContent anime={anime} cardid={cardid} landscape={isLandscape} />
                                </Link>
                            )
                        );
                    })}
                    {!data?.length && (
                        Array.from({ length: 15 }, (_, index) => (
                            <div key={index} className={`${styles.carditem} ${styles.loading} ${cardid === "Recently Updated" ? "!w-[240px] !h-[135px]" : ""}`}>
                                <div
                                    className={`${styles.cardimgcontainer} ${styles.pulse} h-full`}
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

export default RecentEpisodes;
