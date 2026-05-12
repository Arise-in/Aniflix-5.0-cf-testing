"use client";
import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import Image from 'next/image';
import { toast } from 'sonner';
import Link from 'next/link';
import { getRolePermissions, normalizeRole } from '@/lib/rbac';
const GifPicker = lazy(() => import('./GifPicker'));

/* ─── Icons ─── */
const ThumbUpIcon = ({ filled }) => (
  <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M14 9V5a3 3 0 00-3-3l-4 10v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
  </svg>
);

const ThumbDownIcon = ({ filled }) => (
  <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M10 15v4a3 3 0 003 3l4-10V2H5.72a2 2 0 00-2 1.7l-1.38 9a2 2 0 002 2.3H10z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M17 2h2.67A2.31 2.31 0 0122 4v7a2.31 2.31 0 01-2.33 2H17" />
  </svg>
);

const ReplyIcon = () => (
  <svg className="w-[14px] h-[14px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
  </svg>
);

const DotsIcon = () => (
  <svg className="w-[16px] h-[16px]" viewBox="0 0 24 24" fill="currentColor">
    <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
  </svg>
);

const ChevronDown = ({ open }) => (
  <svg className={`w-[13px] h-[13px] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
  </svg>
);

/* Glass style tokens */
const glass = {
  card: {
    background: 'rgba(255,255,255,0.03)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    border: '1px solid rgba(255,255,255,0.07)',
  },
  input: {
    background: 'rgba(255,255,255,0.04)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    border: '1px solid rgba(255,255,255,0.08)',
  },
  inputFocus: {
    border: '1px solid rgba(239,68,68,0.45)',
    boxShadow: '0 0 0 3px rgba(239,68,68,0.08)',
  },
  dropdown: {
    background: 'rgba(18,14,28,0.92)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    border: '1px solid rgba(255,255,255,0.1)',
    boxShadow: '0 16px 48px rgba(0,0,0,0.6)',
  },
};

/* ─── Single comment ─── */
const CommentItem = ({
  comment, isReply = false, user, userProfile, userProfiles, formatTime,
  editingId, setEditingId, handleEdit, handleDelete, handleLike, handleDislike,
  openMenu, setOpenMenu, reportingId, setReportingId, reportReason, setReportReason,
  handleReport, replyingTo, setReplyingTo, handleReply, expandedReplies, replies, loadReplies
}) => {
  const profile = userProfiles[comment.uid] || {};
  const rolePermissions = getRolePermissions(userProfile?.role);
  const isOwner = user?.uid === comment.uid || rolePermissions.canModerateContent || rolePermissions.canEditUserContent || normalizeRole(userProfile?.role) === 'super_admin';
  const hasLiked = (comment.likes || []).includes(user?.uid);
  const hasDisliked = (comment.dislikes || []).includes(user?.uid);
  const replyCount = comment.replyCount || 0;
  const [localEditText, setLocalEditText] = useState(comment.text);
  const [localReplyText, setLocalReplyText] = useState('');
  const [localReplySpoiler, setLocalReplySpoiler] = useState(false);
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [replyFocused, setReplyFocused] = useState(false);
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);
  const [menuPosition, setMenuPosition] = useState(null);

  useEffect(() => {
    if (openMenu !== comment.id) return;
    const h = (e) => {
      const clickedInsideMenu = menuRef.current?.contains(e.target);
      const clickedMenuButton = menuButtonRef.current?.contains(e.target);
      if (!clickedInsideMenu && !clickedMenuButton) setOpenMenu(null);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
    }, [openMenu, comment.id, setOpenMenu]);

  const avatarSize = isReply ? 30 : 36;
  const isMenuOpen = openMenu === comment.id;
  const isCommentLayerRaised =
    isMenuOpen ||
    editingId === comment.id ||
    reportingId === comment.id ||
    replyingTo === comment.id;

  useEffect(() => {
    if (!isMenuOpen) {
      setMenuPosition(null);
      return;
    }

    let rafId = null;

    const updateMenuPosition = () => {
      if (rafId) return; // Prevent excessive calculations

      rafId = requestAnimationFrame(() => {
        const triggerRect = menuButtonRef.current?.getBoundingClientRect();
        if (!triggerRect) {
          rafId = null;
          return;
        }

        const menuWidth = 148;
        const menuHeight = isOwner ? 112 : 60;
        const gutter = 12;
        const openBelow = triggerRect.bottom + 8 + menuHeight <= window.innerHeight - gutter;
        const top = openBelow
          ? triggerRect.bottom + 8
          : Math.max(gutter, triggerRect.top - menuHeight - 8);
        const left = Math.min(
          window.innerWidth - menuWidth - gutter,
          Math.max(gutter, triggerRect.right - menuWidth)
        );

        setMenuPosition({ top, left, width: menuWidth });
        rafId = null;
      });
    };

    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isMenuOpen, isOwner]);

  return (
    <div
      className={`relative flex gap-3 overflow-visible ${isReply ? 'mt-2.5' : 'rounded-2xl px-4 py-3.5 mb-2 transition-all duration-300'} ${isCommentLayerRaised ? 'z-40' : 'z-0'}`}
      style={!isReply ? { ...glass.card, position: 'relative', zIndex: isCommentLayerRaised ? 40 : 0 } : { position: 'relative', zIndex: isCommentLayerRaised ? 40 : 0 }}
    >
      {/* Avatar col */}
      <div className="flex flex-col items-center flex-shrink-0">
        <Image
          src={profile.avatarURL || '/default-avatar.svg'}
          alt={profile.username || 'User'}
          width={avatarSize}
          height={avatarSize}
          className="rounded-full object-cover flex-shrink-0"
          style={{
            width: avatarSize,
            height: avatarSize,
            border: '1.5px solid rgba(255,255,255,0.1)',
          }}
        />
        {!isReply && replyCount > 0 && expandedReplies[comment.id] && (
          <div className="w-[2px] flex-1 mt-2 rounded-full min-h-[20px]"
            style={{ background: 'rgba(255,255,255,0.08)' }} />
        )}
      </div>

      {/* Content col */}
      <div className="flex-1 min-w-0 overflow-visible">
        {/* Name + time */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-white text-[13px] leading-none">{profile.username || 'Anonymous'}</span>
          <span className="text-[11px] text-white/30">{formatTime(comment.createdAt)}</span>
          {comment.edited && <span className="text-[11px] text-white/22 italic">(edited)</span>}
        </div>

        {/* Body */}
        {editingId === comment.id ? (
          <div className="mt-2">
            <textarea
              value={localEditText}
              onChange={(e) => setLocalEditText(e.target.value)}
              className="w-full rounded-xl px-3 py-2.5 text-white text-[13px] resize-none focus:outline-none transition-all"
              style={inputFocused
                ? { ...glass.input, ...glass.inputFocus }
                : glass.input}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              rows={3}
              autoFocus
            />
            <div className="flex gap-2 mt-2 justify-end">
              <button
                onClick={() => { setEditingId(null); setLocalEditText(comment.text); }}
                className="px-3 py-1.5 text-[12px] font-semibold text-white/50 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { if (localEditText.trim()) handleEdit(comment.id, localEditText.trim()); }}
                className="px-4 py-1.5 text-[12px] font-bold bg-[#ef4444] text-white rounded-lg hover:bg-[#dc2626] transition-colors"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-1">
            {comment.spoiler ? (
              <div className="mt-1">
                <p className={`text-white/70 text-[13px] leading-relaxed transition-all duration-200 ${spoilerRevealed ? '' : 'blur-sm select-none'}`}>
                  {comment.replyToUsername && <span className="text-[#fca5a5] font-semibold">@{comment.replyToUsername} </span>}
                  {comment.text}
                </p>
                <button
                  onClick={() => setSpoilerRevealed(v => !v)}
                  className="mt-1 text-[11px] font-bold text-[#fca5a5] hover:text-[#c49ee8] transition-colors"
                >
                  {spoilerRevealed ? '▲ Hide Spoiler' : '⚠ Show Spoiler'}
                </button>
              </div>
            ) : (
              <p className="text-white/72 text-[13px] leading-relaxed break-words">
                {comment.replyToUsername && <span className="text-[#fca5a5] font-semibold">@{comment.replyToUsername} </span>}
                {comment.text}
              </p>
            )}
            {/* GIF render */}
              {comment.gifUrl && (
                <div className="mt-2 rounded-xl overflow-hidden max-w-[220px]">
                  <Image
                    src={comment.gifUrl}
                    alt="GIF"
                    width={220}
                    height={160}
                    unoptimized
                    className="w-full h-auto block rounded-xl"
                  />
                </div>
              )}
          </div>
        )}

        {/* Action row */}
          <div className="mt-2 flex items-center justify-between gap-2 overflow-visible">
          <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto no-scrollbar pr-2">
            {/* Like */}
            <button
              onClick={() => handleLike(comment.id)}
              className={`flex flex-shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-semibold transition-all ${hasLiked ? 'text-[#fca5a5] bg-[#ef4444]/15' : 'text-white/38 hover:text-white hover:bg-white/6'}`}
            >
              <ThumbUpIcon filled={hasLiked} />
              {(comment.likes || []).length > 0 && <span>{(comment.likes || []).length}</span>}
            </button>

            {/* Dislike */}
            <button
              onClick={() => handleDislike(comment.id)}
              className={`flex flex-shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-semibold transition-all ${hasDisliked ? 'text-red-400 bg-red-500/10' : 'text-white/38 hover:text-white hover:bg-white/6'}`}
            >
              <ThumbDownIcon filled={hasDisliked} />
            </button>

            <span className="text-white/12 mx-1 text-[10px] flex-shrink-0">|</span>

            {/* Reply */}
            <button
              onClick={() => { setReplyingTo(replyingTo === comment.id ? null : comment.id); setLocalReplyText(''); }}
              className="flex flex-shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-semibold text-white/38 hover:text-white hover:bg-white/6 transition-all"
            >
              <ReplyIcon />
              Reply
            </button>
          </div>

          {/* More */}
          <div className={`relative flex-shrink-0 ${isMenuOpen ? 'z-50' : 'z-10'}`}>
            <button
              ref={menuButtonRef}
              onClick={() => setOpenMenu(openMenu === comment.id ? null : comment.id)}
              className="flex items-center justify-center w-[30px] h-[30px] rounded-full text-white/28 hover:text-white hover:bg-white/6 transition-all"
            >
              <DotsIcon />
            </button>
          </div>
        </div>

        {/* Report form */}
        {reportingId === comment.id && (
          <div
            className="mt-3 p-3.5 rounded-xl"
            style={glass.card}
          >
            <p className="text-[12px] font-semibold text-white/55 mb-2">Why are you reporting this?</p>
            <input
              type="text"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Reason..."
              className="w-full rounded-lg px-3 py-2 text-[13px] text-white placeholder:text-white/28 focus:outline-none transition-all"
              style={glass.input}
            />
            <div className="flex gap-2 mt-2.5 justify-end">
              <button onClick={() => setReportingId(null)} className="px-3 py-1.5 text-[12px] font-semibold text-white/45 hover:text-white transition-colors rounded-lg hover:bg-white/5">Cancel</button>
              <button onClick={() => handleReport(comment.id)} className="px-4 py-1.5 text-[12px] font-bold bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors">Submit</button>
            </div>
          </div>
        )}

        {/* Inline reply input */}
        {replyingTo === comment.id && (
          <div className="mt-3 flex gap-2.5">
            <Image
              src={userProfile?.avatarURL || '/default-avatar.svg'}
              alt="Your avatar"
              width={28}
              height={28}
              className="rounded-full object-cover flex-shrink-0 mt-0.5"
              style={{ border: '1.5px solid rgba(255,255,255,0.1)' }}
            />
            <div className="flex-1">
              <div
                className="rounded-xl px-3 py-2.5 transition-all duration-200"
                style={replyFocused
                  ? { ...glass.input, ...glass.inputFocus }
                  : glass.input}
              >
                <textarea
                  value={localReplyText}
                  onChange={(e) => setLocalReplyText(e.target.value)}
                  placeholder={`Reply to ${profile.username || 'user'}...`}
                  className="w-full bg-transparent text-white text-[13px] resize-none focus:outline-none leading-relaxed placeholder:text-white/28"
                  rows={2}
                  autoFocus
                  onFocus={() => setReplyFocused(true)}
                  onBlur={() => setReplyFocused(false)}
                />
                <div
                  className="flex items-center justify-between mt-2 pt-2"
                  style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
                >
                  <label className="flex items-center gap-2 text-[12px] font-semibold text-white/38 cursor-pointer hover:text-white/65 transition-colors select-none">
                    <input
                      type="checkbox"
                      checked={localReplySpoiler}
                      onChange={(e) => setLocalReplySpoiler(e.target.checked)}
                      className="rounded border-white/20 bg-transparent w-[13px] h-[13px] text-[#ef4444] focus:ring-0 checked:bg-[#ef4444] checked:border-[#ef4444]"
                    />
                    Spoiler
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => { setReplyingTo(null); setLocalReplyText(''); setLocalReplySpoiler(false); }}
                      className="px-3 py-1.5 text-[12px] font-semibold text-white/45 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        handleReply(isReply ? comment.parentId || comment.id : comment.id, profile.username, localReplyText, localReplySpoiler);
                        setLocalReplyText('');
                        setLocalReplySpoiler(false);
                      }}
                      disabled={!localReplyText.trim()}
                      className="px-4 py-1.5 text-[12px] font-bold bg-[#ef4444] text-white rounded-lg hover:bg-[#dc2626] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Toggle replies */}
        {!isReply && replyCount > 0 && (
          <button
            onClick={() => loadReplies(comment.id)}
            className="flex items-center gap-2 mt-2.5 text-[12px] font-bold text-[#fca5a5] hover:text-[#c49ee8] transition-colors"
          >
            <ChevronDown open={!!expandedReplies[comment.id]} />
            {expandedReplies[comment.id] ? 'Hide replies' : `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`}
          </button>
        )}

        {/* Replies list */}
        {expandedReplies[comment.id] && replies[comment.id] && (
          <div
            className="mt-2 pl-3 ml-1"
            style={{ borderLeft: '2px solid rgba(255,255,255,0.07)' }}
          >
            {replies[comment.id].map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                isReply
                user={user}
                userProfile={userProfile}
                userProfiles={userProfiles}
                formatTime={formatTime}
                editingId={editingId}
                setEditingId={setEditingId}
                handleEdit={handleEdit}
                handleDelete={handleDelete}
                handleLike={handleLike}
                handleDislike={handleDislike}
                openMenu={openMenu}
                setOpenMenu={setOpenMenu}
                reportingId={reportingId}
                setReportingId={setReportingId}
                reportReason={reportReason}
                setReportReason={setReportReason}
                handleReport={handleReport}
                replyingTo={replyingTo}
                setReplyingTo={setReplyingTo}
                handleReply={handleReply}
                expandedReplies={expandedReplies}
                replies={replies}
                loadReplies={loadReplies}
              />
            ))}
          </div>
        )}
      </div>
      {isMenuOpen && menuPosition && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          className="fixed rounded-xl py-1.5 overflow-hidden"
          style={{ ...glass.dropdown, top: menuPosition.top, left: menuPosition.left, width: menuPosition.width, zIndex: 400 }}
        >
          {isOwner && (
            <>
              <button
                onClick={() => { setEditingId(comment.id); setLocalEditText(comment.text); setOpenMenu(null); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-white/65 hover:text-white hover:bg-white/5 transition-colors"
              >
                <svg className="w-[13px] h-[13px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                Edit
              </button>
              <button
                onClick={() => { handleDelete(comment.id); setOpenMenu(null); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <svg className="w-[13px] h-[13px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m5 0V4a1 1 0 011-1h2a1 1 0 011 1v2" /></svg>
                Delete
              </button>
            </>
          )}
          {!isOwner && user && (
            <button
              onClick={() => { setReportingId(comment.id); setOpenMenu(null); }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-white/65 hover:text-white hover:bg-white/5 transition-colors"
            >
              <svg className="w-[13px] h-[13px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></svg>
              Report
            </button>
          )}
        </div>,
        document.body
      )}
    </div>
  );
};

/* ─── Main section ─── */
export function CommentsSection({ animeId, animeTitle, animePoster, epNum, enabled = true, onCountChange }) {
  const { user, userProfile } = useAuth();
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [expandedReplies, setExpandedReplies] = useState({});
  const [replies, setReplies] = useState({});
  const [reportingId, setReportingId] = useState(null);
  const [reportReason, setReportReason] = useState('');
  const [openMenu, setOpenMenu] = useState(null);
  const [sortBy, setSortBy] = useState('latest');
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [userProfiles, setUserProfiles] = useState({});
  const userProfilesRef = useRef({});
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [selectedGif, setSelectedGif] = useState(null);
  const [inputFocused, setInputFocused] = useState(false);
  const textareaRef = useRef(null);
  const sortRef = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (sortRef.current && !sortRef.current.contains(e.target)) setShowSortDropdown(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const onCountChangeRef = useRef(onCountChange);
  useEffect(() => { onCountChangeRef.current = onCountChange; });

  useEffect(() => {
    userProfilesRef.current = userProfiles;
  }, [userProfiles]);

  useEffect(() => {
    if (!animeId || !enabled) return;
    const unsubscribe = firestoreService.subscribeToComments(animeId, (newComments) => {
      setComments(newComments);
      setLoading(false);
      onCountChangeRef.current?.(newComments.length);
    });
    return () => unsubscribe();
  }, [animeId, enabled]);

  useEffect(() => {
    const fetchUserProfiles = async () => {
      const uids = [...new Set(comments.map(c => c.uid))];
      const missingUids = uids.filter(uid => !userProfilesRef.current[uid]);

      if (missingUids.length === 0) return;

      const profileResults = await Promise.all(
        missingUids.map(uid => firestoreService.getUserProfile(uid))
      );

      const newProfiles = {};
      profileResults.forEach((profile, index) => {
        if (profile) {
          newProfiles[missingUids[index]] = profile;
        }
      });

      if (Object.keys(newProfiles).length > 0) {
        setUserProfiles(prev => ({ ...prev, ...newProfiles }));
      }
    };

    if (comments.length > 0) {
      fetchUserProfiles();
    }
  }, [comments]);

  const handleSubmitComment = async (e) => {
    e.preventDefault();
    if (!user) { toast.error('Please sign in to comment'); return; }
    if (!newComment.trim() && !selectedGif) { toast.error('Comment cannot be empty'); return; }
    setSubmitting(true);
    try {
      await firestoreService.addComment(animeId, user.uid, {
        text: newComment.trim(),
        spoiler: isSpoiler,
        animeTitle,
        animePoster,
        gifId: selectedGif?.id || null,
        gifUrl: selectedGif?.url || null,
      });
      setNewComment('');
      setIsSpoiler(false);
      setSelectedGif(null);
      toast.success('Comment posted!');
    } catch { toast.error('Failed to post comment'); }
    finally { setSubmitting(false); }
  };

  const handleReply = async (parentId, replyToUsername, replyTextParam, replySpoilerParam) => {
    if (!user) { toast.error('Please sign in to reply'); return; }
    if (!replyTextParam.trim()) { toast.error('Reply cannot be empty'); return; }
    try {
      await firestoreService.addComment(animeId, user.uid, { text: replyTextParam.trim(), spoiler: replySpoilerParam, parentId, replyToUsername, animeTitle, animePoster });
      setReplyingTo(null);
      toast.success('Reply posted!');
      const repliesData = await firestoreService.getReplies(animeId, parentId);
      setReplies(prev => ({ ...prev, [parentId]: repliesData }));
      setExpandedReplies(prev => ({ ...prev, [parentId]: true }));
    } catch { toast.error('Failed to post reply'); }
  };

  const handleEdit = async (commentId, newText) => {
    if (!newText.trim()) { toast.error('Comment cannot be empty'); return; }
    try { await firestoreService.updateComment(animeId, commentId, newText.trim()); setEditingId(null); toast.success('Comment updated!'); }
    catch { toast.error('Failed to update comment'); }
  };

  const handleDelete = async (commentId) => {
    if (!window.confirm('Delete this comment?')) return;
    try { await firestoreService.deleteComment(animeId, commentId, user.uid); toast.success('Comment deleted!'); }
    catch { toast.error('Failed to delete comment'); }
  };

  const handleLike = async (commentId) => {
    if (!user) { toast.error('Please sign in to like'); return; }
    try { await firestoreService.likeComment(animeId, commentId, user.uid); }
    catch { toast.error('Failed to like comment'); }
  };

  const handleDislike = async (commentId) => {
    if (!user) { toast.error('Please sign in to dislike'); return; }
    try { await firestoreService.dislikeComment(animeId, commentId, user.uid); }
    catch { toast.error('Failed to dislike comment'); }
  };

  const handleReport = async (commentId) => {
    if (!reportReason.trim()) { toast.error('Please provide a reason'); return; }
    try {
      await firestoreService.reportComment(animeId, commentId, user.uid, reportReason.trim());
      setReportingId(null); setReportReason(''); setOpenMenu(null);
      toast.success('Comment reported!');
    } catch { toast.error('Failed to report comment'); }
  };

  const loadReplies = async (parentId) => {
    if (expandedReplies[parentId]) { setExpandedReplies(prev => ({ ...prev, [parentId]: false })); return; }
    try {
      const repliesData = await firestoreService.getReplies(animeId, parentId);
      setReplies(prev => ({ ...prev, [parentId]: repliesData }));
      setExpandedReplies(prev => ({ ...prev, [parentId]: true }));
    } catch { toast.error('Failed to load replies'); }
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp.seconds * 1000);
    const diff = (new Date() - date) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
    if (diff < 31536000) return `${Math.floor(diff / 2592000)}mo ago`;
    return `${Math.floor(diff / 31536000)}y ago`;
  };

  const sortedComments = [...comments].sort((a, b) => {
    if (sortBy === 'latest') {
      const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(0);
      const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(0);
      return dateB - dateA;
    }
    return (b.likes?.length || 0) - (a.likes?.length || 0);
  });

  const commentItemProps = {
    user, userProfile, userProfiles, formatTime,
    editingId, setEditingId, handleEdit, handleDelete,
    handleLike, handleDislike, openMenu, setOpenMenu,
    reportingId, setReportingId, reportReason, setReportReason, handleReport,
    replyingTo, setReplyingTo, handleReply,
    expandedReplies, replies, loadReplies
  };

  return (
    <div className="bg-transparent w-full overflow-x-hidden pt-2">

      {/* ── Header ── */}
      <div className="flex items-center justify-between mb-5">
        <h3 className="hidden sm:block text-[15px] font-bold text-white tracking-tight">
          {comments.length} {comments.length === 1 ? 'Comment' : 'Comments'}
        </h3>

        <div className="flex items-center gap-2">
          {epNum && (
            <div
              className="flex items-center h-[34px] px-4 rounded-xl text-[13px] font-bold text-white/70"
              style={glass.card}
            >
              EP {epNum}
            </div>
          )}

          <div className="relative" ref={sortRef}>
            <button
              onClick={() => setShowSortDropdown(s => !s)}
              className="flex items-center gap-2 h-[34px] px-3.5 rounded-xl text-[13px] font-bold text-white/70 hover:text-white transition-all"
              style={glass.card}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-[13px] h-[13px]">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              Sort by
            </button>
            {showSortDropdown && (
              <div
                className="absolute right-0 top-[calc(100%+6px)] rounded-xl py-1.5 z-30 min-w-[140px]"
                style={glass.dropdown}
              >
                {['latest', 'top'].map(opt => (
                  <button
                    key={opt}
                    onClick={() => { setSortBy(opt); setShowSortDropdown(false); }}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-[13px] font-semibold transition-colors ${sortBy === opt ? 'text-white bg-white/5' : 'text-white/45 hover:text-white hover:bg-white/5'}`}
                  >
                    <span className={`w-[13px] h-[13px] rounded-full border-[1.5px] flex-shrink-0 flex items-center justify-center ${sortBy === opt ? 'border-[#fca5a5]' : 'border-white/25'}`}>
                      {sortBy === opt && <span className="w-[6px] h-[6px] rounded-full bg-[#fca5a5]" />}
                    </span>
                    {opt === 'latest' ? 'Latest' : 'Top'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Comment input ── */}
      <div className="flex gap-3 mb-6">
        <div className="w-[36px] h-[36px] rounded-full overflow-hidden flex-shrink-0 mt-0.5"
          style={{ border: '1.5px solid rgba(255,255,255,0.1)' }}>
          <Image
            src={userProfile?.avatarURL || '/default-avatar.svg'}
            alt="Your avatar"
            width={36}
            height={36}
            className="w-full h-full object-cover"
          />
        </div>
        <form onSubmit={handleSubmitComment} className="flex-1">
          <div
            className="rounded-2xl px-4 py-3 transition-all duration-200"
            style={inputFocused
              ? { ...glass.input, ...glass.inputFocus }
              : glass.input}
          >
            <textarea
              ref={textareaRef}
              value={newComment}
              onChange={(e) => {
                setNewComment(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = e.target.scrollHeight + 'px';
              }}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder="What do you think about the story progression?"
              className="w-full bg-transparent text-white text-[14px] font-medium resize-none focus:outline-none leading-relaxed placeholder:text-white/28 placeholder:font-normal overflow-hidden"
              rows={1}
              style={{ minHeight: '28px' }}
            />
            {/* GIF preview */}
              {selectedGif && (
                <div className="relative mt-2 inline-block">
                  <Image
                    src={selectedGif.preview || selectedGif.url}
                    alt="Selected GIF"
                    width={220}
                    height={110}
                    unoptimized
                    className="max-h-[110px] rounded-lg"
                    style={{ width: 'auto', maxHeight: '110px' }}
                  />
                <button
                  type="button"
                  onClick={() => setSelectedGif(null)}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-black/80 rounded-full flex items-center justify-center text-white/70 hover:text-white text-[11px]"
                  style={{ border: '1px solid rgba(255,255,255,0.2)' }}
                >✕</button>
              </div>
            )}
            <div
              className="flex items-center justify-between mt-2.5 pt-2.5"
              style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
            >
              <label className="flex items-center gap-2 text-[13px] font-semibold text-white/38 cursor-pointer hover:text-white/65 transition-colors select-none">
                <input
                  type="checkbox"
                  checked={isSpoiler}
                  onChange={(e) => setIsSpoiler(e.target.checked)}
                  className="rounded border-white/20 bg-transparent w-[13px] h-[13px] text-[#ef4444] focus:ring-0 checked:bg-[#ef4444] checked:border-[#ef4444]"
                />
                Spoiler
              </label>
              <div className="flex items-center gap-2">
                {/* GIF button */}
                <button
                  type="button"
                  onClick={() => setShowGifPicker(true)}
                  className={`h-[28px] px-2.5 flex items-center gap-1.5 rounded-lg text-[11px] font-bold tracking-wider transition-all ${selectedGif ? 'text-[#fca5a5] bg-[#ef4444]/15' : 'text-white/38 hover:text-white/65 hover:bg-white/6'}`}
                  style={{ border: selectedGif ? '1px solid rgba(239,68,68,0.4)' : '1px solid rgba(255,255,255,0.09)' }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-[13px] h-[13px]">
                    <rect x="2" y="6" width="20" height="12" rx="3" />
                    <path d="M10 10v4m4-4v4m-4-2h2.5M16 10v4" />
                  </svg>
                  GIF
                </button>
                {/* submit */}
                <button
                  type="submit"
                  disabled={submitting || (!newComment.trim() && !selectedGif)}
                  className="w-[32px] h-[32px] flex items-center justify-center bg-white text-black rounded-full transition-all disabled:opacity-35 hover:scale-105 active:scale-95 shadow-md"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-[16px] h-[16px]">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* ── Comments list ── */}
      {loading ? (
        <div className="space-y-2 py-2">
          {[1, 2, 3].map(i => (
            <div
              key={i}
              className="flex gap-3 animate-pulse rounded-2xl px-4 py-3.5"
              style={glass.card}
            >
              <div className="w-[36px] h-[36px] rounded-full flex-shrink-0"
                style={{ background: 'rgba(255,255,255,0.07)' }} />
              <div className="flex-1 space-y-2 pt-1">
                <div className="h-3 rounded-full w-28" style={{ background: 'rgba(255,255,255,0.07)' }} />
                <div className="h-3 rounded-full w-full" style={{ background: 'rgba(255,255,255,0.04)' }} />
                <div className="h-3 rounded-full w-3/4" style={{ background: 'rgba(255,255,255,0.04)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : sortedComments.length > 0 ? (
        <div>
          {sortedComments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} {...commentItemProps} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3"
            style={{ background: 'rgba(255,255,255,0.04)' }}
          >
            <svg className="w-5 h-5 text-white/20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
          </div>
          <p className="text-white/28 text-[14px] font-medium">No comments yet</p>
          <p className="text-white/18 text-[12px] mt-1">Be the first to share your thoughts!</p>
        </div>
      )}

      {/* ── GIF Picker modal ── */}
      {showGifPicker && (
        <Suspense fallback={null}>
          <GifPicker
            onSelect={(gif) => { setSelectedGif(gif); setShowGifPicker(false); }}
            onClose={() => setShowGifPicker(false)}
          />
        </Suspense>
      )}
    </div>
  );
}


