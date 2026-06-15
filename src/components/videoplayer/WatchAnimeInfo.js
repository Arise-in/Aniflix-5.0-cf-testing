"use client";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Modal, ModalContent, ModalBody, Button } from "@nextui-org/react";
import Addtolist from '../details/Addtolist';
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuthModal } from '@/components/AuthModal';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { useServerConfig, useWatchRoute } from '@/lib/store';
import { getServers } from '@/utils/serverConfig';
import { normalizeServerName } from '@/utils/watchUrl';
import ShareButton from '@/components/ShareButton';

// ─── Icons ────────────────────────────────────────────────────────────────────
const ThumbUp = ({ filled }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
    <path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
  </svg>
);

const ThumbDown = ({ filled }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
    <path d="M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
  </svg>
);

const MicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="23" />
    <line x1="8" y1="23" x2="16" y2="23" />
  </svg>
);

const MonitorIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <line x1="8" y1="21" x2="16" y2="21" />
    <line x1="12" y1="17" x2="12" y2="21" />
  </svg>
);

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
    <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
  </svg>
);

const FlagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
    <line x1="4" y1="22" x2="4" y2="15" />
  </svg>
);

// ─── Add to List Shortcut Dropdown ──────────────────────────────────────────
const PlayIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[14px] h-[14px] flex-shrink-0">
    <polygon points="5 3 19 12 5 21 5 3" />
  </svg>
);

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-[14px] h-[14px] flex-shrink-0">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const EditIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-[14px] h-[14px] flex-shrink-0">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

function AddToListDropdown({ list, onOpenEditor, onQuickStatus, className, label = 'Add to List', size = 'md' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, []);

  const currentStatus = list?.status || null;
  const isWatching = currentStatus === 'watching';
  const isFinished = currentStatus === 'completed';

  const sizeClasses = size === 'sm'
    ? 'h-8 px-4 text-[12px]'
    : 'h-9 px-5 text-[13px]';

  return (
    <div className="relative flex-shrink-0" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className={`${sizeClasses} rounded-full bg-white text-black font-bold hover:bg-white/90 transition-all shadow-sm flex items-center gap-1.5 ${className || ''}`}
      >
        {label}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-[12px] h-[12px] opacity-60">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-[300] bg-[#111111] border border-white/10 rounded-xl shadow-[0_8px_30px_rgba(0,0,0,0.7)] py-1.5 min-w-[170px] overflow-hidden">
          <button
            onClick={() => { onQuickStatus('watching'); setOpen(false); }}
            className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/5 transition-colors ${isWatching ? 'bg-white/5' : ''
              }`}
          >
            <PlayIcon />
            <span className="text-[13px] font-semibold text-white/90 leading-none">{isWatching ? '✓ Watching' : 'Watching'}</span>
          </button>
          <button
            onClick={() => { onQuickStatus('completed'); setOpen(false); }}
            className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/5 transition-colors ${isFinished ? 'bg-white/5' : ''
              }`}
          >
            <CheckIcon />
            <span className="text-[13px] font-semibold text-white/90 leading-none">{isFinished ? '✓ Finished' : 'Finished'}</span>
          </button>
          <div className="my-1.5 border-t border-white/[0.06]" />
          <button
            onClick={() => { onOpenEditor(); setOpen(false); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/5 transition-colors"
          >
            <EditIcon />
            <span className="text-[13px] font-semibold text-[#22c55e] leading-none">Open editor</span>
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Glass Toast ──────────────────────────────────────────────────────────────
function GlassToast({ servers, activeServer, onSelect, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    setTimeout(() => document.addEventListener('touchstart', handler), 50);
    return () => document.removeEventListener('touchstart', handler);
  }, [onClose]);

  const serverDescriptions = {
    Filemoon: 'Hindi dub, Fast',
    RpmShare: 'Hindi dub, Multi quality',
    Pahe: 'Hard sub, Fast, Multi quality',
    Zaza: 'Hard sub',
    Kite: 'Soft sub, Multi quality',
    Meg: 'Hard sub, Multi quality',
  };

  const allServers = [
    ...servers.filter(s => s.type === 'aniflix'),
    ...servers.filter(s => s.type === 'zoro'),
  ];

  return (
    <div className="fixed inset-0 z-[10040] flex items-center justify-center px-4 py-6 sm:hidden">
      {/* backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        ref={ref}
        className="relative w-full max-w-[min(92vw,26rem)] max-h-[min(78vh,42rem)] overflow-hidden rounded-[28px]"
        style={{
          background: 'rgba(10, 10, 14, 0.6)',
          backdropFilter: 'blur(28px)',
          WebkitBackdropFilter: 'blur(28px)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.72)',
        }}
      >
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-sky-400/70 to-transparent" />
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-sky-300/30" />
        </div>
        <p className="text-center text-[13px] font-semibold text-sky-100/55 uppercase tracking-wider pb-3 px-4">Select Server</p>
        <div className="max-h-[min(62vh,34rem)] overflow-y-auto pb-4">
          {allServers.map((server) => {
            const isActive = activeServer === server.name;
            return (
              <button
                key={server.name}
                onClick={() => { onSelect(server); onClose(); }}
                className="w-full flex items-center gap-3 px-5 py-3.5 text-left active:bg-white/5 transition-colors"
              >
                <div className={`w-5 h-5 rounded-full border-[1.5px] flex-shrink-0 flex items-center justify-center transition-all ${isActive ? 'border-sky-300 bg-sky-300/20' : 'border-white/25'}`}>
                  {isActive && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-3 h-3 text-sky-100">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
                <div>
                  <p className={`text-[15px] font-semibold leading-tight ${isActive ? 'text-sky-50' : 'text-white/75'}`}>{server.name}</p>
                  <p className="text-[12px] text-white/42 leading-tight mt-0.5">{serverDescriptions[server.name] || 'Multi quality'}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Desktop Server Dropdown ──────────────────────────────────────────────────
function ServerDropdown({ servers, activeServer, onSelect }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const serverDescriptions = {
    Filemoon: 'Hindi dub, Fast',
    RpmShare: 'Hindi dub, Multi quality',
  };

  const allServers = [
    ...servers.filter(s => s.type === 'aniflix'),
    ...servers.filter(s => s.type === 'zoro'),
  ];

  return (
    <div className="relative hidden sm:block" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors text-[13px] font-semibold text-white"
      >
        <MonitorIcon />
        <span>Server</span>
      </button>
      {open && (
        <div
          className="absolute left-0 top-[calc(100%+8px)] z-50 rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.6)] py-2 min-w-[220px] backdrop-blur-2xl"
          style={{
            background: "rgba(16, 16, 16, 0.65)",
          }}
        >
          {allServers.map((server) => {
            const isActive = activeServer === server.name;
            return (
              <button
                key={server.name}
                onClick={() => { onSelect(server); setOpen(false); }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 transition-colors"
              >
                <div className={`w-5 h-5 rounded-full border-[1.5px] flex-shrink-0 flex items-center justify-center ${isActive ? 'border-white bg-white/20' : 'border-white/25'}`}>
                  {isActive && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-3 h-3 text-white">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
                <div>
                  <p className={`text-[13px] font-semibold leading-tight ${isActive ? 'text-white' : 'text-white/65'}`}>{server.name}</p>
                  <p className="text-[11px] text-white/35 leading-tight mt-0.5">{serverDescriptions[server.name] || 'Multi quality'}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
const WatchAnimeInfo = ({ data, epNum, epId, session }) => {
  const { user } = useAuth();
  const { openAuthModal } = useAuthModal();
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const { selectedServer, setSelectedServer } = useServerConfig();
  const watchRouteServer = useWatchRoute((state) => state.server);
  const servers = getServers();

  const [list, setList] = useState(null);
  const [openlist, setOpenlist] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [userCount, setUserCount] = useState(null);
  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [dominantColor, setDominantColor] = useState(null);
  const [showMobileServers, setShowMobileServers] = useState(false);

  const handleQuickStatus = useCallback(async (statusValue) => {
    if (!user) { openAuthModal(); return; }
    try {
      const animeListData = {
        progress: list?.progress || 0,
        status: statusValue,
        score: list?.score || 0,
        startDate: statusValue === 'watching' && !list?.startDate ? new Date().toISOString().split('T')[0] : (list?.startDate || null),
        finishDate: statusValue === 'completed' ? new Date().toISOString().split('T')[0] : (list?.finishDate || null),
        repeat: list?.repeat || 0,
        notes: list?.notes || null,
        title: data?.title?.[animetitle] || data?.title?.english || data?.title?.romaji || null,
        coverImage: data?.coverImage?.extraLarge || data?.coverImage?.large || null,
        genres: data?.genres || [],
        isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
      };
      await firestoreService.markAnimeStatus(user.uid, data?.id, statusValue, animeListData);
      setList({ id: data?.id, ...animeListData });
      const { toast } = await import('sonner');
      toast.success(statusValue === 'watching' ? 'Added to Watching' : 'Marked as Finished');
    } catch (e) {
      const { toast } = await import('sonner');
      toast.error('Something went wrong');
    }
  }, [user, list, data, animetitle, openAuthModal]);

  const episodesList = Array.isArray(data?.episodes) ? data.episodes : [];
  const currentEpisode = episodesList.find(e =>
    String(e.number) === String(epNum) || e.id === epId
  );

  const title = data?.title?.[animetitle] || data?.title?.english || data?.title?.romaji || data?.title?.native;
  const description = data?.description?.replace(/<[^>]*>?/gm, '') || "";
  const genres = data?.genres || [];
  const coverImage = data?.coverImage?.extraLarge || data?.coverImage?.large || data?.coverImage?.medium;
  const epTitle = currentEpisode?.title || null;
  const epDescription = currentEpisode?.description || currentEpisode?.overview || null;

  const episodeData = epNum ? {
    epNum, epId,
    title: epTitle || `Episode ${epNum}`,
    image: currentEpisode?.img || currentEpisode?.image || null,
    description: epDescription,
  } : null;

  useEffect(() => {
    if (user && data?.id) firestoreService.getAnimeStatus(user.uid, data.id).then(setList);
  }, [user, data?.id]);

  useEffect(() => {
    if (data?.id) firestoreService.getAnimeListCount(data.id).then(setUserCount);
  }, [data?.id]);

  // Extract dominant color
  useEffect(() => {
    if (!coverImage || typeof window === 'undefined') return;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.src = coverImage;
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 10; canvas.height = 15;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 10, 15);
        const px = ctx.getImageData(0, 0, 10, 15).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
        setDominantColor({ r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) });
      } catch { }
    };
  }, [coverImage]);

  const [hasHindiServer, setHasHindiServer] = useState(false);
  useEffect(() => {
    import('@/utils/aniflixFetcher').then(({ findAniflixMatchByTitles }) => {
      findAniflixMatchByTitles([data?.title?.english, data?.title?.romaji, data?.title?.native]).then(match => {
        setHasHindiServer(!!match);
      });
    });
  }, [data]);

  const dc = dominantColor;
  const bgStyle = dc ? {
    background: `linear-gradient(160deg, rgba(${dc.r},${dc.g},${dc.b},0.28) 0%, rgba(${dc.r},${dc.g},${dc.b},0.08) 55%, transparent 100%)`,
  } : {};

  const formatCount = (n) => {
    if (n === null || n === undefined) return '...';
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
    return String(n);
  };

  const handleServerSelect = useCallback((server) => {
    if (server.type === 'zoro') {
      setSelectedServer(null, data?.id);
      return;
    }
    setSelectedServer({ name: server.name, type: server.type }, data?.id);
  }, [data?.id, setSelectedServer]);

  const routeServerCanonical = normalizeServerName(watchRouteServer) || watchRouteServer || null;
  const activeServerName = selectedServer?.name || routeServerCanonical || 'AniKoto';
  const COLLAPSE_LIMIT = 300;
  const needsToggle = description.length > COLLAPSE_LIMIT;

  const formatDate = (dateObj) => {
    if (!dateObj?.year) return null;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = dateObj.month ? months[dateObj.month - 1] + ' ' : '';
    const d = dateObj.day ? dateObj.day + ', ' : '';
    return `${m}${d}${dateObj.year}`;
  };

  const startDate = formatDate(data?.startDate);
  const endDate = formatDate(data?.endDate);

  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);

  // Fetch initial like stats when data is available
  useEffect(() => {
    if (!data?.id) return;
    // Get stats including likes and whether user liked (if authenticated)
    const url = new URL('/api/anime/stats', location.origin);
    url.searchParams.set('animeId', data.id);
    if (user?.uid) url.searchParams.set('uid', user.uid);
    fetch(url.toString())
      .then(r => r.json())
      .then(res => {
        if (typeof res.likes === 'number') setLikeCount(res.likes);
        if (typeof res.liked === 'boolean') setLiked(res.liked);
      })
      .catch(() => {});
  }, [data?.id, user?.uid]);

  if (!data) return null;

  // ── Pill button base classes ──
  const pill = "flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors text-[13px] font-semibold text-white flex-shrink-0";

  return (
    <div className="mt-2 w-full">
      {/* ════════════════════════════════════════════════════════
          DESKTOP LAYOUT  (sm and up)
      ════════════════════════════════════════════════════════ */}
      <div className="hidden sm:block rounded-xl border border-white/5 overflow-hidden" style={bgStyle}>
        <div className="px-5 pt-4 pb-5">

          {/* Row 1: thumbnail + title + users ↔ Add to List + actions */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* Thumbnail */}
            {coverImage && (
              <Link href={`/anime/info/${data.id}`} className="flex-shrink-0">
                <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-white/15">
                  <Image src={coverImage} alt={title || ''} width={40} height={40} className="w-full h-full object-cover" />
                </div>
              </Link>
            )}

            {/* Title + users */}
            <div className="min-w-0 flex-1">
              <Link href={`/anime/info/${data.id}`}>
                <p className="text-[14px] font-bold text-white truncate hover:underline leading-tight max-w-[320px] xl:max-w-[500px]">{title}</p>
              </Link>
              <p className="text-[12px] text-white/45 font-medium">
                {userCount !== null ? `${formatCount(userCount)} users` : '...'}
              </p>
            </div>

            {/* Add to List shortcut dropdown */}
            <AddToListDropdown
              list={list}
              onOpenEditor={() => user ? setOpenlist(true) : openAuthModal()}
              onQuickStatus={handleQuickStatus}
            />

            {/* Divider */}
            <div className="w-px h-6 bg-white/10 flex-shrink-0" />

            {/* Like / Dislike */}
            <div className="flex items-center rounded-full bg-white/10 overflow-hidden h-9 flex-shrink-0">
              <button
                onClick={async () => {
                  if (!user) { openAuthModal(); return; }
                  try {
                    const res = await fetch('/api/anime/stats', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'toggle_like', animeId: data.id, uid: user.uid }),
                    });
                    const json = await res.json();
                    if (typeof json.likes === 'number') setLikeCount(json.likes);
                    if (typeof json.liked === 'boolean') setLiked(json.liked);
                  } catch (e) {
                    console.error('Like toggle error', e);
                  }
                }}
                className={`flex items-center gap-1.5 px-3.5 h-full text-[13px] font-semibold transition-colors border-r border-white/10 hover:bg-white/10 ${liked ? 'text-white' : 'text-white/65'}`}
              >
                <ThumbUp filled={liked} />
                <span>{likeCount}</span>
              </button>
              <button
                onClick={() => { setDisliked(d => !d); if (liked) setLiked(false); }}
                className={`flex items-center px-3.5 h-full transition-colors hover:bg-white/10 ${disliked ? 'text-white' : 'text-white/65'}`}
              >
                <ThumbDown filled={disliked} />
              </button>
            </div>

            {/* Dub */}
            {hasHindiServer && (
              <button
                onClick={() => {
                  if (selectedServer?.type === 'aniflix') {
                    setSelectedServer(null, data?.id); // Switch back to Sub
                  } else {
                    const s = servers.find(s => s.type === 'aniflix');
                    if (s) handleServerSelect(s); // Switch to Dub
                  }
                }}
                className={`${pill} ${selectedServer?.type === 'aniflix' ? '!bg-white/30' : ''}`}
                title={selectedServer?.type === 'aniflix' ? "Switch to Sub" : "Switch to Hindi Dub"}
              >
                <MicIcon /> {selectedServer?.type === 'aniflix' ? "Sub" : "Dub"}
              </button>
            )}

            {/* Server – desktop dropdown */}
            <ServerDropdown servers={servers} activeServer={activeServerName} onSelect={handleServerSelect} />

            {/* Share */}
            <div className="flex items-center h-9 rounded-full bg-white/10 overflow-hidden flex-shrink-0">
              <ShareButton
                animeData={data}
                episodeData={episodeData}
                showLabel
                className="flex items-center gap-1.5 h-full px-3.5 hover:bg-white/20 transition-colors text-[13px] font-semibold text-white/90 hover:text-white"
              />
            </div>

            {/* Report */}
            <button className={pill}>
              <FlagIcon /> Report
            </button>
          </div>

          {/* Episode views + date + description */}
          {(data?.popularity || epDescription) && (
            <div className="mt-4 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-2 mb-1.5">
                {data?.popularity && <span className="text-[13px] font-bold text-white">{formatCount(data.popularity)} views</span>}
                {startDate && <><span className="text-white/30">•</span><span className="text-[13px] text-white/55">{startDate}</span></>}
              </div>
              {epDescription && <p className="text-[13px] text-white/65 leading-relaxed">{epDescription}</p>}
            </div>
          )}

          {/* Poster + Studio/Status/Aired + Title + synopsis */}
          <div className="mt-4 flex gap-4 pt-4 border-t border-white/[0.07]">
            {coverImage && (
              <Link href={`/anime/info/${data.id}`} className="flex-shrink-0">
                <div className="w-[80px] xl:w-[96px] aspect-[2/3] relative rounded-lg overflow-hidden border border-white/10 shadow-lg">
                  <Image src={coverImage} alt={title || ''} fill className="object-cover" />
                </div>
              </Link>
            )}
            <div className="flex-1 min-w-0">
              <div className="grid grid-cols-3 gap-x-4 gap-y-2 mb-3">
                {data?.studios?.nodes?.[0]?.name && (
                  <div>
                    <p className="text-[11px] text-white/40 mb-0.5">Studio</p>
                    <p className="text-[13px] font-bold text-white">{data.studios.nodes[0].name}</p>
                  </div>
                )}
                {data?.status && (
                  <div>
                    <p className="text-[11px] text-white/40 mb-0.5">Status</p>
                    <p className="text-[13px] font-bold text-white">{data.status}</p>
                  </div>
                )}
                {(startDate || endDate) && (
                  <div>
                    <p className="text-[11px] text-white/40 mb-0.5">Aired</p>
                    <p className="text-[13px] font-bold text-white leading-snug">
                      {startDate}{endDate && endDate !== startDate ? ` - ${endDate}` : ''}
                    </p>
                  </div>
                )}
              </div>
              <Link href={`/anime/info/${data.id}`}>
                <h1 className="text-[17px] xl:text-[19px] font-bold text-white leading-snug hover:underline mb-2">{title}</h1>
              </Link>
            </div>
          </div>

          {/* Full synopsis */}
          {description && (
            <div className="mt-4 pt-4 border-t border-white/[0.07]">
              <p className={`text-[13px] text-white/65 leading-relaxed ${!isExpanded && needsToggle ? 'line-clamp-4' : ''}`}>
                {description}
              </p>
              {data?.source && <p className="text-[11px] text-white/30 mt-1.5 italic">(Source: {data.source})</p>}
              {needsToggle && (
                <div className="flex justify-end mt-1">
                  <button onClick={() => setIsExpanded(e => !e)} className="text-[13px] text-white font-bold hover:text-white/75">
                    {isExpanded ? 'Show less' : 'Show more'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Genres */}
          {genres.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {genres.map(g => (
                <span
                  key={g}
                  className="px-3 py-1 rounded-full text-[12px] font-semibold text-white border border-white/10 bg-white/5"
                  style={dc ? { borderColor: `rgba(${dc.r},${dc.g},${dc.b},0.45)` } : {}}
                >{g}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════
          MOBILE LAYOUT  (below sm)
      ════════════════════════════════════════════════════════ */}
      <div className="sm:hidden" style={bgStyle ? { ...bgStyle, borderRadius: '12px', border: '1px solid rgba(255,255,255,0.05)' } : {}}>
        <div className="px-3 pt-3 pb-4">

          {/* Row: thumbnail + title/users + Add to List */}
          <div className="flex items-start gap-2.5 mb-3">
            {coverImage && (
              <Link href={`/anime/info/${data.id}`} className="flex-shrink-0">
                <div className="mt-0.5 w-9 h-9 rounded-full overflow-hidden border-2 border-white/15">
                  <Image src={coverImage} alt={title || ''} width={36} height={36} className="w-full h-full object-cover" />
                </div>
              </Link>
            )}
            <div className="min-w-0 flex-1 pr-1 pt-0.5">
              <Link href={`/anime/info/${data.id}`}>
                <p className="line-clamp-2 break-words text-[12.5px] min-[380px]:text-[13px] font-bold text-white hover:underline leading-[1.12]">
                  {title}
                </p>
              </Link>
              <p className="mt-1 line-clamp-1 text-[10.5px] min-[380px]:text-[11px] text-white/45 leading-tight">
                {userCount !== null ? `${formatCount(userCount)} users` : '...'}
              </p>
            </div>
            <div className="flex-shrink-0 pt-0.5">
              <AddToListDropdown
                list={list}
                onOpenEditor={() => user ? setOpenlist(true) : openAuthModal()}
                onQuickStatus={handleQuickStatus}
                size="sm"
              />
            </div>
          </div>

          {/* Scrollable action pills row */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-0.5 -mx-0.5 px-0.5">
            {/* Like / Dislike */}
            <div className="flex items-center rounded-full bg-white/10 overflow-hidden h-8 flex-shrink-0">
              <button
                onClick={() => { setLiked(l => !l); if (disliked) setDisliked(false); }}
                className={`flex items-center gap-1.5 px-3 h-full text-[12px] font-semibold border-r border-white/10 ${liked ? 'text-white' : 'text-white/65'}`}
              >
                <ThumbUp filled={liked} /><span>{likeCount}</span>
              </button>
              <button
                onClick={() => { setDisliked(d => !d); if (liked) setLiked(false); }}
                className={`flex items-center px-3 h-full ${disliked ? 'text-white' : 'text-white/65'}`}
              >
                <ThumbDown filled={disliked} />
              </button>
            </div>

            {/* Dub */}
            {hasHindiServer && (
              <button
                onClick={() => {
                  if (selectedServer?.type === 'aniflix') {
                    setSelectedServer(null, data?.id); // Switch back to Sub
                  } else {
                    const s = servers.find(s => s.type === 'aniflix');
                    if (s) handleServerSelect(s); // Switch to Dub
                  }
                }}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 text-[12px] font-semibold text-white flex-shrink-0 ${selectedServer?.type === 'aniflix' ? '!bg-white/30' : ''}`}
                title={selectedServer?.type === 'aniflix' ? "Switch to Sub" : "Switch to Hindi Dub"}
              >
                <MicIcon /> {selectedServer?.type === 'aniflix' ? "Sub" : "Dub"}
              </button>
            )}

            {/* Server – mobile toast */}
            <button
              onClick={() => setShowMobileServers(true)}
              className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 text-[12px] font-semibold text-white flex-shrink-0"
            >
              <MonitorIcon /> Server
            </button>

            {/* Share */}
            <div className="flex items-center h-8 rounded-full bg-white/10 overflow-hidden flex-shrink-0">
              <ShareButton
                animeData={data}
                episodeData={episodeData}
                showLabel
                className="flex items-center gap-1.5 h-full px-3 text-[12px] font-semibold text-white/90"
              />
            </div>

            {/* Report */}
            <button className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 text-[12px] font-semibold text-white flex-shrink-0">
              <FlagIcon /> Report
            </button>
          </div>

          {/* Episode views + date + desc */}
          {(data?.popularity || epDescription) && (
            <div className="mt-3 pt-3 border-t border-white/[0.07]">
              <div className="flex items-center gap-2 mb-1">
                {data?.popularity && <span className="text-[12px] font-bold text-white">{formatCount(data.popularity)} views</span>}
                {startDate && <><span className="text-white/30 text-[11px]">•</span><span className="text-[12px] text-white/50">{startDate}</span></>}
              </div>
              {epDescription && <p className="text-[12px] text-white/60 leading-relaxed">{epDescription}</p>}
            </div>
          )}

          {/* Poster + meta + title */}
          <div className="mt-3 pt-3 border-t border-white/[0.07] flex gap-3">
            {coverImage && (
              <Link href={`/anime/info/${data.id}`} className="flex-shrink-0">
                <div className="w-[72px] aspect-[2/3] relative rounded-lg overflow-hidden border border-white/10 shadow-md">
                  <Image src={coverImage} alt={title || ''} fill className="object-cover" />
                </div>
              </Link>
            )}
            <div className="flex-1 min-w-0">
              {/* Meta: studio / status / aired in tighter layout */}
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 mb-2">
                {data?.studios?.nodes?.[0]?.name && (
                  <div>
                    <p className="text-[10px] text-white/40">Studio</p>
                    <p className="text-[12px] font-bold text-white">{data.studios.nodes[0].name}</p>
                  </div>
                )}
                {data?.status && (
                  <div>
                    <p className="text-[10px] text-white/40">Status</p>
                    <p className="text-[12px] font-bold text-white">{data.status}</p>
                  </div>
                )}
                {(startDate || endDate) && (
                  <div>
                    <p className="text-[10px] text-white/40">Aired</p>
                    <p className="text-[12px] font-bold text-white leading-snug">
                      {startDate}{endDate && endDate !== startDate ? ` - ${endDate}` : ''}
                    </p>
                  </div>
                )}
              </div>
              <Link href={`/anime/info/${data.id}`}>
                <h1 className="text-[15px] font-bold text-white leading-snug hover:underline mb-1">{title}</h1>
              </Link>
            </div>
          </div>

          {/* Full synopsis */}
          {description && (
            <div className="mt-3 pt-3 border-t border-white/[0.07]">
              <p className={`text-[12px] text-white/60 leading-relaxed ${!isExpanded && needsToggle ? 'line-clamp-3' : ''}`}>
                {description}
              </p>
              {data?.source && <p className="text-[10px] text-white/30 mt-1 italic">(Source: {data.source})</p>}
              {needsToggle && (
                <div className="flex justify-end mt-1">
                  <button onClick={() => setIsExpanded(e => !e)} className="text-[12px] text-white font-bold">
                    {isExpanded ? 'Show less' : 'Show more'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Genres */}
          {genres.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {genres.map(g => (
                <span
                  key={g}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-white border border-white/10 bg-white/5"
                  style={dc ? { borderColor: `rgba(${dc.r},${dc.g},${dc.b},0.45)` } : {}}
                >{g}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Mobile Server Glass Toast ── */}
      {showMobileServers && (
        <GlassToast
          servers={servers}
          activeServer={activeServerName}
          onSelect={handleServerSelect}
          onClose={() => setShowMobileServers(false)}
        />
      )}

      {/* ── Add to List Modal ── */}
      {user ? (
        <Modal
          isOpen={openlist}
          onOpenChange={() => setOpenlist(o => !o)}
          size="3xl"
          backdrop="blur"
          placement="center"
          scrollBehavior="inside"
          classNames={{
            base: "max-sm:m-0 max-sm:rounded-b-none max-sm:fixed max-sm:bottom-0 bg-[#111111] overflow-hidden",
            wrapper: "max-sm:items-end",
            body: "p-0",
            closeButton: "top-3 right-3 z-10 text-white/50 hover:text-white hover:bg-white/10"
          }}
        >
          <ModalContent>
            {() => (
              <ModalBody>
                <Addtolist
                  session={session}
                  setList={setList}
                  list={list}
                  id={data?.id}
                  eplength={data?.episodes || data?.nextAiringEpisode?.episode - 1 || 24}
                  Handlelist={() => setOpenlist(o => !o)}
                  title={title}
                  coverImage={coverImage}
                  genres={data?.genres || []}
                  isAdult={Boolean(data?.isAdult || data?._aniflixData?.isAdult)}
                />
              </ModalBody>
            )}
          </ModalContent>
        </Modal>
      ) : (
        <Modal
          isOpen={openlist}
          onOpenChange={() => setOpenlist(o => !o)}
          size="xs"
          backdrop="blur"
          hideCloseButton={true}
          placement="center"
          radius="lg"
        >
          <ModalContent>
            {() => (
              <ModalBody className="py-8 px-6">
                <div className="text-center flex flex-col justify-center items-center">
                  <p className="text-lg mb-6 font-medium">Sign in to manage your list</p>
                  <Button
                    className="font-semibold py-6 px-8 bg-[#ef4444] text-white rounded-xl flex items-center gap-2 w-full shadow-lg"
                    onPress={() => { setOpenlist(false); openAuthModal(); }}
                  >
                    Sign In to Aniflix
                  </Button>
                </div>
              </ModalBody>
            )}
          </ModalContent>
        </Modal>
      )}
    </div>
  );
};

export default WatchAnimeInfo;

