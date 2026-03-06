import React, { useRef, useEffect } from 'react'
import Link from 'next/link'
import styles from '../../styles/Epimglist.module.css'

function EpNumList({ data, epdata, defaultProvider, subtype, epnum }) {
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
                      const effectiveSubtype = episode?.isHindi ? 'hindi' : subtype;
                      return (
                      <Link
                          href={`/anime/watch/${data?.id}/${episode?.number}?host=${(defaultProvider || '').toUpperCase()}&type=${effectiveSubtype}&epid=${episode?.id || episode?.episodeId || ''}`}
                          key={episode?.id || episode?.episodeId || episode?.number}
                      >
                        <div
                            ref={parseInt(epnum) === episode.number ? activeRef : null}
                            className={`${episode.isFiller === true ? 'bg-yellow-900/40 text-yellow-200 ring-1 ring-yellow-500/40' : 'bg-[#67686f]/40'} ${styles.epdiv} ${parseInt(epnum) === episode.number ? styles.selectedEpnum : ''}`}
                        >
                            {episode.number}
                        </div>
                    </Link>
                      );
                })}
        </div>
    )
}

export default EpNumList
