"use client";
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import Image from 'next/image';
import { toast } from 'sonner';
import Link from 'next/link';

const CommentItem = ({
  comment,
  isReply = false,
  parentUsername = null,
  user,
  userProfile,
  userProfiles,
  formatTime,
  editingId,
  setEditingId,
  handleEdit,
  handleDelete,
  handleLike,
  handleDislike,
  openMenu,
  setOpenMenu,
  reportingId,
  setReportingId,
  reportReason,
  setReportReason,
  handleReport,
  replyingTo,
  setReplyingTo,
  handleReply,
  expandedReplies,
  replies,
  loadReplies
}) => {
  const profile = userProfiles[comment.uid] || {};
  const isAdmin = userProfile?.role === 'admin';
  const isOwner = user?.uid === comment.uid || isAdmin;
  const hasLiked = (comment.likes || []).includes(user?.uid);
  const hasDisliked = (comment.dislikes || []).includes(user?.uid);
  const replyCount = comment.replyCount || 0;
  const [localEditText, setLocalEditText] = useState(comment.text);
  const [localReplyText, setLocalReplyText] = useState('');
  const [localReplySpoiler, setLocalReplySpoiler] = useState(false);

  return (
    <div id={`comment-${comment.id}`} className={`${isReply ? 'ml-4 sm:ml-6 mt-1.5' : 'py-1.5 border-b border-white/[0.03]'} w-full overflow-hidden`}>
      <div className="flex gap-2">
        <Image
          src={profile.avatarURL || '/default-avatar.svg'}
          alt={profile.username || 'User'}
          width={isReply ? 24 : 30}
          height={isReply ? 24 : 30}
          className={`rounded-sm bg-[#2a2a2a] ${isReply ? 'w-6 h-6' : 'w-[30px] h-[30px]'} object-cover flex-shrink-0`}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-white text-[11px]">
              {profile.username || 'Anonymous'}
            </span>
            <span className="text-[9px] text-gray-500">{formatTime(comment.createdAt)}</span>
            {comment.edited && (
              <span className="text-[9px] text-gray-500">(edited)</span>
            )}
          </div>

          {editingId === comment.id ? (
            <div className="mt-1">
              <textarea
                value={localEditText}
                onChange={(e) => setLocalEditText(e.target.value)}
                className="w-full bg-transparent border-b border-[#3a3a3a] focus:border-[#674795] px-0 py-1 text-white text-[11px] resize-none focus:outline-none transition-colors"
                rows={2}
              />
              <div className="flex gap-1.5 mt-1 justify-end">
                <button
                  onClick={() => {
                    setEditingId(null);
                    setLocalEditText(comment.text);
                  }}
                  className="px-2.5 py-1 text-[10px] font-medium text-white hover:bg-[#3a3a3a] rounded-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (localEditText.trim()) {
                      handleEdit(comment.id, localEditText.trim());
                    }
                  }}
                  className="px-2.5 py-1 text-[10px] font-medium bg-[#674795] text-white rounded-sm hover:bg-opacity-80 transition-colors"
                >
                  Save
                </button>
              </div>
            </div>
          ) : (
            <>
              {comment.spoiler ? (
                <div className="mt-0.5">
                  <p className="text-gray-400 text-[11px] blur-[3px] select-none">{comment.text}</p>
                  <button
                    onClick={(e) => {
                      const textEl = e.target.previousElementSibling;
                      textEl.classList.toggle('blur-[3px]');
                      textEl.classList.toggle('select-none');
                      e.target.textContent = textEl.classList.contains('blur-[3px]') ? 'Show Spoiler' : 'Hide Spoiler';
                    }}
                    className="text-[9px] text-[#674795] font-semibold hover:underline mt-0.5"
                  >
                    Show Spoiler
                  </button>
                </div>
              ) : (
                <p className="text-gray-300 text-[11px] mt-0.5 break-words leading-relaxed">
                  {comment.replyToUsername && (
                    <span className="text-[#674795] font-bold">@{comment.replyToUsername} </span>
                  )}
                  {comment.text}
                </p>
              )}
            </>
          )}

          <div className="flex items-center gap-1 mt-0.5">
            <button
              onClick={() => {
                setReplyingTo(replyingTo === comment.id ? null : comment.id);
                setLocalReplyText('');
              }}
              className="flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-semibold text-gray-500 hover:text-white hover:bg-white/5 rounded transition-colors"
            >
              Reply
            </button>

            <button
              onClick={() => handleLike(comment.id)}
              className={`flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-semibold rounded transition-colors ${hasLiked ? 'text-[#674795]' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
            >
              <svg className="w-2.5 h-2.5" fill={hasLiked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5" />
              </svg>
              {(comment.likes || []).length > 0 && (comment.likes || []).length}
            </button>

            <button
              onClick={() => handleDislike(comment.id)}
              className={`flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-semibold rounded transition-colors ${hasDisliked ? 'text-red-500' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
            >
              <svg className="w-2.5 h-2.5 rotate-180" fill={hasDisliked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5" />
              </svg>
            </button>

            <div className="relative">
              <button
                onClick={() => setOpenMenu(openMenu === comment.id ? null : comment.id)}
                className="px-1.5 py-0.5 text-[9px] font-semibold text-gray-500 hover:text-white hover:bg-white/5 rounded transition-colors"
              >
                More
              </button>

              {openMenu === comment.id && (
                <div className="absolute right-0 top-full mt-1 bg-[#151515] border border-white/10 rounded-sm shadow-2xl py-1 z-20 min-w-[80px]">
                  {isOwner && (
                    <>
                      <button
                        onClick={() => {
                          setEditingId(comment.id);
                          setLocalEditText(comment.text);
                          setOpenMenu(null);
                        }}
                        className="w-full px-3 py-1.5 text-left text-[10px] text-gray-300 hover:bg-white/5"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => {
                          handleDelete(comment.id);
                          setOpenMenu(null);
                        }}
                        className="w-full px-3 py-1.5 text-left text-[10px] text-red-500 hover:bg-white/5"
                      >
                        Delete
                      </button>
                    </>
                  )}
                  {!isOwner && user && (
                    <button
                      onClick={() => {
                        setReportingId(comment.id);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-[10px] text-gray-300 hover:bg-white/5"
                    >
                      Report
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {reportingId === comment.id && (
            <div className="mt-1.5 p-2 bg-[#151515] border border-white/5 rounded-sm">
              <p className="text-[9px] text-gray-400 mb-1">Reason:</p>
              <input
                type="text"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Provide reason..."
                className="w-full bg-black/40 border border-white/10 rounded-sm px-2 py-1 text-[10px] text-white focus:outline-none focus:border-[#674795]"
              />
              <div className="flex gap-1.5 mt-2 justify-end">
                <button
                  onClick={() => setReportingId(null)}
                  className="px-2 py-0.5 text-[9px] font-medium text-gray-500 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleReport(comment.id)}
                  className="px-2 py-0.5 text-[9px] font-bold bg-red-600 text-white rounded-sm hover:bg-red-700 transition-colors"
                >
                  Report
                </button>
              </div>
            </div>
          )}

          {replyingTo === comment.id && (
            <div className="mt-2 flex gap-2">
              <Image
                src={userProfile?.avatarURL || '/default-avatar.svg'}
                alt="Your avatar"
                width={24}
                height={24}
                className="rounded-sm bg-[#2a2a2a] w-6 h-6 object-cover flex-shrink-0"
              />
              <div className="flex-1">
                <textarea
                  value={localReplyText}
                  onChange={(e) => setLocalReplyText(e.target.value)}
                  placeholder="Add a Reply"
                  className="w-full bg-transparent border-b border-[#3a3a3a] focus:border-[#674795] px-0 py-1 text-white text-[11px] resize-none focus:outline-none transition-colors"
                  rows={1}
                  autoFocus
                />
                <div className="flex items-center justify-between mt-1">
                  <label className="flex items-center gap-1.5 text-[9px] text-gray-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localReplySpoiler}
                      onChange={(e) => setLocalReplySpoiler(e.target.checked)}
                      className="rounded border-gray-700 bg-transparent w-2.5 h-2.5 text-[#674795] focus:ring-0"
                    />
                    Spoiler?
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        setReplyingTo(null);
                        setLocalReplyText('');
                        setLocalReplySpoiler(false);
                      }}
                      className="px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/5 rounded-sm transition-colors"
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
                      className="px-3 py-0.5 text-[10px] font-bold bg-[#674795] text-white rounded-sm hover:bg-opacity-80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!isReply && replyCount > 0 && (
            <button
              onClick={() => loadReplies(comment.id)}
              className="flex items-center gap-1 mt-1 text-[10px] font-bold text-[#674795] hover:underline"
            >
              <svg
                className={`w-2.5 h-2.5 transition-transform ${expandedReplies[comment.id] ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
              </svg>
              {expandedReplies[comment.id] ? 'Hide' : `${replyCount} ${replyCount === 1 ? 'Reply' : 'Replies'}`}
            </button>
          )}

          {expandedReplies[comment.id] && replies[comment.id] && (
            <div className="mt-1">
              {replies[comment.id].map((reply) => (
                <CommentItem
                  key={reply.id}
                  comment={reply}
                  isReply
                  parentUsername={profile.username}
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
      </div>
    </div>
  );
};

export function CommentsSection({ animeId, animeTitle, animePoster, epNum }) {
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
  const textareaRef = useRef(null);
  const sortRef = useRef(null);

  // Close sort dropdown on outside click
  useEffect(() => {
    const handler = (e) => { if (sortRef.current && !sortRef.current.contains(e.target)) setShowSortDropdown(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (!animeId) return;

    const unsubscribe = firestoreService.subscribeToComments(animeId, (newComments) => {
      setComments(newComments);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [animeId]);

  useEffect(() => {
    const fetchUserProfiles = async () => {
      const uids = [...new Set(comments.map(c => c.uid))];
      const profiles = {};

      for (const uid of uids) {
        if (!userProfiles[uid]) {
          const profile = await firestoreService.getUserProfile(uid);
          if (profile) profiles[uid] = profile;
        }
      }

      setUserProfiles(prev => ({ ...prev, ...profiles }));
    };

    if (comments.length > 0) {
      fetchUserProfiles();
    }
  }, [comments]);

  const handleSubmitComment = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to comment');
      return;
    }
    if (!newComment.trim()) {
      toast.error('Comment cannot be empty');
      return;
    }

    setSubmitting(true);
    try {
      await firestoreService.addComment(animeId, user.uid, {
        text: newComment.trim(),
        spoiler: isSpoiler,
        animeTitle,
        animePoster
      });
      setNewComment('');
      setIsSpoiler(false);
      toast.success('Comment posted!');
    } catch (error) {
      toast.error('Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (parentId, replyToUsername, replyTextParam, replySpoilerParam) => {
    if (!user) {
      toast.error('Please sign in to reply');
      return;
    }
    if (!replyTextParam.trim()) {
      toast.error('Reply cannot be empty');
      return;
    }

    try {
      await firestoreService.addComment(animeId, user.uid, {
        text: replyTextParam.trim(),
        spoiler: replySpoilerParam,
        parentId,
        replyToUsername,
        animeTitle,
        animePoster
      });
      setReplyingTo(null);
      toast.success('Reply posted!');

      const repliesData = await firestoreService.getReplies(animeId, parentId);
      setReplies(prev => ({ ...prev, [parentId]: repliesData }));
      setExpandedReplies(prev => ({ ...prev, [parentId]: true }));
    } catch (error) {
      toast.error('Failed to post reply');
    }
  };

  const handleEdit = async (commentId, newText) => {
    if (!newText.trim()) {
      toast.error('Comment cannot be empty');
      return;
    }

    try {
      await firestoreService.updateComment(animeId, commentId, newText.trim());
      setEditingId(null);
      toast.success('Comment updated!');
    } catch (error) {
      toast.error('Failed to update comment');
    }
  };

  const handleDelete = async (commentId) => {
    if (!window.confirm('Are you sure you want to delete this comment?')) return;

    try {
      await firestoreService.deleteComment(animeId, commentId, user.uid);
      toast.success('Comment deleted!');
    } catch (error) {
      toast.error('Failed to delete comment');
    }
  };

  const handleLike = async (commentId) => {
    if (!user) {
      toast.error('Please sign in to like');
      return;
    }
    try {
      await firestoreService.likeComment(animeId, commentId, user.uid);
    } catch (error) {
      toast.error('Failed to like comment');
    }
  };

  const handleDislike = async (commentId) => {
    if (!user) {
      toast.error('Please sign in to dislike');
      return;
    }
    try {
      await firestoreService.dislikeComment(animeId, commentId, user.uid);
    } catch (error) {
      toast.error('Failed to dislike comment');
    }
  };

  const handleReport = async (commentId) => {
    if (!reportReason.trim()) {
      toast.error('Please provide a reason');
      return;
    }

    try {
      await firestoreService.reportComment(animeId, commentId, user.uid, reportReason.trim());
      setReportingId(null);
      setReportReason('');
      setOpenMenu(null);
      toast.success('Comment reported!');
    } catch (error) {
      toast.error('Failed to report comment');
    }
  };

  const loadReplies = async (parentId) => {
    if (expandedReplies[parentId]) {
      setExpandedReplies(prev => ({ ...prev, [parentId]: false }));
      return;
    }

    try {
      const repliesData = await firestoreService.getReplies(animeId, parentId);
      setReplies(prev => ({ ...prev, [parentId]: repliesData }));
      setExpandedReplies(prev => ({ ...prev, [parentId]: true }));
    } catch (error) {
      toast.error('Failed to load replies');
    }
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp.seconds * 1000);
    const now = new Date();
    const diff = (now - date) / 1000;

    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)} minutes ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} hours ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)} days ago`;
    return date.toLocaleDateString();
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
    user,
    userProfile,
    userProfiles,
    formatTime,
    editingId,
    setEditingId,
    handleEdit,
    handleDelete,
    handleLike,
    handleDislike,
    openMenu,
    setOpenMenu,
    reportingId,
    setReportingId,
    reportReason,
    setReportReason,
    handleReport,
    replyingTo,
    setReplyingTo,
    handleReply,
    expandedReplies,
    replies,
    loadReplies
  };

  return (
    <div className="bg-transparent w-full overflow-x-hidden pt-2">

      {/* ── Header: count + EP pill + Sort by ── */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-[15px] sm:text-[16px] font-bold text-white">{comments.length} Comments</h3>

        <div className="flex items-center gap-2">
          {/* EP filter pill */}
          {epNum && (
            <div className="flex items-center h-[34px] px-4 rounded-xl bg-[#222] border border-white/5 text-[13px] font-bold text-white/80 shadow-sm">
              EP {epNum}
            </div>
          )}

          {/* Sort by */}
          <div className="relative" ref={sortRef}>
            <button
              onClick={() => setShowSortDropdown(s => !s)}
              className="flex items-center gap-1.5 h-[34px] px-3.5 rounded-xl bg-[#222] border border-white/5 text-[13px] font-bold text-white/90 hover:bg-[#2a2a2a] transition-all shadow-sm"
            >
              {/* filter icon */}
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-[14px] h-[14px]">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              Sort by
            </button>
            {showSortDropdown && (
              <div className="absolute right-0 top-[calc(100%+6px)] bg-[#161616] border border-white/10 rounded-xl shadow-2xl py-1.5 z-30 min-w-[140px]">
                {['latest', 'top'].map(opt => (
                  <button
                    key={opt}
                    onClick={() => { setSortBy(opt); setShowSortDropdown(false); }}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-[14px] font-semibold transition-colors ${sortBy === opt ? 'text-white' : 'text-white/50 hover:text-white hover:bg-white/5'}`}
                  >
                    <span className={`w-[14px] h-[14px] rounded-full border-[1.5px] flex-shrink-0 flex items-center justify-center ${sortBy === opt ? 'border-white bg-[#222]' : 'border-white/30 bg-transparent'}`}>
                      {sortBy === opt && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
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
      <div className="flex gap-3 mb-8">
        <div className="w-10 h-10 rounded-full bg-[#1e1e1e] overflow-hidden flex-shrink-0 border border-white/5 mt-0.5">
          <Image
            src={userProfile?.avatarURL || '/default-avatar.svg'}
            alt="Your avatar"
            width={40}
            height={40}
            className="w-full h-full object-cover"
          />
        </div>
        <form onSubmit={handleSubmitComment} className="flex-1">
          <div className="bg-[#1e1e1e] rounded-[16px] px-4 py-3 border border-white/5 shadow-sm transition-all focus-within:ring-1 focus-within:ring-white/20">
            <textarea
              ref={textareaRef}
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="What do you think about the story progression?"
              className="w-full bg-transparent text-white text-[14px] font-medium resize-none focus:outline-none leading-relaxed placeholder:text-white/40 placeholder:font-semibold"
              rows={1}
              style={{ minHeight: '44px' }}
            />
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
              <label className="flex items-center gap-2 text-[13px] font-semibold text-white/50 cursor-pointer hover:text-white/80 transition-colors select-none">
                <input
                  type="checkbox"
                  checked={isSpoiler}
                  onChange={(e) => setIsSpoiler(e.target.checked)}
                  className="rounded-[4px] border-white/20 bg-black/20 w-[14px] h-[14px] text-white focus:ring-0 checked:bg-white checked:border-white"
                />
                Spoiler
              </label>

              <div className="flex items-center gap-3">
                {/* image icon placeholder */}
                <button type="button" className="w-[34px] h-[34px] flex items-center justify-center text-white/40 hover:text-white/80 hover:bg-white/5 transition-colors rounded-full">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-[18px] h-[18px]">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                </button>
                {/* submit */}
                <button
                  type="submit"
                  disabled={submitting || !newComment.trim()}
                  className="w-[34px] h-[34px] flex items-center justify-center bg-white text-black rounded-full transition-all disabled:opacity-50 hover:scale-105 active:scale-95 shadow-md"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-[20px] h-[20px]">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="text-center py-8">
          <div className="animate-pulse text-gray-400">Loading comments...</div>
        </div>
      ) : sortedComments.length > 0 ? (
        <div className="divide-y divide-[#1a1a1a]">
          {sortedComments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} {...commentItemProps} />
          ))}
        </div>
      ) : (
        <div className="text-center py-8">
          <p className="text-gray-400">No comments yet. Be the first to comment!</p>
        </div>
      )}
    </div>
  );
}
