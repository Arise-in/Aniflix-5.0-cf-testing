"use client";
import React, { useState, useEffect, useRef } from 'react';
import { firestoreService } from '@/lib/firestoreService';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ChevronRight, ChevronLeft, MessageSquare, ThumbsUp } from 'lucide-react';
import SectionHeading from './SectionHeading';


export function LatestComments() {
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userProfiles, setUserProfiles] = useState({});
  const scrollRef = useRef(null);

  useEffect(() => {
    const fetchRecentComments = async () => {
      try {
        const recent = await firestoreService.getRecentComments(12);
        setComments(recent);
        
        const uids = [...new Set(recent.map(c => c.uid))];
        const profiles = {};
        for (const uid of uids) {
          const profile = await firestoreService.getUserProfile(uid);
          if (profile) profiles[uid] = profile;
        }
        setUserProfiles(profiles);
      } catch (error) {
        console.error("Error fetching latest comments:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchRecentComments();
  }, []);

    const formatTime = (timestamp) => {
      if (!timestamp) return '';
      const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp.seconds * 1000);
      const now = new Date();
      const diff = (now - date) / 1000;
  
      if (diff < 60) return 'Just now';
      if (diff < 3600) {
        const mins = Math.floor(diff / 60);
        return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
      }
      if (diff < 86400) {
        const hours = Math.floor(diff / 3600);
        return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
      }
      if (diff < 604800) {
        const days = Math.floor(diff / 86400);
        return `${days} ${days === 1 ? 'day' : 'days'} ago`;
      }
      return date.toLocaleDateString();
    };

  const scroll = (direction) => {
    if (scrollRef.current) {
      const scrollAmount = 444;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  if (loading) {
    return (
        <div className="mt-10 px-4 xl:px-0">
        <div className="flex items-center gap-2 mb-6">
          <div className="w-1 h-7 bg-primary rounded-full"></div>
          <h2 className="text-xl font-bold text-white">Recent Comments</h2>
          <ChevronRight className="text-white ml-1" />
        </div>
        <div className="flex gap-4 overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-[#1a1a1a] rounded-xl p-4 animate-pulse min-w-[320px] h-[160px]" />
          ))}
        </div>
      </div>
    );
  }

  if (comments.length === 0) return null;

    return (
      <div className="mt-12 px-4 xl:px-0">
        <div className="flex items-center justify-between mb-8">
          <Link href="/comments" className="flex items-center group">
            <SectionHeading title="Recent Comments" />
          </Link>
          
          <div className="hidden sm:flex gap-3">
            <button
              onClick={() => scroll('left')}
              className="p-2.5 bg-[#0a0a0a] hover:bg-[#151515] border border-white/5 rounded-full text-white transition-all shadow-lg active:scale-95 hover:border-primary/30"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={() => scroll('right')}
              className="p-2.5 bg-[#0a0a0a] hover:bg-[#151515] border border-white/5 rounded-full text-white transition-all shadow-lg active:scale-95 hover:border-primary/30"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex gap-6 overflow-x-auto scrollbar-hide pb-6 -mx-4 px-4 sm:mx-0 sm:px-0"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {comments.map((comment, index) => {
            const profile = userProfiles[comment.uid] || {};
            return (
              <motion.div
                key={comment.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05, duration: 0.4 }}
                className="min-w-[420px] max-w-[420px] flex-shrink-0"
              >
                <Link 
                  href={`/anime/watch/${comment.animeId}/1`}
                  className="group block bg-[#0a0a0a] border border-white/5 rounded-2xl p-6 transition-all duration-500 hover:border-primary/20 hover:bg-[#0d0d0d] hover:shadow-[0_20px_40px_rgba(0,0,0,0.4)] h-full relative overflow-hidden"
                >
                  <div className="flex items-start justify-between mb-5">
                    <h4 className="text-[13px] font-bold text-white/70 group-hover:text-white transition-colors truncate max-w-[70%] tracking-wider uppercase">
                      {comment.animeTitle || 'Unknown Anime'}
                    </h4>
                    <div className="flex items-center gap-4 text-zinc-600">
                      <div className="flex items-center gap-1.5 transition-colors group-hover:text-primary/60">
                        <MessageSquare className="w-4 h-4" />
                        <span className="text-xs font-semibold">{comment.replyCount || 0}</span>
                      </div>
                      <div className="flex items-center gap-1.5 transition-colors group-hover:text-primary/60">
                        <ThumbsUp className="w-4 h-4" />
                        <span className="text-xs font-semibold">{comment.likes?.length || 0}</span>
                      </div>
                    </div>
                  </div>

                  <div className="relative mb-8">
                    <p className="text-[15px] text-zinc-400 group-hover:text-zinc-200 transition-colors line-clamp-2 leading-relaxed font-medium">
                      {comment.spoiler ? (
                        <span className="text-primary/60 italic font-medium">Spoiler content hidden...</span>
                      ) : (
                        comment.text
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 mt-auto">
                    <div className="relative">
                      <Image
                        src={profile.avatarURL || '/default-avatar.svg'}
                        alt={profile.username || 'User'}
                        width={38}
                        height={38}
                        className="rounded-full object-cover border-2 border-white/5 group-hover:border-primary/30 transition-all duration-500 shadow-xl"
                      />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[14px] font-bold text-primary truncate hover:text-primary/80 transition-colors">
                        {profile.username || 'Anonymous'}
                      </span>
                      <span className="w-1 h-1 bg-zinc-700 rounded-full"></span>
                      <span className="text-[12px] text-zinc-500 font-medium">
                        {formatTime(comment.createdAt)}
                      </span>
                    </div>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </div>
    );
}
