"use client";
import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import MediaCard from './MediaCard';
import Link from 'next/link';

function AniListLists({ lists, session }) {
    const statusOrder = ['Watching', 'Completed', 'Paused', 'Dropped', 'Planning', 'Rewatching'];
    
    const sortedLists = [...(lists || [])].sort((a, b) => {
        const aIndex = statusOrder.indexOf(a?.name);
        const bIndex = statusOrder.indexOf(b?.name);
        return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
    });

    const [activeTab, setActiveTab] = useState(
        sortedLists.find(tab => tab?.name === "Watching") || sortedLists[0]
    );

    const handleClick = (e, tab) => {
        e.preventDefault();
        setActiveTab(tab);
    };

    const isSelected = (tab) => activeTab?.name === tab?.name;

    const getStatusColor = (status) => {
        const colors = {
            'Watching': 'bg-green-500',
            'Completed': 'bg-blue-500',
            'Paused': 'bg-yellow-500',
            'Dropped': 'bg-red-500',
            'Planning': 'bg-purple-500',
            'Rewatching': 'bg-cyan-500',
        };
        return colors[status] || 'bg-gray-500';
    };

    if (!lists || lists.length === 0) {
        return (
            <div className="bg-[#1a1a1a] rounded-xl p-8 text-center mb-8">
                <p className="text-gray-400">No anime lists found. Start adding anime to your lists on AniList!</p>
                <Link 
                    href="https://anilist.co/search/anime" 
                    target="_blank"
                    className="inline-block mt-4 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                    Browse Anime
                </Link>
            </div>
        );
    }

    return (
        <div className="mb-8">
            <h2 className="text-xl font-bold text-white mb-4">Anime Lists</h2>
            
            <div className="flex mb-4 flex-nowrap overflow-x-auto scrollbar-hide bg-[#1a1a1a] rounded-xl p-2">
                {sortedLists.map((tab) => (
                    <button
                        key={tab.name}
                        onClick={(e) => handleClick(e, tab)}
                        className={`
                            relative px-4 py-2 mx-1 rounded-lg text-sm font-medium whitespace-nowrap transition-all
                            ${isSelected(tab) 
                                ? 'bg-[#2a2a2a] text-white' 
                                : 'text-gray-400 hover:text-white hover:bg-[#2a2a2a]/50'
                            }
                        `}
                    >
                        <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${getStatusColor(tab.name)}`} />
                            {tab.name}
                            <span className="text-xs text-gray-500">({tab?.entries?.length})</span>
                        </div>
                    </button>
                ))}
            </div>

            <AnimatePresence mode="wait">
                <motion.div
                    key={activeTab?.name || "empty"}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                >
                    {activeTab?.entries?.length > 0 ? (
                        <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-2 sm:gap-3 lg:gap-4 !gap-y-8">
                            {activeTab.entries
                                .slice()
                                .sort((a, b) => b.updatedAt - a.updatedAt)
                                .map((anime) => (
                                    <MediaCard key={anime.id} anime={anime} session={session} />
                                ))}
                        </div>
                    ) : (
                        <div className="bg-[#1a1a1a] rounded-xl p-8 text-center">
                            <p className="text-gray-400">No anime in this list</p>
                        </div>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    );
}

export default AniListLists;
