"use client"
import React, { useMemo } from 'react'
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { CatalogIcon, ProfileIcon, HomeIcon, TrendingIcon, MovieIcon, ScheduleIcon, HeartIcon, SettingsIcon, LoginIcon, LogoutIcon } from '@/lib/SvgIcons';
import { useAuth } from '@/components/providers/AuthContext';
import { useAccentColor } from '@/lib/store'
import { toast } from 'sonner';

function FloatingButton() {
    const { user, userProfile } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const accentColor = useAccentColor((state) => state.accentColor);

    const floatingFeatures = useMemo(() => {
        const base = [
            { key: 'search', icon: <CatalogIcon className="w-4 h-4" />, label: 'Search' },
            { key: 'home', icon: <HomeIcon className="w-4 h-4" />, label: 'Home' },
            { key: 'trending', icon: <TrendingIcon className="w-4 h-4" />, label: 'Trending' },
            { key: 'popular', icon: <HeartIcon className="w-4 h-4" />, label: 'Popular' },
            { key: 'movies', icon: <MovieIcon className="w-4 h-4" />, label: 'Movies' },
            { key: 'schedule', icon: <ScheduleIcon className="w-4 h-4" />, label: 'Schedule' },
            { key: 'settings', icon: <SettingsIcon className="w-4 h-4" />, label: 'Settings' },
        ];
        if (user) {
            return [...base, { key: 'profile', icon: <ProfileIcon className="w-4 h-4" />, label: 'My Profile' }, { key: 'logout', icon: <LogoutIcon className="w-4 h-4" />, label: 'Log Out' }];
        }
        return [...base, { key: 'login', icon: <LoginIcon className="w-4 h-4" />, label: 'Sign In' }];
    }, [user]);

    const scrollToSection = (id) => {
        if (pathname !== '/') return false;
        if (id === 'top') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return true;
        }
        const element = document.getElementById(id);
        if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return true;
        }
        return false;
    };

    const goHome = () => {
        if (!scrollToSection('top')) router.push('/');
    };

    const goSchedule = () => {
        if (!scrollToSection('schedule')) router.push('/#schedule');
    };

    const openQuickMenuToast = () => {
        toast.custom(
            () => (
                <div className="w-[min(92vw,420px)] rounded-2xl border border-white/10 bg-black/95 backdrop-blur-xl p-4 shadow-2xl">
                    <p className="text-[15px] font-semibold text-white">Quick Menu Features</p>
                    <p className="text-[12px] text-white/65 mt-1">These are all actions from your old floating menu.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {floatingFeatures.map((item) => (
                            <span
                                key={item.key}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/8 text-white/88 border border-white/10"
                            >
                                {item.icon}
                                {item.label}
                            </span>
                        ))}
                    </div>
                </div>
            ),
            { duration: 5000 }
        );
    };

    const goMyList = () => {
        if (user) {
            router.push('/profile?tab=watchlist');
            return;
        }
        router.push('/auth/login');
    };

    const goYou = () => {
        if (user) {
            const profileId = userProfile?.username || user.uid;
            router.push(`/profile/${profileId}`);
            return;
        }
        router.push('/auth/login');
    };

    return (
        <div className="md:hidden fixed bottom-1 left-1/2 -translate-x-1/2 z-50 w-[min(96vw,370px)]">
            <div className="grid grid-cols-5 h-[50px] rounded-2xl border border-white/10 bg-black/90 backdrop-blur-xl shadow-2xl px-2">
                <button
                    type="button"
                    onClick={goHome}
                    className="flex flex-col items-center justify-center text-white/85"
                >
                    <HomeIcon className="w-[16px] h-[16px]" />
                    <span className="text-[9px] mt-0.5">Home</span>
                </button>

                <button
                    type="button"
                    onClick={goSchedule}
                    className="flex flex-col items-center justify-center text-white/75"
                >
                    <ScheduleIcon className="w-[16px] h-[16px]" />
                    <span className="text-[9px] mt-0.5">Schedule</span>
                </button>

                <button
                    type="button"
                    onClick={openQuickMenuToast}
                    className="relative flex items-center justify-center"
                    aria-label="Open quick features"
                >
                    <span
                        className="inline-flex items-center justify-center w-[38px] h-[38px] rounded-full shadow-xl border border-white/10"
                        style={{ backgroundColor: accentColor }}
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.8" stroke="#ffffff" fill="none" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 4h6v6h-6z" />
                            <path d="M14 4h6v6h-6z" />
                            <path d="M4 14h6v6h-6z" />
                            <path d="M14 14h6v6h-6z" />
                        </svg>
                    </span>
                </button>

                <button
                    type="button"
                    onClick={goMyList}
                    className="flex flex-col items-center justify-center text-white/75"
                >
                    <HeartIcon className="w-[16px] h-[16px]" />
                    <span className="text-[9px] mt-0.5">My List</span>
                </button>

                <button
                    type="button"
                    onClick={goYou}
                    className="flex flex-col items-center justify-center text-white/85"
                >
                    <div className="w-[18px] h-[18px] rounded-full overflow-hidden border border-white/20 bg-white/5">
                        <Image 
                            src={userProfile?.avatarURL || user?.photoURL || "https://iili.io/fiPveqJ.md.jpg"} 
                            alt="User" 
                            width={18} 
                            height={18} 
                            className="w-full h-full object-cover"
                            unoptimized
                        />
                    </div>
                    <span className="text-[9px] mt-0.5">You</span>
                </button>
            </div>
            <div className="h-[1.5px] w-[50%] mx-auto mt-1 rounded-full bg-white/10" />
        </div>
    );
}

export default FloatingButton
