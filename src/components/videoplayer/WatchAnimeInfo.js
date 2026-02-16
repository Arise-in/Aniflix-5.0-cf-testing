"use client";
import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { Share2, Bookmark, Clock, Calendar, Play } from 'lucide-react';
import ShareButton from '@/components/ShareButton';
import Link from 'next/link';
import { findAniflixMatch } from '@/utils/aniflixFetcher';
import { Modal, ModalContent, ModalHeader, ModalBody, Button, useDisclosure } from "@nextui-org/react";
import Addtolist from '../details/Addtolist';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuthModal } from '@/components/AuthModal';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';

const WatchAnimeInfo = ({ data, epNum, epId, session }) => {
  const { user } = useAuth();
  const { openAuthModal } = useAuthModal();
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const [list, setList] = useState(null);
  const [openlist, setOpenlist] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [aniflixMatch, setAniflixMatch] = useState(null);
  
  const mangaId = data?.relations?.edges?.find(edge => 
    edge.node.type === 'MANGA' && 
    (edge.relationType === 'SOURCE' || edge.relationType === 'ADAPTATION')
  )?.node?.id || data?.relations?.edges?.find(edge => edge.node.type === 'MANGA')?.node?.id;

  useEffect(() => {
    const fetchlist = async () => {
      if (user && data?.id) {
        const listData = await firestoreService.getAnimeStatus(user.uid, data.id);
        setList(listData);
      }
    }
    fetchlist();
  }, [user, data?.id]);

  useEffect(() => {
    if (data) {
      const titles = [
        data.title?.[animetitle],
        data.title?.english,
        data.title?.romaji,
        data.title?.native
      ].filter(Boolean);
      
      const tryMatch = async () => {
        for (const t of titles) {
          const match = await findAniflixMatch(t);
          if (match) {
            setAniflixMatch(match);
            return;
          }
        }
        setAniflixMatch(null);
      };
      tryMatch();
    }
  }, [data, animetitle]);

  if (!data) return null;

  function Handlelist() {
    setOpenlist(!openlist);
  }

  // Find current episode data for sharing
  const episodesList = Array.isArray(data.episodes) ? data.episodes : [];
  const currentEpisode = episodesList.find(e => 
    String(e.number) === String(epNum) || e.id === epId
  );

  const episodeData = epNum ? {
    epNum: epNum,
    epId: epId,
    title: currentEpisode?.title || `Episode ${epNum}`,
    image: currentEpisode?.img || currentEpisode?.image || null,
    description: currentEpisode?.description || currentEpisode?.overview || null
  } : null;

  const title = data.title?.[animetitle] || data.title?.english || data.title?.romaji || data.title?.native;
  const description = data.description?.replace(/<[^>]*>?/gm, '') || "";
  const genres = data.genres || [];
  const format = data.format || "TV";
  const year = data.seasonYear || data.startDate?.year || "N/A";
  const episodes = typeof data.episodes === 'number' ? data.episodes : (Array.isArray(data.episodes) ? data.episodes.length : data.totalEpisodes || "?");
  const duration = data.duration ? `${data.duration}min` : "N/A";
  const coverImage = data.coverImage?.extraLarge || data.coverImage?.large || data.coverImage?.medium;

  return (
    <div className="bg-[#141414] rounded-2xl p-4 sm:p-6 shadow-2xl border border-white/5 mt-6 overflow-hidden">
      <div className="flex flex-col sm:flex-row gap-6 relative">
        {/* Left Side: Cover Image */}
        <div className="relative w-32 sm:w-44 flex-shrink-0 mx-auto sm:mx-0">
          <div className="aspect-[2/3] relative rounded-xl overflow-hidden shadow-[0_8px_24px_rgba(0,0,0,0.5)] border border-white/10">
            <Image
              src={coverImage}
              alt={title}
              fill
              className="object-cover"
            />
          </div>
        </div>

        {/* Right Side: Content */}
        <div className="flex-1 space-y-4">
          <div className="flex justify-between items-start gap-4">
            <h1 className="text-xl sm:text-2xl font-bold text-white leading-tight">
              {title}
            </h1>
            <div className="flex gap-2">
                 <ShareButton 
                  animeData={data} 
                  episodeData={episodeData}
                  className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors text-white/70 hover:text-white"
                />
              <button 
                onClick={Handlelist}
                className={`p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors ${list && list?.status !== null ? 'text-[#674795]' : 'text-white/70'} hover:text-white`}
              >
                <Bookmark size={20} fill={list && list?.status !== null ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          {/* Metadata */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/50">
            <span className="flex items-center gap-1">
              <Play size={14} className="text-blue-400" /> {format}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Calendar size={14} className="text-blue-400" /> {year}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              {episodes} episodes
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Clock size={14} className="text-blue-400" /> {duration}
            </span>
          </div>

          {/* Description */}
          <div className="relative">
            <motion.p 
              initial={false}
              animate={{ height: isExpanded ? 'auto' : '4.5rem' }}
              className="text-sm sm:text-base text-white/70 leading-relaxed overflow-hidden italic"
            >
              {description}
            </motion.p>
            {!isExpanded && description.length > 200 && (
              <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-[#141414] to-transparent pointer-events-none" />
            )}
            {description.length > 200 && (
              <button 
                onClick={() => setIsExpanded(!isExpanded)}
                className="text-white font-bold text-sm mt-1 hover:underline"
              >
                {isExpanded ? 'see less' : 'see more'}
              </button>
            )}
          </div>

              {/* Genres & Links */}
              <div className="flex flex-wrap gap-2 pt-2 items-center">
                {aniflixMatch && (
                  <Link 
                    href={`https://aniflix.in/anime/${aniflixMatch.aid}`}
                    target="_blank"
                    className="px-4 py-2 bg-[#202020] hover:bg-[#252525] text-white rounded-xl font-bold text-sm hover:scale-105 transition-transform flex items-center gap-2 border border-white/5"
                  >
                    <Image src="/aniflix.svg" alt="Aniflix" width={18} height={18} />
                    Watch hindi dubbed
                  </Link>
                )}

                    {mangaId && (
                      <Link 
                        href={`/manga/anilist-${mangaId}`}
                        className="px-4 py-2 bg-[#202020] hover:bg-[#252525] text-white rounded-xl font-bold text-sm hover:scale-105 transition-transform flex items-center gap-2 border border-white/5"
                      >
                      <Image src="/anireads.svg" alt="Anireads" width={18} height={18} />
                      read manga
                    </Link>
                  )}

                {genres.map((genre) => (
              <span 
                key={genre}
                className="px-3 py-1 rounded-lg border border-white/10 bg-white/5 text-[11px] sm:text-xs text-white/80 font-medium uppercase tracking-wider hover:bg-white/10 transition-colors cursor-default"
              >
                {genre}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Add to List Modal */}
      {user ? (
        <Modal 
          isOpen={openlist} 
          onOpenChange={Handlelist} 
          size="2xl" 
          backdrop="blur" 
          placement="center"
          scrollBehavior="inside"
          classNames={{
            base: "max-sm:m-0 max-sm:rounded-b-none max-sm:fixed max-sm:bottom-0",
            wrapper: "max-sm:items-end"
          }}
        >
          <ModalContent>
            {(onClose) => (
              <>
                <ModalHeader className="flex flex-col gap-1 border-b border-white/5 pb-4">Manage Your List</ModalHeader>
                <ModalBody className="py-6">
                  <Addtolist 
                    session={session} 
                    setList={setList} 
                    list={list}
                    id={data?.id} 
                    eplength={data?.episodes || data?.nextAiringEpisode?.episode - 1 || 24} 
                    Handlelist={Handlelist}
                    title={title}
                    coverImage={coverImage}
                  />
                </ModalBody>
              </>
            )}
          </ModalContent>
        </Modal>
      ) : (
        <Modal 
          isOpen={openlist} 
          onOpenChange={Handlelist} 
          size="xs" 
          backdrop="blur" 
          hideCloseButton={true} 
          placement="center" 
          radius="lg"
        >
          <ModalContent>
            {(onClose) => (
              <>
                <ModalBody className="py-8 px-6">
                  <div className="text-center flex flex-col justify-center items-center">
                    <p className="text-lg mb-6 font-medium">Sign in to manage your list</p>
                    <Button 
                      className="font-semibold py-6 px-8 bg-[#674795] text-white rounded-xl flex items-center gap-2 w-full shadow-lg" 
                      onPress={() => {
                        Handlelist();
                        openAuthModal();
                      }}
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                      </svg>
                      Sign In to Arise
                    </Button>
                  </div>
                </ModalBody>
              </>
            )}
          </ModalContent>
        </Modal>
      )}
    </div>
  );
};

export default WatchAnimeInfo;
