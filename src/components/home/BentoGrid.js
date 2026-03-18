"use client";
import React from 'react';
import Link from 'next/link';
import { MotionDiv } from '@/utils/MotionDiv';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { Play, Info, Calendar, Star, ChevronRight } from 'lucide-react';
import SectionHeading from './SectionHeading';

import ImageWithFallback from '@/components/ImageWithFallback';

const BentoGrid = ({ trending, popular, seasonal, movies, hindiIds = [] }) => {
    const hindiSet = new Set(hindiIds);
    const animetitle = useStore(useTitle, (state) => state.animetitle);

    if (!trending || trending.length === 0) return null;

    // Helper to get consistent data
    const getAnimeData = (anime) => ({
        id: anime.id,
        title: anime.title?.[animetitle] || anime.title?.romaji || anime.name,
        image: anime.bannerImage || anime.coverImage?.extraLarge || anime.poster,
        poster: anime.coverImage?.extraLarge || anime.poster,
        description: anime.description?.replace(/<.*?>/g, '').slice(0, 150) + '...',
        rating: anime.averageScore ? (anime.averageScore / 10).toFixed(1) : '8.5',
        year: anime.startDate?.year || '2024',
        episodes: anime.episodes || '??'
    });

    const items = [
        // Large Banner (Trending #1)
        { 
            ...getAnimeData(trending[0]), 
            className: "md:col-span-2 md:row-span-2 col-span-1 row-span-1 h-[300px] md:h-full",
            type: 'banner' 
        },
        // Tall Poster (Popular #1)
        { 
            ...getAnimeData(popular[0]), 
            className: "md:col-span-1 md:row-span-3 col-span-1 row-span-1 h-[400px] md:h-full",
            type: 'poster' 
        },
        // Seasonal Small
        { 
            ...getAnimeData(seasonal[0]), 
            className: "md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full",
            type: 'mini' 
        },
        // Trending Small
        { 
            ...getAnimeData(trending[1]), 
            className: "md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full",
            type: 'mini' 
        },
        // Movie Wide
        { 
            ...getAnimeData(movies[0]), 
            className: "md:col-span-2 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full",
            type: 'wide' 
        },
        // Extra Seasonal
        { 
            ...getAnimeData(seasonal[1] || seasonal[0]), 
            className: "md:col-span-1 md:row-span-1 col-span-1 row-span-1 h-[200px] md:h-full",
            type: 'mini' 
        }
    ];

    return (
        <div className="w-full px-4 py-6">
            <div className="flex items-center justify-between mb-6">
                <SectionHeading title="Featured" />
                <Link href="/anime/popular" className="group flex items-center gap-2 text-sm font-medium text-white/50 hover:text-[#96daf0] transition-colors">
                    View Catalog <ChevronRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 md:grid-rows-3 gap-4 h-auto md:h-[900px]">
                {items.map((item, index) => (
                    <MotionDiv
                        key={item.id + index}
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: index * 0.1 }}
                        className={`relative group rounded-3xl overflow-hidden cursor-pointer shadow-2xl ${item.className}`}
                    >
                        <Link href={`/anime/info/${item.id}`} className="block w-full h-full">
                            {/* Background Image */}
                            <ImageWithFallback 
                                src={item.type === 'poster' ? item.poster : item.image} 
                                alt={item.title}
                                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                            />
                            
                                    {/* Overlay */}
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent opacity-80 transition-opacity group-hover:opacity-100" />
                                    
                                    {/* Hindi Badge */}
                                    {hindiSet.has(String(item.id)) && (
                                        <div className="absolute top-4 left-4 z-10 px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-black uppercase tracking-tighter shadow-lg border border-white/20 flex items-center gap-1.5">
                                            <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse shadow-[0_0_5px_white]" />
                                            Hindi
                                        </div>
                                    )}

                                    {/* Content */}
                            <div className="absolute inset-0 p-6 flex flex-col justify-end">
                                <div className="space-y-3 translate-y-4 group-hover:translate-y-0 transition-transform duration-500">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 rounded-md bg-[#96daf0]/20 border border-[#96daf0]/30 text-[#96daf0] text-[10px] font-bold uppercase tracking-wider backdrop-blur-md">
                                            {item.type === 'banner' ? 'Trending' : item.type === 'poster' ? 'Popular' : 'Pick'}
                                        </span>
                                        <div className="flex items-center gap-1 text-[#96daf0] text-xs font-bold">
                                            <Star size={12} fill="currentColor" />
                                            {item.rating}
                                        </div>
                                    </div>

                                    <h3 className={`font-bold text-white line-clamp-2 leading-tight ${item.type === 'banner' ? 'text-4xl' : 'text-xl'}`}>
                                        {item.title}
                                    </h3>

                                    {item.type === 'banner' && (
                                        <p className="text-white/60 text-sm line-clamp-2 max-w-xl">
                                            {item.description}
                                        </p>
                                    )}

                                    <div className="flex items-center gap-4 pt-2 opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                                        <div className="flex items-center gap-2 px-4 py-2 bg-white text-black rounded-full font-bold text-xs transition-transform hover:scale-105 active:scale-95">
                                            <Play size={14} fill="currentColor" />
                                            Watch Now
                                        </div>
                                        <div className="p-2 rounded-full bg-white/10 border border-white/20 text-white backdrop-blur-md hover:bg-white/20 transition-colors">
                                            <Info size={16} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </Link>
                    </MotionDiv>
                ))}
            </div>
        </div>
    );
};

export default BentoGrid;
