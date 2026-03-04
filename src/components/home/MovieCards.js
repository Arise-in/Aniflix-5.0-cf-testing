"use client";
import React, { useRef, useState } from 'react';
import styles from '../../styles/Animecard.module.css';
import movieStyles from '../../styles/MovieCards.module.css';
import { useDraggable } from 'react-use-draggable-scroll';
import Link from 'next/link';
import Image from 'next/image';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import SectionHeading from './SectionHeading';

function MovieCards({ cardid, data, hindiIds = [] }) {
    const hindiSet = new Set(hindiIds);
    const containerRef = useRef();
    const { events } = useDraggable(containerRef);
    const [isLeftArrowActive, setIsLeftArrowActive] = useState(false);
    const [isRightArrowActive, setIsRightArrowActive] = useState(false);
    const animetitle = useStore(useTitle, (state) => state.animetitle);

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

    function containsEngChar(text) {
        const englishRegex = /[a-zA-Z!@#$%^&*()_+{}\[\]:;<>,.?~\\/-] /;
        return englishRegex.test(text);
    }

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
                <div className={movieStyles.movieCardContainer} id={cardid} {...events} ref={containerRef} onScroll={handleScroll}>
                    {data && data?.map((item) => {
                        const title = containsEngChar(item.title?.[animetitle]) ? item.title?.[animetitle] : item.title?.romaji;
                        return (
                            <Link href={`/anime/info/${item.id}`} key={item.id}>
                                <div className={movieStyles.movieCard}>
                                        <div className={movieStyles.movieImgContainer}>
                                            {hindiSet.has(String(item.id)) && (
                                                <div className={styles.hindiBadge} style={{ top: '8px', right: '8px', fontSize: '9px', padding: '2px 6px' }}>
                                                    Hindi
                                                </div>
                                            )}
                                            <div className={movieStyles.movieBadge}>
                                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect><line x1="7" y1="2" x2="7" y2="22"></line><line x1="17" y1="2" x2="17" y2="22"></line><line x1="2" y1="12" x2="22" y2="12"></line><line x1="2" y1="7" x2="7" y2="7"></line><line x1="2" y1="17" x2="7" y2="17"></line><line x1="17" y1="17" x2="22" y2="17"></line><line x1="17" y1="7" x2="22" y2="7"></line></svg>
                                            Movie
                                        </div>
                                        <div className={movieStyles.movieOverlay}>
                                            <span className={movieStyles.movieTitle}>{title}</span>
                                            <div className={movieStyles.movieMeta}>
                                                <span>{item.seasonYear || 'N/A'}</span>
                                                <span className={movieStyles.dot}>•</span>
                                                <span>{item.duration ? `${item.duration} min` : 'N/A'}</span>
                                                <span className={movieStyles.dot}>•</span>
                                                <span className={movieStyles.score}>{item.averageScore ? `${item.averageScore}%` : 'N/A'}</span>
                                            </div>
                                        </div>
                                        <Image
                                            src={item?.bannerImage || item?.coverImage?.extraLarge || item?.coverImage?.large}
                                            alt={title || 'Movie'}
                                            width={350}
                                            height={149}
                                            placeholder="blur"
                                            loading="eager"
                                            blurDataURL={item?.coverImage?.extraLarge || 'https://wallpapercave.com/wp/wp11913677.jpg'}
                                            className={`${movieStyles.movieImage} opacity-0 transition-all duration-500`}
                                            onLoad={(e) => e.target.classList.remove('opacity-0')}
                                        />
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                    {!data?.length && (
                        Array.from({ length: 8 }, (_, index) => (
                            <div key={index} className={movieStyles.movieCard}>
                                <div className={`${movieStyles.movieImgContainer} ${styles.pulse}`} style={{ animationDelay: `${(index + 2) * 0.3}s` }}></div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}

export default MovieCards;
