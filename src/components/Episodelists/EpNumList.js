import React from 'react'
import Link from 'next/link'
import styles from '../../styles/Epimglist.module.css'

function EpNumList({ data, epdata, defaultProvider, subtype, epnum }) {
    return (
        <div className={styles.epnumlistcontainer}>
            {epdata
                .slice()
                .map((episode) => (
                    <Link
                        href={`/anime/watch/${data?.id}/${episode?.number}?host=${defaultProvider.toUpperCase()}&type=${subtype}&epid=${episode?.id || episode?.episodeId}`}
                        key={episode?.id || episode?.episodeId}
                    >
                        <div className={`${episode.isFiller === true ? 'bg-yellow-900/40 text-yellow-200 ring-1 ring-yellow-500/40' : 'bg-[#67686f]/40'} ${styles.epdiv} ${parseInt(epnum) === episode.number ? styles.selectedEpnum : ''}`}>
                            {episode.number}</div>
                    </Link>
                ))}
        </div>
    )
}

export default EpNumList
