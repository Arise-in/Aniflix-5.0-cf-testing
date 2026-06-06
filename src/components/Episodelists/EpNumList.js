import React, { useRef, useEffect, memo } from 'react'
import Link from 'next/link'
import styles from '../../styles/Epimglist.module.css'
import { buildWatchUrl } from '@/utils/watchUrl'

function EpNumList({ data, epdata, defaultProvider, subtype, epnum, onEpisodeSelect = null, autoScroll = true }) {
    const activeRef = useRef(null);

    useEffect(() => {
        if (autoScroll && activeRef.current) {
            activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [autoScroll, epnum, epdata]);

    const containerRef = useRef(null);

    const handleWheel = (e) => {
        const el = containerRef.current;
        if (!el) return;
        const { scrollTop, scrollHeight, clientHeight } = el;
        const isAtTop = e.deltaY < 0 && scrollTop <= 0;
        const isAtBottom = e.deltaY > 0 && scrollTop + clientHeight >= scrollHeight - 1;
        if (!isAtTop && !isAtBottom) {
            e.stopPropagation();
        }
    };

    if (!epdata) return null;

    return (
        <div 
            className={styles.epnumlistcontainer}
            ref={containerRef}
            onWheel={handleWheel}
        >
            {epdata
                .map((episode) => {
                    const effectiveSubtype = episode?.preferredWatchType || (episode?.isHindi ? 'hindi' : subtype);
                    const watchHref = buildWatchUrl({
                        animeId: data?.id,
                        episodeNumber: episode?.number,
                        type: effectiveSubtype,
                        server: effectiveSubtype === 'hindi' ? defaultProvider : null,
                        episodeId: episode?.id || episode?.episodeId || null,
                    });
                    const nextEp = data?.nextAiringEpisode?.episode;
                    const isReleased = nextEp ? Number(episode.number) < Number(nextEp) : true;
                    return (
                        <Link
                            href={isReleased ? watchHref : '#'}
                            key={`${data.id}-${episode.number}`}
                            onClick={(event) => {
                                if (!isReleased) {
                                    event.preventDefault();
                                    return;
                                }
                                if (onEpisodeSelect) {
                                    event.preventDefault();
                                    onEpisodeSelect(episode, watchHref);
                                }
                            }}
                            className={!isReleased ? 'cursor-not-allowed pointer-events-none opacity-55' : ''}
                            title={!isReleased ? 'Episode not released yet' : undefined}
                        >
                            <div
                                ref={parseInt(epnum) === episode.number ? activeRef : null}
                                className={`${episode.isFiller === true ? 'bg-yellow-900/40 text-yellow-200 ring-1 ring-yellow-500/40' : 'bg-[#67686f]/40'} ${styles.epdiv} ${parseInt(epnum) === episode.number ? styles.selectedEpnum : ''} ${!isReleased ? 'saturate-[0.7]' : ''}`}
                            >
                                {episode.number}
                            </div>
                        </Link>
                    );
                })}
        </div>
    )
}

export default memo(EpNumList)
