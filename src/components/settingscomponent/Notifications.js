"use client"
import React, { useState, useEffect } from 'react';
import { Usernotifications } from '@/lib/AnilistUser';
import Image from 'next/image';
import { NotificationTime, formatTimeStamp } from '@/utils/TimeFunctions';
import Skeleton from "react-loading-skeleton";
import Link from "next/link";
// signIn from next-auth/react removed — use redirect to v5 sign-in URL instead
const signIn = (provider) => { window.location.href = `/api/auth/signin?callbackUrl=${encodeURIComponent(window.location.href)}`; };
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { useAuthModal } from '@/components/AuthModal';

function Notifications({ session }) {
    const [notifications, setNotifications] = useState([]);
    const [firebaseNotifications, setFirebaseNotifications] = useState([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [firebaseLoading, setFirebaseLoading] = useState(true);
    const [hasNextPage, sethasNextPage] = useState(false);
    const [activeTab, setActiveTab] = useState('firebase');
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const { user, userProfile } = useAuth();
    const { openAuthModal } = useAuthModal();

    useEffect(() => {
        const fetchFirebaseNotifications = async () => {
            if (!user) {
                setFirebaseLoading(false);
                return;
            }
            try {
                const data = await firestoreService.getNotifications(user.uid, 50);
                setFirebaseNotifications(data);
            } catch (error) {
                console.error("Error fetching Firebase notifications:", error);
            } finally {
                setFirebaseLoading(false);
            }
        };
        fetchFirebaseNotifications();
    }, [user]);

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            if (session?.user?.token) {
                const response = await Usernotifications(session.user.token, page);
                if (response?.pageInfo) {
                    sethasNextPage(response?.pageInfo?.hasNextPage)
                }
                if (response) {
                    const filteredNotifications = response?.notifications?.filter(item => Object.keys(item).length > 0);
                    setNotifications((prev) => [...prev, ...filteredNotifications]);
                }
            }
            setLoading(false);
        };
        if (activeTab === 'anilist') {
            fetchData();
        }
    }, [page, activeTab, session?.user?.token]);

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

    const handleMarkAsRead = async (notificationId) => {
        try {
            await firestoreService.markNotificationAsRead(user.uid, notificationId);
            await firestoreService.deleteNotification(user.uid, notificationId);
            setFirebaseNotifications(prev => prev.filter(n => n.id !== notificationId));
            toast.success("Notification marked as read");
        } catch (error) {
            console.error("Error marking as read:", error);
        }
    };

    const handleMarkAllAsRead = async () => {
        try {
            const unreadNotifications = firebaseNotifications.filter(n => !n.read);
            await Promise.all(
                unreadNotifications.map(n => firestoreService.markNotificationAsRead(user.uid, n.id))
            );
            await Promise.all(
                unreadNotifications.map(n => firestoreService.deleteNotification(user.uid, n.id))
            );
            setFirebaseNotifications(prev => prev.filter(n => n.read));
            toast.success("All notifications marked as read");
        } catch (error) {
            toast.error("Failed to mark all as read");
        }
    };

    const getNotificationIcon = (type) => {
        switch (type) {
            case 'friend_request':
                return (
                    <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
                        <svg className="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                        </svg>
                    </div>
                );
            case 'recommendation':
            case 'anime_recommendation':
            case 'video_recommendation':
                return (
                    <div className="w-8 h-8 rounded-full bg-yellow-500/20 flex items-center justify-center">
                        <svg className="w-4 h-4 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                        </svg>
                    </div>
                );
            case 'referral_joined':
                return (
                    <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center">
                        <svg className="w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                        </svg>
                    </div>
                );
            case 'broadcast':
                return (
                    <div className="w-8 h-8 rounded-full bg-sky-500/20 flex items-center justify-center">
                        <svg className="w-4 h-4 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h2l6-6v16l-6-6H3v-4z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8a4 4 0 010 8" />
                        </svg>
                    </div>
                );
            default:
                return (
                    <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center">
                        <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                        </svg>
                    </div>
                );
        }
    };

    const unreadCount = firebaseNotifications.filter(n => !n.read).length;

    if (!user && !session?.user) {
        return (
            <div className="flex justify-center items-center h-[70vh]">
                <div className="text-center flex flex-col justify-center items-center gap-4">
                    <div className="w-20 h-20 rounded-2xl bg-white/5 flex items-center justify-center mb-2">
                        <svg className="w-10 h-10 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                        </svg>
                    </div>
                    <p className="text-lg mb-2 text-gray-300">Please Login to view Notifications</p>
                    <div className="flex flex-col sm:flex-row gap-3">
                        <button 
                            className="font-semibold outline-none border border-purple-500/30 py-2.5 px-5 bg-purple-500/10 hover:bg-purple-500/20 rounded-xl flex items-center justify-center transition-all" 
                            onClick={() => openAuthModal()}
                        >
                            <svg className="w-5 h-5 mr-2 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                            Login with Aniflix
                        </button>
                        <button 
                            className="font-semibold outline-none border border-white/10 py-2.5 px-5 bg-[#212127] hover:bg-[#2a2a32] rounded-xl flex items-center justify-center transition-all" 
                            onClick={() => signIn('AniListProvider')}
                        >
                            <Image alt="anilist-icon" loading="lazy" width="20" height="20" src="/anilist.svg" className='mr-2' />
                            Login With Anilist
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className='min-h-[100vh]'>
            <div className='max-w-[95%] lg:max-w-[90%] xl:max-w-[80%] mx-auto mt-2 md:mt-4 min-h-[100vh] flex flex-col lg:flex-row justify-between lg:gap-16 gap-4'>
                <div className='lg:w-1/4 h-fit backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl px-4 py-6'>
                    <div className='w-full'>
                        <div className='flex flex-row items-center gap-4'>
                            <Image 
                                src={userProfile?.avatarURL || user?.photoURL || session?.user?.image?.large || '/default-avatar.svg'} 
                                alt="Profile" 
                                width={70} 
                                height={70} 
                                className='w-[70px] h-[70px] rounded-xl object-cover bg-white/5' 
                                unoptimized
                            />
                            <div>
                                <span className='text-xl text-white font-bold'>
                                    {userProfile?.username || user?.displayName || session?.user?.name || 'User'}
                                </span>
                                {user && (
                                    <p className='text-xs text-gray-400 mt-1'>Aniflix Account</p>
                                )}
                            </div>
                        </div>
                        
                        {session?.user?.createdAt && (
                            <p className='text-gray-400 mt-4 text-xs'>Anilist joined: {formatTimeStamp(session?.user?.createdAt)}</p>
                        )}

                        <div className='mt-6 space-y-2'>
                            <button 
                                onClick={() => setActiveTab('firebase')}
                                className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center justify-between ${
                                    activeTab === 'firebase' 
                                        ? 'bg-primary/20 border border-primary/30' 
                                        : 'bg-white/5 border border-white/5 hover:bg-white/10'
                                }`}
                            >
                                <span className='text-sm font-medium'>Aniflix Notifications</span>
                                {unreadCount > 0 && (
                                    <span className='bg-primary text-white text-[10px] font-bold px-2 py-0.5 rounded-full'>
                                        {unreadCount}
                                    </span>
                                )}
                            </button>
                            
                            {session?.user && (
                                <button 
                                    onClick={() => setActiveTab('anilist')}
                                    className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center gap-2 ${
                                        activeTab === 'anilist' 
                                            ? 'bg-blue-500/20 border border-blue-500/30' 
                                            : 'bg-white/5 border border-white/5 hover:bg-white/10'
                                    }`}
                                >
                                    <Image src="/anilist.svg" alt="Anilist" width={16} height={16} />
                                    <span className='text-sm font-medium'>Anilist Notifications</span>
                                </button>
                            )}
                        </div>

                        {session?.user?.list?.length > 0 && (
                            <div className='mt-6 pt-4 border-t border-white/10'>
                                <h2 className='text-sm font-medium text-gray-300 mb-2'>Custom Lists</h2>
                                <div className='space-y-1'>
                                    {session.user.list.map((item, index) => (
                                        <p key={index} className='text-gray-400 text-xs'>{index + 1}. {item}</p>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <div className='flex flex-col gap-3 flex-grow'>
                    {activeTab === 'firebase' ? (
                        <>
                            {user && unreadCount > 0 && (
                                <div className='flex justify-end mb-2'>
                                    <button 
                                        onClick={handleMarkAllAsRead}
                                        className='text-xs text-gray-400 hover:text-white px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 transition-all'
                                    >
                                        Mark all as read
                                    </button>
                                </div>
                            )}
                            
                            {firebaseLoading ? (
                                <div className='flex flex-col gap-3'>
                                    {[1, 2, 3].map((item) => (
                                        <Skeleton
                                            key={item}
                                            className="bg-[#18181b] flex w-full h-[80px] rounded-xl"
                                        />
                                    ))}
                                </div>
                            ) : !user ? (
                                <div className="flex justify-center items-center h-[30vh]">
                                    <div className="text-center">
                                        <p className="text-gray-400 mb-4">Login with Aniflix to see your notifications</p>
                                        <button 
                                            onClick={() => openAuthModal()}
                                            className="bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 px-6 py-2 rounded-xl transition-all"
                                        >
                                            Login
                                        </button>
                                    </div>
                                </div>
                            ) : firebaseNotifications.length > 0 ? (
                                firebaseNotifications.map((notification) => (
                                    <div 
                                        key={notification.id} 
                                        className={`group backdrop-blur-md border rounded-2xl p-4 transition-all ${
                                            !notification.read 
                                                ? 'bg-white/[0.08] border-white/20' 
                                                : 'bg-white/[0.03] border-white/5'
                                        }`}
                                    >
                                        <div className='flex items-start gap-4'>
                                            <div className='relative shrink-0'>
                                                <Image 
                                                    src={notification.fromAvatarURL || '/default-avatar.svg'} 
                                                    alt="Avatar" 
                                                    width={48} 
                                                    height={48} 
                                                    className='w-12 h-12 rounded-xl object-cover bg-white/5' 
                                                    unoptimized
                                                />
                                                <div className='absolute -bottom-1 -right-1'>
                                                    {getNotificationIcon(notification.type)}
                                                </div>
                                            </div>
                                            
                                            <div className='flex-1 min-w-0'>
                                                <p className='text-sm text-gray-200 leading-relaxed'>
                                                    {notification.message}
                                                </p>
                                                <div className='flex items-center gap-3 mt-2'>
                                                    <p className='text-xs text-gray-500'>
                                                        {notification.createdAt 
                                                            ? formatDistanceToNow(notification.createdAt.toDate(), { addSuffix: true }) 
                                                            : 'Just now'}
                                                    </p>
                                                    {!notification.read && (
                                                        <span className={`w-2 h-2 rounded-full ${
                                                            notification.type === 'friend_request' ? 'bg-green-500' :
                                                            notification.type === 'recommendation' || notification.type === 'anime_recommendation' ? 'bg-yellow-500' :
                                                            notification.type === 'broadcast' ? 'bg-sky-500' :
                                                            'bg-purple-500'
                                                        }`} />
                                                    )}
                                                </div>

                                                {notification.type === 'friend_request' && !notification.read && (
                                                    <div className='flex gap-3 mt-4'>
                                                        <button
                                                            onClick={() => handleAccept(notification)}
                                                            className='flex-1 bg-green-500/20 hover:bg-green-500/30 text-green-400 text-sm font-semibold py-2.5 rounded-xl transition-all border border-green-500/20'
                                                        >
                                                            Accept
                                                        </button>
                                                        <button
                                                            onClick={() => handleReject(notification)}
                                                            className='flex-1 bg-white/5 hover:bg-white/10 text-gray-300 text-sm font-semibold py-2.5 rounded-xl transition-all border border-white/10'
                                                        >
                                                            Decline
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            {!notification.read && notification.type !== 'friend_request' && (
                                                <button
                                                    onClick={() => handleMarkAsRead(notification.id)}
                                                    className='opacity-0 group-hover:opacity-100 transition-opacity shrink-0 p-2 hover:bg-white/10 rounded-lg'
                                                    title="Mark as read"
                                                >
                                                    <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="flex justify-center items-center h-[30vh]">
                                    <div className="text-center">
                                        <div className='w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-4'>
                                            <svg className="w-8 h-8 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                                            </svg>
                                        </div>
                                        <p className="text-gray-400 font-medium">No notifications yet</p>
                                        <p className="text-xs text-gray-600 mt-1">Friend requests and recommendations will appear here</p>
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <>
                            {notifications?.length > 0 ? (
                                notifications?.map((item, index) => (
                                    <div key={index} className='mb-2 flex flex-row w-full backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl items-center h-[80px] text-sm md:text-base !leading-none overflow-hidden'>
                                        <Image src={item?.media?.coverImage?.extraLarge} alt="Image" width={100} height={100} className='w-[60px] h-full object-cover' />
                                        <div className='mx-4'>
                                            {item?.context ? (
                                                <div className='mb-1'>
                                                    <Link href={`/anime/info/${item?.media?.id}`} className='font-semibold hover:text-purple-400 transition-colors'>{item?.media?.title?.[animetitle] || item?.media?.title?.romaji}</Link>
                                                    {` ${item?.context}`}
                                                </div>
                                            ) : (
                                                <div className='mb-1'>
                                                    {`${item?.contexts?.[0]} ${item?.episode} ${item?.contexts?.[1]} `}
                                                    <Link href={`/anime/info/${item?.media?.id}`} className='font-semibold hover:text-purple-400 transition-colors'>{item?.media?.title?.[animetitle] || item?.media?.title?.romaji}</Link>
                                                    {` ${item?.contexts?.[item?.contexts?.length - 1]}`}
                                                </div>
                                            )}
                                            <span className='text-gray-500 text-[10px]'>{NotificationTime(item?.createdAt)}</span>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                !loading && (
                                    <div className="flex justify-center items-center h-[30vh]">
                                        {!session?.user ? (
                                            <div className="text-center">
                                                <p className="text-gray-400 mb-4">Login with Anilist to see anime notifications</p>
                                                <button 
                                                    onClick={() => signIn('AniListProvider')}
                                                    className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-6 py-2 rounded-xl transition-all flex items-center gap-2 mx-auto"
                                                >
                                                    <Image src="/anilist.svg" alt="Anilist" width={16} height={16} />
                                                    Login with Anilist
                                                </button>
                                            </div>
                                        ) : (
                                            <p className="text-gray-400 font-medium">No Anilist notifications</p>
                                        )}
                                    </div>
                                )
                            )}
                            {loading && (
                                <div className='flex flex-col gap-3'>
                                    {[1, 2, 3].map((item) => (
                                        <Skeleton
                                            key={item}
                                            className="bg-[#18181b] flex w-full h-[80px] rounded-xl"
                                        />
                                    ))}
                                </div>
                            )}
                            {!loading && notifications?.length > 0 && hasNextPage && (
                                <button 
                                    onClick={() => { setPage(prev => prev + 1) }} 
                                    className='bg-white/5 hover:bg-white/10 border border-white/10 p-3 rounded-xl transition-all text-sm'
                                >
                                    Load More
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export default Notifications;
