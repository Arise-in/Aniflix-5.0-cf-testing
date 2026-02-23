"use client"
import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image'
import styles from '../../styles/Epimglist.module.css'
import Link from 'next/link'

function EpisodeContentCard({ episode, data, defaultProvider, subtype, epnum, isWatched, getProxiedUrl }) {
  const imageUrl = episode?.img || episode?.image || data?.bannerImage || data?.coverImage?.extraLarge;
  const fallbackSrc = data?.bannerImage || data?.coverImage?.extraLarge;
  const [imgSrc, setImgSrc] = useState(getProxiedUrl(imageUrl));

    return (
      <Link
          href={`/anime/watch/${data?.id}/${episode?.number}?host=${(defaultProvider || "").toUpperCase()}&type=${subtype}&epid=${episode?.id || episode?.episodeId}`}
        key={episode?.id || episode?.episodeId}
        className={`relative flex flex-row items-center transition-all duration-300 ease-out hover:scale-[0.985] rounded-lg my-[5px] ${episode?.isFiller === true ? 'bg-amber-900/30' : 'bg-[#18181b] hover:bg-[#27272c]'} ${episode.number === parseInt(epnum) ? 'scale-[0.99] ring-1 opacity-60 hover:bg-[#18181b] pointer-events-none hover:shadow-lg ring-white' : ''} ${isWatched ? 'opacity-80' : ''}`}
      >

      <div className={styles.epcondiv}>
        <Image 
          src={imgSrc} 
          alt={episode?.title} 
          width={200} 
          height={200} 
          className={styles.epimgcon} 
          quality={100}
          onError={() => {
            const fallback = getProxiedUrl(fallbackSrc);
            if (imgSrc !== fallback) {
              setImgSrc(fallback);
            }
          }}
        />
        {parseInt(epnum) === episode.number && (
          <div className={styles.epimgplayico}>
            <svg xmlns="http://www.w3.org/2000/svg" className={`play-buttonicon w-7 h-7 ${styles.play}`} viewBox="0 0 24 24"><path fill="currentColor" d="M21.409 9.353a2.998 2.998 0 0 1 0 5.294L8.597 21.614C6.534 22.737 4 21.277 4 18.968V5.033c0-2.31 2.534-3.769 4.597-2.648z" /></svg>
          </div>
        )}
        <span className={styles.epimgnumber}>{"EP " + episode?.number}</span>
        <span
          className={`absolute bottom-0 left-2 right-2 h-0.5 rounded-xl bg-red-600 z-10 `}
          style={{
            width: `${isWatched ? '92%' : '0'}`,
          }}
        />
      </div>
      <div className={styles.epimgright}>
        {episode?.isFiller === true &&
          <span className='absolute top-0 right-0 p-1 px-2 text-xs bg-amber-500 text-white font-bold z-10 flex items-center gap-1 rounded-tr-xl rounded-bl-xl'>
            <svg className="w-5 h-5 opacity-70" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
              <path d="M12,4 C8.13401,4 5,7.13401 5,11 L5,19.6207 C5,19.9257 5.32764,20.1185 5.59426,19.9703 L6.53669,19.4468 C7.75977,18.7673 9.249,18.7762 10.4638,19.4704 L11.0077,19.7812 C11.6226,20.1326 12.3774,20.1326 12.9923,19.7812 L13.5362,19.4704 C14.751,18.7762 16.2402,18.7673 17.4633,19.4468 L18.4057,19.9703 C18.6724,20.1185 19,19.9257 19,19.6207 L19,11 C19,7.13401 15.866,4 12,4 Z M3,11 C3,6.02944 7.02944,2 12,2 C16.9706,2 21,6.02944 21,11 L21,19.6207 C21,21.4506 19.0341,22.6074 17.4345,21.7187 L16.492,21.1951 C15.8805,20.8553 15.1359,20.8598 14.5285,21.2069 L13.9846,21.5177 C12.7548,22.2204 11.2452,22.2204 10.0154,21.5177 L9.47154,21.2069 C8.86413,20.8598 8.11951,20.8553 7.50797,21.1951 L6.56554,21.7187 C4.96587,22.6074 3,21.4506 3,19.6207 L3,11 Z M10.5,10.5 C10.5,11.3284 9.82843,12 9,12 C8.17157,12 7.5,11.3284 7.5,10.5 C7.5,9.67157 8.17157,9 9,9 C9.82843,9 10.5,9.67157 10.5,10.5 Z M15,12 C15.8284,12 16.5,11.3284 16.5,10.5 C16.5,9.67157 15.8284,9 15,9 C14.1716,9 13.5,9.67157 13.5,10.5 C13.5,11.3284 14.1716,12 15,12 Z" />
            </svg>
            FILLER
          </span>
        }
        <div className={styles.epimgtitle}>{episode?.number}. {episode?.title || "Episode " + episode?.number}</div>
        <div className={styles.epimgdescription}>{episode?.description}</div>
      </div>
    </Link>
  )
}

function EpImgContent({ data, epdata, defaultProvider, subtype, epnum, progress }) {
  const scrollContainerRef = useRef(null);
  const targetRef = useRef(null);

  const getProxiedUrl = (url) => {
    return url;
  };

  return (
    <div className={styles.epimgcondiv}>
      {epdata?.map((episode) => {
        const isWatched = parseInt(progress) >= episode.number;
        return (
          <EpisodeContentCard
            key={episode?.id || episode?.episodeId}
            episode={episode}
            data={data}
            defaultProvider={defaultProvider}
            subtype={subtype}
            epnum={epnum}
            isWatched={isWatched}
            getProxiedUrl={getProxiedUrl}
          />
        );
      })}
    </div>
  )
}

export default EpImgContent;
