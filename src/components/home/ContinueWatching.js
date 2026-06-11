"use client"
import React, { useEffect, useState, useRef } from 'react'
import Image from 'next/image';
import { useDraggable } from 'react-use-draggable-scroll';
import { Popover, PopoverTrigger, PopoverContent } from "@nextui-org/react";
import { useRouter } from 'next-nprogress-bar';
import { toast } from 'sonner'

import { motion, AnimatePresence } from 'framer-motion';
import { deleteEpisodes, getWatchHistory } from '@/lib/EpHistoryfunctions';
import SectionHeading from './SectionHeading';
import { useTransition } from '@/components/providers/TransitionContext';
import { buildWatchUrl, normalizeWatchType } from '@/utils/watchUrl';
import { useClientRouter } from '@/lib/clientRouter';

import { useAuth } from '@/components/providers/AuthContext';
import { useSettings } from '@/lib/store';
import { filterContentList } from '@/lib/contentFilter';

function ContinueWatching() {
    const containerRef = useRef();
    const { events } = useDraggable(containerRef);
    const [storedData, setStoredData] = useState([]);
    const [loading, setloading] = useState(true);
    const [isNavigating, setIsNavigating] = useState(null);
    const { user, userProfile } = useAuth();
    const hideAdultContent = useSettings((state) => state.settings?.hideAdultContent ?? false);
    const { navigate } = useClientRouter();
    const { triggerTransition } = useTransition();
    const cardRefs = useRef({});

    function filterHistory(history) {
        const sortedData = history.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        const filteredHistory = sortedData.reduce((acc, curr) => {
            if (curr.epId !== null && !acc.find(item => item.aniId === curr.aniId)) {
                acc.push(curr);
            }
            return acc;
        }, []);
        return filteredHistory;
    }

    function removeFromLocalStorage(id) {
        const history = JSON.parse(localStorage.getItem('vidstack_settings')) || {};
        if (history[id]) {
            delete history[id];
            localStorage.setItem('vidstack_settings', JSON.stringify(history));
        }
    }


    useEffect(() => {
        const fetchData = async () => {
            if (typeof window !== 'undefined') {
                const identifier = userProfile?.username || user?.displayName;
                if (identifier) {
                    const history = await getWatchHistory(identifier);

                    if (history?.length > 0) {
                        const data = filterContentList(filterHistory(history), hideAdultContent);
                        setStoredData(data);
                    }
                    setloading(false);
                }
                else {
                    const data = JSON.parse(localStorage.getItem('vidstack_settings'));
                    if (data) {
                        const mappedValues = Object.keys(data).map((key) => data[key]);
                        const sortedData = mappedValues.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
                        setStoredData(filterContentList(sortedData, hideAdultContent));
                    }
                    setloading(false)
                }
            }
        };

        fetchData();
    }, [user, userProfile, hideAdultContent]);


    async function RemovefromHistory(id, aniTitle) {
        try {
            const data = {};
            if (id) {
                data.aniId = id;
            }
            const identifier = userProfile?.username || user?.displayName;
            if (identifier) {
                const response = await deleteEpisodes(data, identifier);
                if (response) {
                    const { remainingData, deletedData } = response;
                    toast.success(`${aniTitle}`, {
                        description: `Successfully removed ${deletedData?.deletedCount || 0} episode${deletedData?.deletedCount > 1 ? 's' : ''}`,
                    });
                    if (remainingData?.length > 0) {
                        const data = filterContentList(filterHistory(remainingData), hideAdultContent);
                        setStoredData(data);
                    } else {
                        setStoredData([]);
                    }
                    removeFromLocalStorage(id);
                } else {
                    toast.error('Failed to remove anime from history. Please try again later.');
                }
            }
            else {
                removeFromLocalStorage(id);
                toast.success(`${aniTitle}`, {
                    description: `Removed anime from watch history.`,
                });
                setStoredData((prevData) => filterContentList(prevData.filter(item => item.aniId !== id), hideAdultContent));
            }
        } catch (error) {
            toast.error('Failed to remove anime from history');
        }
    };

    const handlePlay = (anime) => {
        const id = anime.aniId || anime.id;
        setIsNavigating(id);
        const watchType = normalizeWatchType(anime?.subtype);
        const url = buildWatchUrl({
            animeId: id,
            episodeNumber: anime?.epNum || anime?.epnum,
            type: watchType,
            server: anime?.provider || null,
        });

        // Capture the card's bounding rect for the shared-element transition
        const cardEl = cardRefs.current[id];
        const rect = cardEl?.getBoundingClientRect() ?? null;
        const image = anime?.image || '';
        const title = `${anime?.aniTitle} • EP ${anime?.epNum || anime?.epnum}`;

        // Fire the overlay and navigate simultaneously
        triggerTransition({ rect, image, title, url });
        navigate(url);
    };


    function formatTime(totalSeconds) {
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = Math.floor(totalSeconds % 60);

        const formattedMinutes = minutes < 10 ? `0${minutes}` : `${minutes}`;
        const formattedSeconds = seconds < 10 ? `0${seconds}` : `${seconds}`;

        const formattedTime = `${formattedMinutes}:${formattedSeconds}`;
        return formattedTime;
    }

    if (!loading && storedData.length === 0) {
        return <div {...events} ref={containerRef}></div>;
    }

    return (
        <div className='flex flex-col mb-6 md:mb-5 overflow-hidden'>
            <div className="flex items-center justify-between mb-2">
                <SectionHeading title="Continue Watching" />
            </div>
            <div className="flex items-center flex-nowrap scrollbar-hide overflow-x-auto gap-5 pl-3 xl:pl-0 pb-4" {...events} ref={containerRef}>
                {!loading && storedData?.map((anime) => (
                    <motion.div
                        key={anime?.aniId || anime?.id}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="flex flex-col gap-2 shrink-0 cursor-pointer relative group/item"
                    >
                        <Popover placement="bottom-end" offset={10} radius={"sm"}>
                            <PopoverTrigger>
                                <button className="absolute bg-white py-1 rounded-md flex flex-col gap-1 z-20 top-3 right-3 transition-all duration-200 ease-out md:opacity-0 group-hover/item:opacity-100 scale-90 group-hover/item:scale-100 group-hover/item:visible visible opacity-100 md:invisible shadow-xl shadow-black outline-none ">
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="black" className="w-[18px] h-[18px]">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 12.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 18.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z" />
                                    </svg>
                                </button>
                            </PopoverTrigger>
                            <PopoverContent className="px-2 py-2 w-[180px] bg-[#121212] ">
                                {(titleProps) => (
                                    <div className="flex flex-col w-full">
                                        <span className='w-full hover:bg-white/5 rounded-md text-[13px] font-medium transition-colors'>
                                            <button className='py-2.5 px-3 w-full text-left outline-none  text-red-500' onClick={() => RemovefromHistory(anime.aniId || anime.id, anime.aniTitle)}>Remove Tracking</button>
                                        </span>
                                        {anime?.nextepId &&
                                            <span className='hover:bg-white/5 rounded-md text-[13px] font-medium transition-colors'>
                                                <button className='px-3 py-2.5 w-full text-left  outline-none text-white'
                                                    onClick={() => {
                                                        const nextType = normalizeWatchType(anime?.subtype);
                                                        navigate(buildWatchUrl({
                                                            animeId: anime?.aniId || anime?.id,
                                                            episodeNumber: anime?.nextepNum || anime?.epnum,
                                                            type: nextType,
                                                            server: anime?.provider || null,
                                                        }));
                                                    }}
                                                >Play Next Episode</button>
                                            </span>
                                        }
                                    </div>
                                )}
                            </PopoverContent>
                        </Popover>

                        <motion.div
                            layoutId={anime?.aniId || anime?.id}
                            ref={(el) => { if (el) cardRefs.current[anime?.aniId || anime?.id] = el; }}
                            animate={isNavigating === (anime?.aniId || anime?.id) ? { scale: 0.97, opacity: 0.6 } : {}}
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            transition={{ type: "spring", damping: 20, stiffness: 300 }}
                            onClick={() => handlePlay(anime)}
                            className="relative w-[280px] sm:w-[320px] md:w-[360px] aspect-video group overflow-hidden rounded-2xl  hover:border-primary/40 transition-all duration-400 shadow-2xl"
                        >
                            <div className="overflow-hidden w-full h-full">
                                <Image src={anime?.image || ''} alt={anime?.aniTitle} width={400} height={225} className="w-full h-full object-cover group-hover/item:scale-[1.1] duration-700 ease-out transition-transform" />
                            </div>
                            <div className="top-0 w-full h-full bg-gradient-to-t from-black/95 via-black/40 to-transparent transition-opacity duration-300 absolute z-5" />

                            <div className="absolute inset-0 flex items-center justify-center z-10 opacity-0 group-hover:opacity-100 transition-all duration-500 scale-90 group-hover:scale-100">
                                <div className="bg-primary shadow-[0_0_30px_rgba(var(--primary-color),0.4)] rounded-full p-4  transform hover:scale-110 transition-transform">
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="white" viewBox="0 0 24 24" className="w-8 h-8">
                                        <path d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347c-.75.412-1.667-.13-1.667-.986V5.653Z" />
                                    </svg>
                                </div>
                            </div>

                            <div className="absolute bottom-5 left-0 px-5 py-2 text-white flex gap-2 items-center z-10 w-full">
                                <div className="flex flex-col w-full">
                                    <span className="text-[15px] font-extrabold line-clamp-1 tracking-tight">{anime?.aniTitle}</span>
                                    <div className="flex items-center gap-2 mt-0.5">
                                        <span className="text-[11px] text-white/50 font-bold uppercase tracking-widest">
                                            EP {anime?.epNum || anime?.epnum}
                                        </span>
                                        <span className="w-1 h-1 rounded-full bg-white/20"></span>
                                        <span className="text-[11px] text-primary font-extrabold uppercase tracking-widest">
                                            {formatTime(anime?.timeWatched)} / {formatTime(anime?.duration)}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/10 z-10 overflow-hidden">
                                <div
                                    className="h-full bg-primary shadow-[0_0_10px_rgba(var(--primary-color),0.5)] transition-all duration-500"
                                    style={{ width: `${(anime.timeWatched / anime.duration) * 100}%` }}
                                />
                            </div>
                        </motion.div>
                    </motion.div>
                ))}
                {loading && (
                    Array.from({ length: 8 }).map((_, index) => {
                        let displayClass = "";
                        if (index >= 6) {
                            displayClass = "hidden lg:block";
                        } else if (index >= 3) {
                            displayClass = "hidden md:block";
                        }
                        return (
                            <div
                                key={index}
                                className={`relative w-[280px] sm:w-[320px] md:w-[360px] aspect-video transition-opacity duration-300 ease-in-out shrink-0 ${displayClass}`}
                            >
                                <div className="w-full h-full">
                                    <div className="w-full h-full skel rounded-2xl" />
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    )
}

export default ContinueWatching
