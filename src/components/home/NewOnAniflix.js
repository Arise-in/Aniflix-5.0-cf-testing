"use client";
import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getAniflixDataClient } from '@/utils/aniflixFetcher';

export default function NewOnAniflix() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const rowRef = useRef(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const latestRes = await fetch('https://new-on-aniflix.vercel.app/api/latest?get=10');
        const latest = await latestRes.json();
        const aniflixData = await getAniflixDataClient();
        
        const enriched = latest.map(item => {
          const match = aniflixData.find(ani => ani.cid.includes(String(item.fld_id)));
          return { ...item, ...match };
        }).filter(item => item.name);

        setData(enriched);
        setLoading(false);
      } catch (error) {
        console.error('Error fetching New On Aniflix:', error);
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading || data.length === 0) return null;

  return (
    <div className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-8">
      <h2 className="text-white text-2xl font-bold mb-4 ml-2 border-l-4 border-red-500 pl-2">New On Aniflix</h2>
      <div ref={rowRef} className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
        {data.map((item, index) => (
          <Link href={item.anilist_id ? `/anime/info/${item.anilist_id}` : `/anime/info/a${item.aid}`} key={index} className="flex-none w-[280px] md:w-[320px]">
            <div className="relative group rounded-lg overflow-hidden bg-[#18181b] aspect-video">
              {(item.banner || item.poster) ? (
                <Image
                  src={
                    (item.banner && item.banner.length > 0)
                      ? (item.banner[1] || item.banner[2] || item.banner[0])
                      : (item.poster && item.poster.length > 0 ? item.poster[0] : '')
                  }
                  alt={item.name}
                  fill
                  sizes="(max-width: 768px) 280px, 320px"
                  loading="lazy"
                  className="object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full bg-[#27272a]" />
              )}
              <div className="absolute top-0 right-0 bg-black/60 text-white px-2 py-1 rounded-bl-lg text-xs flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-green-500"></span>
                {item.ep ? `Episode ${item.ep}` : 'New Episode'}
              </div>
              <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black to-transparent">
                <p className="text-white font-semibold truncate">{item.name}</p>
                <p className="text-gray-300 text-xs truncate">{item.genre?.slice(0, 2).join(' • ')}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
