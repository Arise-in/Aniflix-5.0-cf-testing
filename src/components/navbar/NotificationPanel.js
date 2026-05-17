"use client";
import React, { useState, useEffect } from 'react';
import { firestoreService } from '@/lib/firestoreService';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, limit, onSnapshot, where } from 'firebase/firestore';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { buildWatchUrl, normalizeWatchType } from '@/utils/watchUrl';
import BrandSpinner from '@/components/BrandSpinner';
import styles from '../../styles/Notificationpanel.module.css';

const safeToDate = (val) => {
  if (!val) return new Date();
  if (typeof val.toDate === 'function') return val.toDate();
  if (val instanceof Date) return val;
  if (val.seconds) return new Date(val.seconds * 1000);
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
};

export default function NotificationPanel({ user, userProfile, onClose, notificationType, onUpdateReadRequests }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 640);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    if (!user) return;

    setLoading(true);

    const personalRef = collection(db, "users", user.uid, "notifications");
    const personalQ = query(personalRef, orderBy("createdAt", "desc"), limit(20));

    let unsubscribeQueue = () => {};
    let activeQueueDocs = [];
    let activePersonalDocs = [];

    const mergeAndSet = (personal, queue) => {
      let readRequests = [];
      try {
        readRequests = JSON.parse(localStorage.getItem(`read_admin_requests_${user.uid}`) || "[]");
      } catch (e) {
        console.error(e);
      }

      const virtualAlerts = (userProfile?.role === "admin" || userProfile?.role === "super_admin")
        ? queue.filter(docSnap => !readRequests.includes(docSnap.id)).map((docSnap) => {
            const data = docSnap.data();
            const title = data.type === "NEW_ANIME" ? "New Anime Submission Request" : "New Episode Upload Request";
            const message = data.type === "NEW_ANIME"
              ? `Studio "${data.studioName}" requested to add a new anime: "${data.payload?.title || 'Unknown'}".`
              : `Studio "${data.studioName}" submitted Ep ${data.payload?.episodeNumber || '?'} for "${data.payload?.animeName || 'Unknown'}".`;

            const createdVal = data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)) : new Date();

            return {
              id: `admin_pending_${docSnap.id}`,
              type: "admin_alert",
              title,
              message,
              read: false,
              createdAt: createdVal,
              data: {
                requestId: docSnap.id,
                requestType: data.type,
                studioName: data.studioName,
                senderAvatar: data.studioAvatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(data.studioName)}&backgroundColor=7000ff&fontFamily=monospace&bold=true`,
                link: "/creator/dashboard"
              }
            };
          })
        : [];

      const merged = [...personal, ...virtualAlerts];
      merged.sort((a, b) => {
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
        return dateB - dateA;
      });

      setNotifications(merged);
      setLoading(false);
    };

    const unsubscribePersonal = onSnapshot(personalQ, (snapshot) => {
      activePersonalDocs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      mergeAndSet(activePersonalDocs, activeQueueDocs);
    }, (error) => {
      console.error("Error listening to personal notifications:", error);
    });

    if (userProfile?.role === "admin" || userProfile?.role === "super_admin") {
      const queueQ = query(
        collection(db, "admin_approval_queue"),
        where("status", "==", "PENDING")
      );

      unsubscribeQueue = onSnapshot(queueQ, (snapshot) => {
        activeQueueDocs = snapshot.docs;
        mergeAndSet(activePersonalDocs, activeQueueDocs);
      }, (error) => {
        console.error("Error listening to admin approval queue:", error);
      });
    }

    return () => {
      unsubscribePersonal();
      unsubscribeQueue();
    };
  }, [user, userProfile]);

  const handleAccept = async (e, notification) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await firestoreService.acceptFriendRequest(notification.id, user.uid, notification.fromUid);
      setNotifications(prev => prev.map(n => 
        n.id === notification.id ? { ...n, read: true, type: 'friend_request_accepted_done' } : n
      ));
      toast.success("Friend request accepted!");
    } catch (error) {
      toast.error("Failed to accept request");
    }
  };

  const handleReject = async (e, notification) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await firestoreService.rejectFriendRequest(notification.id, user.uid);
      setNotifications(prev => prev.filter(n => n.id !== notification.id));
      toast.success("Friend request rejected");
    } catch (error) {
      toast.error("Failed to reject request");
    }
  };

  const handleMarkAsRead = async (notificationId) => {
    try {
      if (typeof notificationId === 'string' && notificationId.startsWith("admin_pending_")) {
        const requestId = notificationId.replace("admin_pending_", "");
        try {
          const currentRead = JSON.parse(localStorage.getItem(`read_admin_requests_${user.uid}`) || "[]");
          const updatedRead = Array.from(new Set([...currentRead, requestId]));
          localStorage.setItem(`read_admin_requests_${user.uid}`, JSON.stringify(updatedRead));
        } catch (e) {
          console.error(e);
        }
        setNotifications(prev => prev.filter(n => n.id !== notificationId));
        if (onUpdateReadRequests) onUpdateReadRequests();
      } else {
        await firestoreService.deleteNotification(user.uid, notificationId);
        setNotifications(prev => prev.filter(n => n.id !== notificationId));
      }
    } catch (error) {
      console.error("Error marking as read:", error);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const personalUnread = notifications.filter(n => !n.read && n.type !== "admin_alert");
      const unreadIds = personalUnread.map(n => n.id);

      if (unreadIds.length > 0) {
        await firestoreService.batchDeleteNotifications(user.uid, unreadIds);
      }

      // Clear virtual admin alerts by storing them in localStorage
      if (userProfile?.role === "admin" || userProfile?.role === "super_admin") {
        const adminAlerts = notifications.filter(n => n.type === "admin_alert");
        const adminRequestIds = adminAlerts.map(n => n.data?.requestId).filter(Boolean);
        if (adminRequestIds.length > 0) {
          try {
            const currentRead = JSON.parse(localStorage.getItem(`read_admin_requests_${user.uid}`) || "[]");
            const updatedRead = Array.from(new Set([...currentRead, ...adminRequestIds]));
            localStorage.setItem(`read_admin_requests_${user.uid}`, JSON.stringify(updatedRead));
          } catch (e) {
            console.error(e);
          }
        }
      }

      setNotifications([]);
      if (onUpdateReadRequests) onUpdateReadRequests();
      toast.success("All notifications marked as read");
    } catch (error) {
      toast.error("Failed to mark all as read");
    }
  };

  const handleNotificationClick = (notification) => {
    const data = notification.data;
    
    if (notification.type === 'friend_request') {
      return;
    }

    if (notification.type === "admin_alert" && data?.requestId) {
      try {
        const currentRead = JSON.parse(localStorage.getItem(`read_admin_requests_${user.uid}`) || "[]");
        const updatedRead = Array.from(new Set([...currentRead, data.requestId]));
        localStorage.setItem(`read_admin_requests_${user.uid}`, JSON.stringify(updatedRead));
      } catch (e) {
        console.error(e);
      }
      setNotifications(prev => prev.filter(n => n.id !== notification.id));
      if (onUpdateReadRequests) onUpdateReadRequests();
    } else {
      handleMarkAsRead(notification.id);
    }

    if (data?.link) {
      onClose();
      router.push(data.link);
      return;
    }

    if (data?.animeId) {
      handleMarkAsRead(notification.id);
      onClose();
      if (data.episodeNumber) {
        const type = normalizeWatchType(data.subdub || data.type || 'sub');
        router.push(buildWatchUrl({
          animeId: data.animeId,
          episodeNumber: data.episodeNumber,
          type,
          server: type === 'hindi' ? (data.server || data.host) : null,
          episodeId: data.episodeId,
        }));
      } else {
        router.push(`/anime/info/${data.animeId}`);
      }
    }
  };

  const getAccentColor = () => {
    switch (notificationType) {
      case 'friend_request': return 'green';
      case 'recommendation': return 'yellow';
      case 'mixed': return 'red';
      default: return 'primary';
    }
  };

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'admin_alert':
        return (
          <div className="w-6 h-6 rounded-full bg-red-500/20 flex items-center justify-center">
            <svg className="w-3.5 h-3.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
        );
      case 'friend_request':
        return (
          <div className="w-6 h-6 rounded-full bg-green-500/20 flex items-center justify-center">
            <svg className="w-3 h-3 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          </div>
        );
      case 'recommendation':
      case 'anime_recommendation':
      case 'video_recommendation':
      case 'episode_recommendation':
      case 'share':
        return (
          <div className="w-6 h-6 rounded-full bg-yellow-500/20 flex items-center justify-center">
            <svg className="w-3 h-3 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
            </svg>
          </div>
        );
      case 'referral_joined':
        return (
          <div className="w-6 h-6 rounded-full bg-blue-500/20 flex items-center justify-center">
            <svg className="w-3 h-3 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
          </div>
        );
      case 'broadcast':
        return (
          <div className="w-6 h-6 rounded-full bg-sky-500/20 flex items-center justify-center">
            <svg className="w-3 h-3 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h2l6-6v16l-6-6H3v-4z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8a4 4 0 010 8" />
            </svg>
          </div>
        );
      default:
        return (
          <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center">
            <svg className="w-3 h-3 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
        );
    }
  };

  const accentColor = getAccentColor();
  const unreadCount = notifications.filter(n => !n.read).length;

  const hasMediaContent = (notification) => {
    return notification.data?.animePoster || notification.data?.episodeThumbnail;
  };

  return (
    <motion.div
      initial={isMobile ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.95 }}
      animate={isMobile ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      exit={isMobile ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.95 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={styles.panelWrapper}
    >
      {/* FIX 2: The blur panel now uses the CSS module which includes -webkit-backdrop-filter
          for Safari/Chrome. The overflow-hidden is kept here (not on the wrapper) so the
          backdrop-filter composites correctly against the content behind it. */}
      <div className={styles.blurPanel}>
        <div className={`h-0.5 bg-gradient-to-r ${
          accentColor === 'green' ? 'from-green-500 via-green-400 to-emerald-500' :
          accentColor === 'yellow' ? 'from-yellow-500 via-amber-400 to-orange-500' :
          accentColor === 'red' ? 'from-red-500 via-pink-500 to-rose-500' :
          'from-primary via-primary/80 to-primary/60'
        }`} />
        
        <div className="p-4 border-b border-white/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-white font-semibold text-sm flex items-center gap-1.5">
                <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  accentColor === 'green' ? 'bg-green-500/20 text-green-400' :
                  accentColor === 'yellow' ? 'bg-yellow-500/20 text-yellow-400' :
                  accentColor === 'red' ? 'bg-red-500/20 text-red-400' :
                  'bg-primary/20 text-primary'
                }`}>
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAllAsRead}
                  className="text-[10px] text-gray-400 hover:text-white transition-colors px-2 py-1 rounded-md hover:bg-white/5 flex items-center gap-1 whitespace-nowrap"
                  title="Mark all read"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="hidden sm:inline">Mark all read</span>
                  <span className="sm:hidden">Mark read</span>
                </button>
              )}
              <Link 
                href="/user/notifications" 
                className="text-[10px] text-gray-400 hover:text-white transition-colors px-2 py-1 rounded-md hover:bg-white/5 flex items-center gap-1 whitespace-nowrap"
                onClick={onClose}
              >
                View All
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
          </div>
        </div>

        <div className="max-h-[480px] overflow-y-auto custom-scrollbar">
          {loading ? (
            <div className="p-8 text-center">
              <BrandSpinner size={24} className="mx-auto" />
            </div>
          ) : notifications.length > 0 ? (
            <div className="p-2 space-y-1">
              {notifications.map((notification, index) => (
                <div 
                  key={notification.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.05 }}
                  onClick={() => handleNotificationClick(notification)}
                  className={`group relative p-3 rounded-xl transition-all duration-200 ${
                    notification.type !== 'friend_request' ? 'cursor-pointer' : ''
                  } ${
                    !notification.read 
                      ? 'bg-white/5 hover:bg-white/10' 
                      : 'hover:bg-white/5'
                  }`}
                >
                  <div className="flex gap-3">
                    <div className="relative shrink-0">
                      {notification.data?.senderAvatar || notification.fromAvatarURL ? (
                        <img
                          src={notification.data.senderAvatar || notification.fromAvatarURL}
                          alt="Avatar"
                          className="w-10 h-10 rounded-xl bg-white/5 object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#7000ff] to-[#00d2ff] flex items-center justify-center font-black text-white uppercase text-xs tracking-wider shadow-md border border-white/10 shrink-0">
                          {notification.data?.studioName ? notification.data.studioName.substring(0, 2) : "AN"}
                        </div>
                      )}
                      <div className="absolute -bottom-1 -right-1">
                        {getNotificationIcon(notification.type)}
                      </div>
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      {notification.title ? (
                        <p className="text-xs font-bold text-white mb-0.5">{notification.title}</p>
                      ) : (
                        (notification.type === 'share' || notification.type === 'anime_recommendation' || notification.type === 'episode_recommendation') && notification.data?.senderName && (
                          <p className="text-xs font-semibold text-white mb-0.5">{notification.data.senderName}</p>
                        )
                      )}
                      <p className="text-xs text-gray-200 leading-relaxed">
                        {notification.type === 'share' || notification.type === 'anime_recommendation' || notification.type === 'episode_recommendation' 
                          ? `shared ${notification.data?.animeTitle || 'an anime'}${notification.data?.episodeNumber ? ` EP ${notification.data.episodeNumber}` : ''} with you`
                          : notification.message}
                      </p>

                      {hasMediaContent(notification) && (
                        <div className="mt-3 relative group/card overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-white/5 to-white/[0.02]">
                          <div className="flex">
                            <div className="relative w-16 sm:w-20 aspect-[2/3] shrink-0 overflow-hidden">
                              <Image
                                src={notification.data.animePoster || notification.data.episodeThumbnail}
                                alt="Preview"
                                fill
                                className="object-cover transition-transform duration-500 group-hover/card:scale-110"
                                unoptimized
                              />
                              <div className="absolute inset-0 bg-gradient-to-r from-transparent to-black/40" />
                            </div>
                            
                            <div className="flex-1 p-2 sm:p-2.5 min-w-0 flex flex-col justify-between">
                              <div>
                                <p className="text-[10px] sm:text-[11px] font-bold text-white line-clamp-2 leading-tight">
                                  {notification.data.animeTitle}
                                </p>
                                
                                {notification.data.episodeNumber && (
                                  <p className="text-[9px] sm:text-[10px] text-blue-400 font-semibold mt-0.5">
                                    EP {notification.data.episodeNumber}
                                  </p>
                                )}
                                
                                {(notification.data.episodeDescription || notification.data.animeDescription) && (
                                  <p className="text-[8px] sm:text-[9px] text-gray-400 mt-1 line-clamp-2 leading-relaxed">
                                    {(notification.data.episodeDescription || notification.data.animeDescription).substring(0, 80)}...
                                  </p>
                                )}
                              </div>
                              
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                {notification.data.animeRating && (
                                  <div className="flex items-center gap-0.5">
                                    <svg className="w-2.5 h-2.5 text-yellow-400" fill="currentColor" viewBox="0 0 24 24">
                                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                                    </svg>
                                    <span className="text-[8px] sm:text-[9px] text-yellow-400 font-bold">
                                      {(notification.data.animeRating / 10).toFixed(1)}
                                    </span>
                                  </div>
                                )}
                                
                                {notification.data.animeGenres?.length > 0 && (
                                  <div className="flex items-center gap-1 flex-wrap">
                                    {notification.data.animeGenres.slice(0, 2).map((genre, i) => (
                                      <span key={i} className="text-[7px] sm:text-[8px] px-1 py-0.5 bg-white/10 text-gray-300 rounded">
                                        {genre}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          
                          {notification.data.note && (
                            <div className="px-2 pb-2 pt-1">
                              <div className="bg-white/5 rounded-lg px-2 py-1.5 border-l-2 border-purple-500/50">
                                <p className="text-[8px] sm:text-[9px] text-gray-300 italic leading-relaxed">{notification.data.note}</p>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-2 mt-2">
                        <p className="text-[10px] text-gray-500">
                          {notification.createdAt ? formatDistanceToNow(safeToDate(notification.createdAt), { addSuffix: true }) : 'Just now'}
                        </p>
                        {!notification.read && (
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            notification.type === 'friend_request' ? 'bg-green-500' :
                            notification.type === 'recommendation' || notification.type === 'anime_recommendation' || notification.type === 'share' ? 'bg-yellow-500' :
                            notification.type === 'broadcast' ? 'bg-sky-500' :
                            'bg-purple-500'
                          }`} />
                        )}
                        
                        {hasMediaContent(notification) && (
                          <span className="text-[9px] text-gray-600 ml-auto flex items-center gap-1">
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                            Click to watch
                          </span>
                        )}
                      </div>

                      {notification.type === 'friend_request' && !notification.read && (
                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={(e) => handleAccept(e, notification)}
                            className="flex-1 bg-green-500/20 hover:bg-green-500/30 text-green-400 text-[10px] font-semibold py-2 rounded-lg transition-all duration-200 border border-green-500/20"
                          >
                            Accept
                          </button>
                          <button
                            onClick={(e) => handleReject(e, notification)}
                            className="flex-1 bg-white/5 hover:bg-white/10 text-gray-300 text-[10px] font-semibold py-2 rounded-lg transition-all duration-200 border border-white/5"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>

                    {!notification.read && notification.type !== 'friend_request' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMarkAsRead(notification.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0 p-1.5 hover:bg-white/10 rounded-lg"
                        title="Mark as read"
                      >
                        <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-12 text-center">
              <div className="w-14 h-14 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </div>
              <p className="text-xs text-gray-500 font-medium">No notifications yet</p>
              <p className="text-[10px] text-gray-600 mt-1">When you get notifications, they'll show up here</p>
            </div>
          )}
        </div>

        <div className="p-3 border-t border-white/5 bg-white/[0.02]">
          <p className="text-[9px] text-gray-600 text-center">
            Notifications are auto-deleted after 15 days
          </p>
        </div>
      </div>
    </motion.div>
  );
}