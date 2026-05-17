"use client"
import React, { useState, useEffect } from 'react';
import { Usernotifications } from '@/lib/AnilistUser';
import Image from 'next/image';
import { NotificationTime, formatTimeStamp } from '@/utils/TimeFunctions';
import Skeleton from "react-loading-skeleton";
import Link from "next/link";
import { useRouter } from 'next/navigation';
const signIn = (provider) => { window.location.href = `/api/auth/signin?callbackUrl=${encodeURIComponent(window.location.href)}`; };
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { useAuthModal } from '@/components/AuthModal';

function Notifications({ session }) {
    const router = useRouter();
    const [firebaseNotifications, setFirebaseNotifications] = useState([]);
    const [firebaseLoading, setFirebaseLoading] = useState(true);
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const { user, userProfile } = useAuth();
    const { openAuthModal } = useAuthModal();

    const fetchFirebaseNotifications = async () => {
        if (!user) {
            setFirebaseLoading(false);
            return;
        }
        try {
            // 1. Fetch personal notifications
            const personalData = await firestoreService.getNotifications(user.uid, 50);

            // 2. Fetch global broadcasts
            let globalData = [];
            try {
                globalData = await firestoreService.getGlobalBroadcasts(50);
            } catch (err) {
                console.error("Failed to fetch global broadcasts:", err);
            }

            // Merge and apply local storage read/delete states
            const deletedGlobalIds = JSON.parse(localStorage.getItem(`deleted_global_broadcasts_${user.uid}`) || '[]');
            const readGlobalIds = JSON.parse(localStorage.getItem(`read_global_broadcasts_${user.uid}`) || '[]');

            const merged = [...personalData, ...globalData]
                .filter(n => !(n.isGlobal && deletedGlobalIds.includes(n.id)))
                .map(n => {
                    if (n.isGlobal) {
                        return { ...n, read: readGlobalIds.includes(n.id) };
                    }
                    return n;
                });

            // Sort by createdAt descending
            merged.sort((a, b) => {
                const timeA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : Date.now());
                const timeB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : Date.now());
                return timeB - timeA;
            });

            setFirebaseNotifications(merged);
        } catch (error) {
            console.error("Error fetching notifications:", error);
        } finally {
            setFirebaseLoading(false);
        }
    };

    useEffect(() => {
        fetchFirebaseNotifications();
    }, [user]);

    const handleAccept = async (notification) => {
        try {
            await firestoreService.acceptFriendRequest(notification.id, user.uid, notification.fromUid);
            setFirebaseNotifications(prev => prev.map(n => 
                n.id === notification.id ? { ...n, read: true, type: 'friend_request_accepted_done' } : n
            ));
            toast.success("Friend request accepted!");
        } catch (error) {
            toast.error("Failed to accept request");
        }
    };

    const handleReject = async (notification) => {
        try {
            await firestoreService.rejectFriendRequest(notification.id, user.uid);
            setFirebaseNotifications(prev => prev.filter(n => n.id !== notification.id));
            toast.success("Friend request rejected");
        } catch (error) {
            toast.error("Failed to reject request");
        }
    };

    const handleMarkAsRead = async (notification) => {
        try {
            if (notification.isGlobal) {
                const readGlobalIds = JSON.parse(localStorage.getItem(`read_global_broadcasts_${user.uid}`) || '[]');
                if (!readGlobalIds.includes(notification.id)) {
                    readGlobalIds.push(notification.id);
                    localStorage.setItem(`read_global_broadcasts_${user.uid}`, JSON.stringify(readGlobalIds));
                }
                setFirebaseNotifications(prev => prev.map(n => 
                    n.id === notification.id ? { ...n, read: true } : n
                ));
            } else {
                await firestoreService.markNotificationAsRead(user.uid, notification.id).catch(() => {});
                setFirebaseNotifications(prev => prev.map(n => 
                    n.id === notification.id ? { ...n, read: true } : n
                ));
            }
            toast.success("Marked as read");
            window.dispatchEvent(new CustomEvent('admin-requests-read-update'));
        } catch (error) {
            console.error("Error marking as read:", error);
        }
    };

    const handleMarkAllAsRead = async () => {
        try {
            const unreadNotifications = firebaseNotifications.filter(n => !n.read);
            if (unreadNotifications.length === 0) return;

            const personalUnreadIds = unreadNotifications.filter(n => !n.isGlobal).map(n => n.id);
            const globalUnreadIds = unreadNotifications.filter(n => n.isGlobal).map(n => n.id);

            if (personalUnreadIds.length > 0) {
                await firestoreService.batchDeleteNotifications(user.uid, personalUnreadIds);
            }

            if (globalUnreadIds.length > 0) {
                const readGlobalIds = JSON.parse(localStorage.getItem(`read_global_broadcasts_${user.uid}`) || '[]');
                const newReadIds = [...new Set([...readGlobalIds, ...globalUnreadIds])];
                localStorage.setItem(`read_global_broadcasts_${user.uid}`, JSON.stringify(newReadIds));
            }

            setFirebaseNotifications(prev => prev.map(n => ({ ...n, read: true })));
            toast.success("All notifications marked as read");
            window.dispatchEvent(new CustomEvent('admin-requests-read-update'));
        } catch (error) {
            toast.error("Failed to mark all as read");
        }
    };

    const handleClearAll = async () => {
        try {
            const personalIds = firebaseNotifications.filter(n => !n.isGlobal).map(n => n.id);
            const globalIds = firebaseNotifications.filter(n => n.isGlobal).map(n => n.id);

            if (personalIds.length > 0) {
                await firestoreService.batchDeleteNotifications(user.uid, personalIds);
            }

            if (globalIds.length > 0) {
                const deletedGlobalIds = JSON.parse(localStorage.getItem(`deleted_global_broadcasts_${user.uid}`) || '[]');
                const newDeletedIds = [...new Set([...deletedGlobalIds, ...globalIds])];
                localStorage.setItem(`deleted_global_broadcasts_${user.uid}`, JSON.stringify(newDeletedIds));
            }

            setFirebaseNotifications([]);
            toast.success("Cleared all notifications");
            window.dispatchEvent(new CustomEvent('admin-requests-read-update'));
        } catch (error) {
            toast.error("Failed to clear notifications");
        }
    };

    const handleDeleteNotification = async (notification) => {
        try {
            if (notification.isGlobal) {
                const deletedGlobalIds = JSON.parse(localStorage.getItem(`deleted_global_broadcasts_${user.uid}`) || '[]');
                deletedGlobalIds.push(notification.id);
                localStorage.setItem(`deleted_global_broadcasts_${user.uid}`, JSON.stringify(deletedGlobalIds));
                setFirebaseNotifications(prev => prev.filter(n => n.id !== notification.id));
            } else {
                await firestoreService.deleteNotification(user.uid, notification.id);
                setFirebaseNotifications(prev => prev.filter(n => n.id !== notification.id));
            }
            toast.success("Notification deleted");
            window.dispatchEvent(new CustomEvent('admin-requests-read-update'));
        } catch (error) {
            toast.error("Failed to delete notification");
        }
    };

    const unreadCount = firebaseNotifications.filter(n => !n.read).length;

    if (!user) {
        return (
            <div className="flex justify-center items-center min-h-[80vh] bg-[#07070a] px-4 text-white">
                <div className="text-center flex flex-col justify-center items-center gap-6 max-w-md">
                    <div className="w-20 h-20 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center shadow-2xl">
                        <svg className="w-10 h-10 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                        </svg>
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold tracking-tight text-white mb-2">Please Login</h2>
                        <p className="text-sm text-gray-400">Sign in to view system broadcasts, claims, approvals, and friend notifications.</p>
                    </div>
                    <button 
                        className="w-full font-bold outline-none border border-red-500/30 py-3 px-6 bg-red-500 hover:bg-red-600 rounded-xl flex items-center justify-center transition hover:shadow-[0_0_20px_rgba(239,68,68,0.3)] cursor-pointer" 
                        onClick={() => openAuthModal()}
                    >
                        Login with Aniflix
                    </button>
                </div>
            </div>
        );
    }

    const newNotifications = firebaseNotifications.filter(n => !n.read);
    const olderNotifications = firebaseNotifications.filter(n => n.read);

    return (
        <div className="min-h-screen bg-[#07070a] pt-24 text-white">
            <div className="mx-auto max-w-4xl px-4 pb-24 sm:px-6">
                
                {/* 1. GORGEOUS USER PROFILE CARD AT THE TOP */}
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white/[0.04] to-white/[0.01] border border-white/[0.08] p-6 sm:p-8 mb-8 shadow-2xl backdrop-blur-xl">
                    <div className="absolute top-0 right-0 w-80 h-80 bg-red-500/5 rounded-full filter blur-[80px] pointer-events-none" />
                    <div className="flex flex-col sm:flex-row items-center gap-6">
                        <div className="relative shrink-0 group">
                            <div className="absolute -inset-1 bg-gradient-to-r from-red-500 to-purple-600 rounded-2xl blur opacity-30 group-hover:opacity-60 transition duration-500" />
                            <Image 
                                src={userProfile?.avatarURL || user?.photoURL || session?.user?.image?.large || '/default-avatar.svg'} 
                                alt="Profile" 
                                width={88} 
                                height={88} 
                                className="relative w-[88px] h-[88px] rounded-2xl object-cover border border-white/10 bg-white/5" 
                                unoptimized
                            />
                        </div>
                        <div className="text-center sm:text-left flex-1 min-w-0">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white select-all">
                                    {userProfile?.username || user?.displayName || session?.user?.name || 'User'}
                                </h2>
                                <span className="inline-flex self-center sm:self-auto px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-500/10 border border-red-500/20 text-red-400">
                                    {userProfile?.role || 'User'}
                                </span>
                            </div>
                            <p className="text-xs text-white/50 mt-1.5 font-medium">Aniflix Official Account</p>
                            <div className="flex flex-wrap justify-center sm:justify-start gap-4 mt-3 text-[11px] text-white/35 font-medium">
                                {userProfile?.email && (
                                    <span className="flex items-center gap-1.5">
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                        </svg>
                                        {userProfile.email}
                                    </span>
                                )}
                                {session?.user?.createdAt && (
                                    <span className="flex items-center gap-1.5">
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                        </svg>
                                        Joined: {formatTimeStamp(session.user.createdAt)}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
                
                {/* 2. HEADER ACTION PANEL */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
                    <div className="flex items-center gap-4">
                        <button 
                            onClick={() => {
                                if (window.history.length > 1) {
                                    router.back();
                                } else {
                                    router.push("/");
                                }
                            }}
                            className="w-10 h-10 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.08] hover:border-white/[0.15] flex items-center justify-center transition cursor-pointer"
                            title="Go Back"
                        >
                            <svg className="w-5 h-5 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                            </svg>
                        </button>
                        <div>
                            <h3 className="text-xl font-extrabold tracking-tight text-white">Inbox notifications</h3>
                            <p className="text-xs text-white/45 mt-0.5 font-semibold">
                                {unreadCount > 0 ? `${unreadCount} unread` : "No unread notifications"}
                            </p>
                        </div>
                    </div>
                    
                    {firebaseNotifications.length > 0 && (
                        <div className="flex gap-2.5">
                            {unreadCount > 0 && (
                                <button 
                                    onClick={handleMarkAllAsRead}
                                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.08] hover:border-white/[0.15] rounded-xl text-white/80 hover:text-white transition cursor-pointer"
                                >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                    </svg>
                                    Mark all read
                                </button>
                            )}
                            <button 
                                onClick={handleClearAll}
                                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-white/[0.03] border border-white/[0.08] hover:bg-red-500/10 hover:border-red-500/25 rounded-xl text-white/80 hover:text-red-400 transition cursor-pointer"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                                Clear all
                            </button>
                        </div>
                    )}
                </div>

                {/* NOTIFICATIONS LISTS */}
                {firebaseLoading ? (
                    <div className="space-y-4">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="h-20 w-full rounded-2xl bg-white/[0.02] border border-white/[0.05] animate-pulse" />
                        ))}
                    </div>
                ) : firebaseNotifications.length > 0 ? (
                    <div className="space-y-8">
                        
                        {/* NEW NOTIFICATIONS */}
                        {newNotifications.length > 0 && (
                            <div className="space-y-3">
                                <h3 className="text-xs font-bold text-red-500 tracking-widest uppercase">New</h3>
                                <div className="space-y-2.5">
                                    {newNotifications.map((n) => (
                                        <NotificationRow 
                                            key={n.id} 
                                            n={n} 
                                            onAccept={handleAccept} 
                                            onReject={handleReject} 
                                            onRead={handleMarkAsRead}
                                            onDelete={handleDeleteNotification}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* OLDER NOTIFICATIONS */}
                        {olderNotifications.length > 0 && (
                            <div className="space-y-3">
                                <h3 className="text-xs font-bold text-white/30 tracking-widest uppercase">Older</h3>
                                <div className="space-y-2.5">
                                    {olderNotifications.map((n) => (
                                        <NotificationRow 
                                            key={n.id} 
                                            n={n} 
                                            onAccept={handleAccept} 
                                            onReject={handleReject} 
                                            onRead={handleMarkAsRead}
                                            onDelete={handleDeleteNotification}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}

                    </div>
                ) : (
                    /* EMPTY STATE */
                    <div className="flex flex-col items-center justify-center py-20 text-center rounded-[32px] bg-white/[0.01] border border-white/[0.03]">
                        <div className="w-16 h-16 bg-white/[0.03] border border-white/[0.08] rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-inner">
                            <svg className="w-7 h-7 text-white/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                            </svg>
                        </div>
                        <h3 className="text-lg font-bold text-white mb-1">No notifications yet</h3>
                        <p className="text-xs text-white/45 max-w-xs leading-relaxed">Broadcast announcements and system updates will appear here.</p>
                    </div>
                )}

            </div>
        </div>
    );
}

/* 
  3. COMPREHENSIVE DYNAMIC NOTIFICATION DETAILS MAPPER WITH 15+ HIGH QUALITY SVG ICONS
*/
function getNotificationDetails(n) {
    const title = String(n.title || '').toLowerCase();
    const msg = String(n.message || '').toLowerCase();
    const type = String(n.type || '').toLowerCase();

    // Icon 1: Friend Request Sent/Received
    if (type === 'friend_request' || msg.includes('friend request') || msg.includes('added you')) {
        return {
            badgeText: "FRIEND REQUEST",
            badgeClass: "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400",
            iconBgClass: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
            )
        };
    }

    // Icon 2: Friend Accepted
    if (type === 'friend_request_accepted' || msg.includes('accepted your friend') || msg.includes('are now friends')) {
        return {
            badgeText: "FRIEND ACCEPTED",
            badgeClass: "bg-teal-500/10 border border-teal-500/20 text-teal-400",
            iconBgClass: "bg-teal-500/10 text-teal-400 border border-teal-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
            )
        };
    }

    // Icon 3: Discord / Social Joining
    if (msg.includes('discord') || msg.includes('join discord') || msg.includes('server')) {
        return {
            badgeText: "COMMUNITY",
            badgeClass: "bg-sky-500/10 border border-sky-500/20 text-sky-400",
            iconBgClass: "bg-sky-500/10 text-sky-400 border border-sky-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" />
                </svg>
            )
        };
    }

    // Icon 4: Bug Fix / Maintenance
    if (msg.includes('bug') || msg.includes('fix') || msg.includes('patch') || msg.includes('maintenance')) {
        return {
            badgeText: "HOTFIX",
            badgeClass: "bg-amber-500/10 border border-amber-500/20 text-amber-400",
            iconBgClass: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z" />
                </svg>
            )
        };
    }

    // Icon 5: Coins / Reward Earnings
    if (msg.includes('point') || msg.includes('coin') || msg.includes('pts') || msg.includes('earn') || msg.includes('claim')) {
        return {
            badgeText: "REWARDS",
            badgeClass: "bg-yellow-500/10 border border-yellow-500/20 text-yellow-400",
            iconBgClass: "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
            )
        };
    }

    // Icon 6: Content Upload / Episode Released
    if (msg.includes('upload') || msg.includes('episode') || msg.includes('added anime') || msg.includes('publish')) {
        return {
            badgeText: "NEW CONTENT",
            badgeClass: "bg-cyan-500/10 border border-cyan-500/20 text-cyan-400",
            iconBgClass: "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                </svg>
            )
        };
    }

    // Icon 7: Approved Submission
    if (msg.includes('approve') || msg.includes('approved') || msg.includes('successful')) {
        return {
            badgeText: "APPROVED",
            badgeClass: "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400",
            iconBgClass: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                </svg>
            )
        };
    }

    // Icon 8: Rejected Submission
    if (msg.includes('reject') || msg.includes('declined') || msg.includes('denied')) {
        return {
            badgeText: "DECLINED",
            badgeClass: "bg-rose-500/10 border border-rose-500/20 text-rose-400",
            iconBgClass: "bg-rose-500/10 text-rose-400 border border-rose-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
            )
        };
    }

    // Icon 9: Role Change / Creator promotion
    if (msg.includes('role') || msg.includes('admin') || msg.includes('creator') || msg.includes('promoted')) {
        return {
            badgeText: "RANK UPDATE",
            badgeClass: "bg-indigo-500/10 border border-indigo-500/20 text-indigo-400",
            iconBgClass: "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                </svg>
            )
        };
    }

    // Icon 10: Event / Gift / Contest
    if (msg.includes('contest') || msg.includes('giveaway') || msg.includes('gift') || msg.includes('prize') || msg.includes('event')) {
        return {
            badgeText: "EVENT & PRIZES",
            badgeClass: "bg-pink-500/10 border border-pink-500/20 text-pink-400",
            iconBgClass: "bg-pink-500/10 text-pink-400 border border-pink-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5a2 2 0 10-2 2h2zm0 0h4a2 2 0 012 2v11a2 2 0 01-2 2H2a2 2 0 01-2-2V9a2 2 0 012-2h4" />
                </svg>
            )
        };
    }

    // Icon 11: Security Alert / Password change
    if (msg.includes('security') || msg.includes('password') || msg.includes('login') || msg.includes('hacked')) {
        return {
            badgeText: "SECURITY ALERT",
            badgeClass: "bg-orange-500/10 border border-orange-500/20 text-orange-400",
            iconBgClass: "bg-orange-500/10 text-orange-400 border border-orange-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
            )
        };
    }

    // Icon 12: Warning / Banned / Strike
    if (msg.includes('warn') || msg.includes('strike') || msg.includes('banned') || msg.includes('violation')) {
        return {
            badgeText: "WARNING",
            badgeClass: "bg-red-500/10 border border-red-500/20 text-red-400",
            iconBgClass: "bg-red-500/10 text-red-400 border border-red-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
            )
        };
    }

    // Icon 13: Like / Engagement interaction
    if (msg.includes('liked') || msg.includes('heart') || msg.includes('love')) {
        return {
            badgeText: "ENGAGEMENT",
            badgeClass: "bg-rose-500/10 border border-rose-500/20 text-rose-400",
            iconBgClass: "bg-rose-500/10 text-rose-400 border border-rose-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
            )
        };
    }

    // Icon 14: Comment reply / Mention
    if (msg.includes('comment') || msg.includes('reply') || msg.includes('mentioned')) {
        return {
            badgeText: "DISCUSSION",
            badgeClass: "bg-purple-500/10 border border-purple-500/20 text-purple-400",
            iconBgClass: "bg-purple-500/10 text-purple-400 border border-purple-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
            )
        };
    }

    // Icon 15: Anime Recommendation
    if (type === 'recommendation' || type === 'anime_recommendation' || msg.includes('recommend') || msg.includes('suggest')) {
        return {
            badgeText: "RECOMMENDED",
            badgeClass: "bg-yellow-500/10 border border-yellow-500/20 text-yellow-400",
            iconBgClass: "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
            )
        };
    }

    // Default 16: Broadcast Announcement / Megaphone (Staff system broadcast)
    const isAnnouncement = title.includes("announcement") || type === 'announcement' || msg.includes("update");
    if (isAnnouncement) {
        return {
            badgeText: "ANNOUNCEMENT",
            badgeClass: "bg-purple-500/10 border border-purple-500/20 text-purple-400",
            iconBgClass: "bg-purple-500/10 text-purple-400 border border-purple-500/20",
            iconSvg: (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                </svg>
            )
        };
    }

    // Default 17: Standard System Broadcast (Bell icon)
    return {
        badgeText: "SYSTEM",
        badgeClass: "bg-white/5 border border-white/10 text-white/80",
        iconBgClass: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
        iconSvg: (
            <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
        )
    };
}

function NotificationRow({ n, onAccept, onReject, onRead, onDelete }) {
    const details = getNotificationDetails(n);

    const formattedTime = n.createdAt
        ? formatDistanceToNow(n.createdAt.toDate ? n.createdAt.toDate() : new Date(n.createdAt.seconds * 1000), { addSuffix: true })
        : 'Just now';

    return (
        <div 
            onClick={() => !n.read && onRead(n)}
            className={`group relative flex items-start gap-4 rounded-2xl p-4 transition border cursor-pointer ${
                !n.read 
                    ? 'bg-white/[0.03] hover:bg-white/[0.05] border-white/[0.08] hover:border-white/15' 
                    : 'bg-white/[0.01] hover:bg-white/[0.03] border-white/[0.03] hover:border-white/[0.08]'
            }`}
        >
            {/* UNREAD BLUE DOT + ICON CONTAINER */}
            <div className="flex items-center gap-2.5 shrink-0">
                <div className="w-1.5 h-1.5 shrink-0 flex items-center justify-center">
                    {!n.read && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                    )}
                </div>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${details.iconBgClass}`}>
                    {details.iconSvg}
                </div>
            </div>

            {/* MESSAGE DETAILS */}
            <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${details.badgeClass}`}>
                        {details.badgeText}
                    </span>
                    <span className="text-[10px] text-white/35 font-medium">
                        from {n.fromUsername || 'System'}
                    </span>
                </div>
                <p className="text-sm font-medium text-white leading-relaxed select-all">
                    {n.message}
                </p>

                {/* FRIEND REQUEST ACTIONS */}
                {n.type === 'friend_request' && !n.read && (
                    <div className="flex gap-2.5 mt-3.5 max-w-xs">
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                onAccept(n);
                            }}
                            className="flex-1 py-1.5 px-3 rounded-lg text-xs font-bold bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition cursor-pointer"
                        >
                            Accept
                        </button>
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                onReject(n);
                            }}
                            className="flex-1 py-1.5 px-3 rounded-lg text-xs font-bold bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20 transition cursor-pointer"
                        >
                            Decline
                        </button>
                    </div>
                )}
            </div>

            {/* DATE & DELETE */}
            <div className="flex flex-col items-end gap-3 shrink-0 self-stretch justify-between">
                <span className="text-[10px] text-white/30 font-medium tracking-tight whitespace-nowrap">
                    {formattedTime}
                </span>
                
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        onDelete(n);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1.5 bg-white/5 hover:bg-red-500/10 rounded-lg border border-white/5 hover:border-red-500/25 transition-all text-white/50 hover:text-red-400 cursor-pointer"
                    title="Delete Notification"
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7" />
                    </svg>
                </button>
            </div>
        </div>
    );
}

export default Notifications;
