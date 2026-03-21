"use client";
import React, { useState, useEffect } from 'react';
import { firestoreService } from '@/lib/firestoreService';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, ThumbsUp, ChevronDown, ChevronUp } from 'lucide-react';
import SectionHeading from './SectionHeading';
import { buildWatchUrl, normalizeWatchType } from '@/utils/watchUrl';

const DEFAULT_VISIBLE = 5;
const MAX_VISIBLE = 15;
const LOAD_MORE_STEP = 5;

export function LatestComments({
  initialVisible = DEFAULT_VISIBLE,
  maxVisible = MAX_VISIBLE,
  showControls = true,
  showHeader = true,
  interactive = true,
  className = 'mt-12 px-4 xl:px-0',
  listClassName = '',
  listStyle,
  headerTitle = 'Recent Comments',
  headerHref = '/comments',
} = {}) {
  const initialCount = Math.max(1, Number(initialVisible) || DEFAULT_VISIBLE);
  const maxCount = Math.max(initialCount, Number(maxVisible) || MAX_VISIBLE);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userProfiles, setUserProfiles] = useState({});
  const [visible, setVisible] = useState(initialCount);

  useEffect(() => {
    const fetchRecentComments = async () => {
      try {
        const recent = await firestoreService.getRecentComments(maxCount);
        setComments(recent);
        const uids = [...new Set(recent.map(c => c.uid).filter(Boolean))];
        const profiles = await Promise.all(
          uids.map(async (uid) => {
            const profile = await firestoreService.getUserProfile(uid);
            return profile ? [uid, profile] : null;
          })
        );
        setUserProfiles(Object.fromEntries(profiles.filter(Boolean)));
      } catch (err) {
        console.error('Error fetching latest comments:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchRecentComments();
  }, [maxCount]);

  const formatTime = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp.seconds * 1000);
    const diff = (Date.now() - date.getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
    return `${Math.floor(diff / 2592000)}mo ago`;
  };

  if (loading) {
    return (
      <div className={className}>
        {showHeader && (
          <div className="flex items-center gap-2 mb-6">
            <div className="w-1 h-7 bg-primary rounded-full" />
            <h2 className="text-xl font-bold text-white">{headerTitle}</h2>
          </div>
        )}
        <div className={`space-y-2 ${listClassName}`} style={listStyle}>
          {Array.from({ length: initialCount }).map((_, i) => (
            <div
              key={i}
              className="h-[88px] rounded-2xl animate-pulse"
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (comments.length === 0) return null;

  const shown = comments.slice(0, visible);
  const remaining = Math.min(comments.length, maxCount) - visible;
  const canLoadMore = showControls && remaining > 0;

  return (
    <div className={className}>
      {showHeader && (
        <div className="flex items-center justify-between mb-5">
          <Link href={headerHref}>
            <SectionHeading title={headerTitle} />
          </Link>
          <span className="text-[11px] font-semibold text-white/25 tracking-wider uppercase">
            {comments.length} total
          </span>
        </div>
      )}

      {/* Stacked cards */}
      <div className={`space-y-2 ${listClassName}`} style={listStyle}>
        <AnimatePresence initial={false}>
          {shown.map((comment, index) => {
            const profile = userProfiles[comment.uid] || {};
            const watchType = normalizeWatchType(comment.subtype || 'sub');
            return (
              <motion.div
                key={comment.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{
                  delay: index < initialCount ? index * 0.035 : 0,
                  duration: 0.28,
                  ease: [0.25, 0.46, 0.45, 0.94],
                }}
              >
                <Link
                  href={buildWatchUrl({
                    animeId: comment.animeId,
                    episodeNumber: comment.epNum || 1,
                    type: watchType,
                    server: watchType === 'hindi' ? comment.provider : null,
                    episodeId: comment.epId || null,
                  })}
                  className={`${interactive ? 'group' : ''} block relative rounded-2xl px-5 py-4 min-h-[96px] overflow-hidden transition-all duration-300`}
                  style={{
                    background: 'rgba(255,255,255,0.028)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    border: '1px solid rgba(255,255,255,0.065)',
                  }}
                  onMouseEnter={interactive ? (e => {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                    e.currentTarget.style.border = '1px solid rgba(103,71,149,0.28)';
                    e.currentTarget.style.boxShadow = '0 0 0 1px rgba(103,71,149,0.1), 0 8px 32px rgba(103,71,149,0.08)';
                  }) : undefined}
                  onMouseLeave={interactive ? (e => {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.028)';
                    e.currentTarget.style.border = '1px solid rgba(255,255,255,0.065)';
                    e.currentTarget.style.boxShadow = 'none';
                  }) : undefined}
                >
                  {interactive && (
                    <div
                      className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none rounded-2xl"
                      style={{
                        background: 'linear-gradient(120deg, rgba(103,71,149,0.07) 0%, transparent 55%)',
                      }}
                    />
                  )}

                  <div className="relative flex items-center gap-4">
                    {/* Optional: small poster or GIF thumb */}
                    {(comment.gifUrl || comment.animePoster) && (
                      <div
                        className="flex-shrink-0 rounded-xl overflow-hidden bg-black/30"
                        style={
                          comment.gifUrl
                            ? { width: 68, height: 50 }
                            : { width: 40, height: 56 }
                        }
                      >
                        <Image
                          src={comment.gifUrl || comment.animePoster}
                          alt=""
                          width={68}
                          height={56}
                          unoptimized={!!comment.gifUrl}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    {/* Main content */}
                    <div className="flex-1 min-w-0">
                      {/* Anime title + ep */}
                      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                        <span className="text-[10.5px] font-bold text-white/45 uppercase tracking-wider truncate max-w-[60%] group-hover:text-white/65 transition-colors duration-200">
                          {comment.animeTitle || 'Unknown Anime'}
                        </span>
                        {comment.epNum && (
                          <>
                            <span className="text-white/20 text-[9px]">·</span>
                            <span className="text-[10.5px] font-semibold text-white/30">
                              Ep {comment.epNum}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Comment body */}
                      <p className="text-[13px] font-medium text-white/65 group-hover:text-white/85 transition-colors duration-200 line-clamp-2 leading-snug">
                        {comment.spoiler ? (
                          <span className="text-[#a374d5]/60 italic text-[12px]">⚠ Spoiler hidden</span>
                        ) : comment.text ? (
                          comment.text
                        ) : comment.gifUrl ? (
                          <span className="text-white/35 italic text-[12px]">Sent a GIF</span>
                        ) : ''}
                      </p>
                    </div>

                    {/* Right stats */}
                    <div className="flex-shrink-0 flex items-center gap-3 text-white/22 group-hover:text-white/40 transition-colors duration-200 ml-2">
                      <span className="flex items-center gap-1 text-[11px] font-semibold">
                        <MessageSquare className="w-3 h-3" />
                        {comment.replyCount || 0}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] font-semibold">
                        <ThumbsUp className="w-3 h-3" />
                        {comment.likes?.length || 0}
                      </span>
                    </div>
                  </div>

                  {/* Footer: avatar + name + time */}
                  <div
                    className="relative flex items-center gap-2 mt-3 pt-2.5"
                    style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}
                  >
                    <Image
                      src={profile.avatarURL || '/default-avatar.svg'}
                      alt={profile.username || 'User'}
                      width={22}
                      height={22}
                      className="rounded-full object-cover flex-shrink-0"
                      style={{ border: '1.5px solid rgba(255,255,255,0.1)' }}
                    />
                    <span className="text-[11.5px] font-bold text-[#b084e0] truncate">
                      {profile.username || 'Anonymous'}
                    </span>
                    <span className="text-white/18 text-[9px]">·</span>
                    <span className="text-[11px] text-white/28 font-medium">
                      {formatTime(comment.createdAt)}
                    </span>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Controls */}
      {showControls && (
        <div className="mt-3 flex flex-col gap-1.5">
          {canLoadMore && (
            <motion.button
              onClick={() => setVisible(v => Math.min(v + LOAD_MORE_STEP, maxCount))}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl text-[12px] font-bold text-white/40 hover:text-white/70 transition-all duration-250"
              style={{
                background: 'rgba(255,255,255,0.025)',
                border: '1px solid rgba(255,255,255,0.06)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
              }}
              whileHover={{ scale: 1.008 }}
              whileTap={{ scale: 0.985 }}
            >
              <ChevronDown className="w-3.5 h-3.5" />
              Show {Math.min(LOAD_MORE_STEP, remaining)} more
            </motion.button>
          )}
          {visible > initialCount && (
            <button
              onClick={() => setVisible(initialCount)}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-white/22 hover:text-white/45 transition-colors"
            >
              <ChevronUp className="w-3 h-3" />
              Collapse
            </button>
          )}
        </div>
      )}
    </div>
  );
}
