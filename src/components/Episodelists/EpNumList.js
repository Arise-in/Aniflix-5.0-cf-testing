import React, { useRef, useEffect } from 'react'
import Link from 'next/link'
import styles from '../../styles/Epimglist.module.css'

function EpNumList({ data, epdata, defaultProvider, subtype, epnum, hindiEpisodes = [] }) {
    const activeRef = useRef(null);

    useEffect(() => {
        if (activeRef.current) {
            activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [epnum, epdata]);

    if (!epdata) return null;

    return (
        <div className={styles.epnumlistcontainer}>
            {epdata
                .slice()
                .map((episode) => {
                    const isHindi = hindiEpisodes.includes(episode.number);
                    return (
                        <Link
                            href={`/anime/watch/${data?.id}/${episode?.number}?host=${(defaultProvider || '').toUpperCase()}&type=${subtype}&epid=${episode?.id || episode?.episodeId}`}
                            key={episode?.id || episode?.episodeId}
                        >
                            <div
                                ref={parseInt(epnum) === episode.number ? activeRef : null}
                                className={`relative ${episode.isFiller === true ? 'bg-yellow-900/40 text-yellow-200 ring-1 ring-yellow-500/40' : 'bg-[#67686f]/40'} ${styles.epdiv} ${parseInt(epnum) === episode.number ? styles.selectedEpnum : ''}`}
                            >
                                {episode.number}
                                {isHindi && (
                                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-orange-600 rounded-full border border-black/50 z-10 flex items-center justify-center text-[6px] text-white font-bold">
                                        H
                                    </span>
                                )}
                            </div>
                        </Link>
                    );
                })}
        </div>
    )
}

export default EpNumList
