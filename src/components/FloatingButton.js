"use client"
import React, { useState, useRef } from 'react'
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { CatalogIcon, ProfileIcon, HomeIcon, TrendingIcon, MovieIcon, ScheduleIcon, HeartIcon, SettingsIcon, LoginIcon, LogoutIcon, SenseIcon } from '@/lib/SvgIcons';
import { genreOptions } from '@/components/catalogcomponent/options';
import { LayoutGrid, Send, HelpCircle } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthContext';
import { useAccentColor, useHomeLayoutEditor } from '@/lib/store'
import { toast } from 'sonner';

function FloatingButton() {
    const { user, userProfile, loading } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const accentColor = useAccentColor((state) => state.accentColor);
    const openHomeLayout = useHomeLayoutEditor((state) => state.open);
    const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const quickMenuToastRef = useRef(null);

    React.useEffect(() => {
        const handler = (e) => {
            e.preventDefault();
            setDeferredPrompt(e);
        };
        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    React.useEffect(() => {
        if (typeof router.prefetch !== 'function') return;

        const routes = ['/', '/anime/catalog', '/settings', '/ai'];

        if (!loading) {
            if (user) {
                const profileId = userProfile?.username || user?.uid;
                if (profileId) routes.push(`/profile/${profileId}`);
            } else {
                routes.push('/auth/login');
            }
        }

        routes.forEach((route) => {
            void router.prefetch(route);
        });
    }, [router, user, userProfile, loading]);

    React.useEffect(() => {
        if (!pathname?.startsWith('/ai')) return;
        toast.dismiss('quick-menu');
        quickMenuToastRef.current = null;
        setIsQuickMenuOpen(false);
    }, [pathname]);

    const scrollToSection = (id) => {
        if (pathname !== '/') return false;
        if (id === 'top') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return true;
        }
        const element = document.getElementById(id);
        if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (id === 'schedule' || id === 'comments') {
                window.location.hash = `#${id}`;
            }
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

    const goAi = () => {
        router.push('/ai');
    };

    const launchHomeLayout = () => {
        toast.dismiss('quick-menu');
        quickMenuToastRef.current = null;
        setIsQuickMenuOpen(false);
        openHomeLayout('floating-menu');
        if (pathname !== '/') {
            router.push('/');
        }
    };

    const goMyList = () => {
        if (loading) return;
        if (user) {
            const profileId = userProfile?.username || user.uid;
            router.push(`/profile/${profileId}?tab=watching`);
            // Add slight delay to allow page render before scrolling to tabs
            setTimeout(() => {
                const tabList = document.querySelector('.flex.gap-1.mb-4.border-b');
                if (tabList) tabList.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 500);
            return;
        }
        router.push('/auth/login');
    };

    const goYou = () => {
        if (loading) return;
        if (user) {
            const profileId = userProfile?.username || user.uid;
            router.push(`/profile/${profileId}`);
            return;
        }
        router.push('/auth/login');
    };

    const goGenre = (genre) => {
        router.push(`/anime/catalog?genre=${encodeURIComponent(genre)}&sortby=POPULARITY_DESC`);
        toast.dismiss('quick-menu');
    };

    const floatingFeatures = [
        { key: 'search', icon: <CatalogIcon className="w-5 h-5" />, label: 'Search', action: () => { router.push('/anime/catalog'); toast.dismiss('quick-menu'); } },
        { key: 'home', icon: <HomeIcon className="w-5 h-5" />, label: 'Home', action: () => { goHome(); toast.dismiss('quick-menu'); } },
        ...(pathname === '/' ? [{ key: 'home-layout', icon: <LayoutGrid className="w-5 h-5" />, label: 'Home Layout', action: launchHomeLayout }] : []),
        { key: 'trending', icon: <TrendingIcon className="w-5 h-5" />, label: 'Trending', action: () => { router.push('/anime/catalog?sortby=TRENDING_DESC'); toast.dismiss('quick-menu'); } },
        { key: 'popular', icon: <HeartIcon className="w-5 h-5" />, label: 'Popular', action: () => { router.push('/anime/catalog?sortby=POPULARITY_DESC'); toast.dismiss('quick-menu'); } },
        { key: 'movies', icon: <MovieIcon className="w-5 h-5" />, label: 'Movies', action: () => { router.push('/anime/catalog?format=MOVIE'); toast.dismiss('quick-menu'); } },
        { key: 'schedule', icon: <ScheduleIcon className="w-5 h-5" />, label: 'Schedule', action: () => { goSchedule(); toast.dismiss('quick-menu'); } },
        { key: 'sense', icon: <SenseIcon className="w-5 h-5" />, label: 'Sense AI', action: () => { goAi(); toast.dismiss('quick-menu'); } },
        { key: 'telegram', icon: <Send className="w-4 h-4 pointer-events-none" />, label: 'Telegram', action: () => { window.open('https://t.me/aniflix_official', '_blank'); toast.dismiss('quick-menu'); } },
        { key: 'help', icon: <HelpCircle className="w-5 h-5 pointer-events-none" />, label: 'Feedback', action: () => { router.push('/contact'); toast.dismiss('quick-menu'); } },
        { key: 'settings', icon: <SettingsIcon className="w-5 h-5" />, label: 'Settings', action: () => { router.push('/settings'); toast.dismiss('quick-menu'); } },
    ];

    if (deferredPrompt) {
        floatingFeatures.push({
            key: 'download',
            icon: (
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
            ),
            label: 'Get App',
            action: async () => {
                toast.dismiss('quick-menu');
                deferredPrompt.prompt();
                const { outcome } = await deferredPrompt.userChoice;
                if (outcome === 'accepted') setDeferredPrompt(null);
            }
        });
    }

    if (user) {
        floatingFeatures.push(
            { key: 'profile', icon: <ProfileIcon className="w-5 h-5" />, label: 'My Profile', action: () => { goYou(); toast.dismiss('quick-menu'); } },
            { key: 'logout', icon: <LogoutIcon className="w-5 h-5" />, label: 'Log Out', action: () => { router.push('/settings'); toast.dismiss('quick-menu'); } }
        );
    } else {
        floatingFeatures.push({ key: 'login', icon: <LoginIcon className="w-5 h-5" />, label: 'Sign In', action: () => { router.push('/auth/login'); toast.dismiss('quick-menu'); } });
    }

    const toggleQuickMenu = () => {
        const toastOpen = Boolean(document.getElementById('quick-menu-toast-content')) || Boolean(quickMenuToastRef.current);
        if (isQuickMenuOpen || toastOpen) {
            toast.dismiss(quickMenuToastRef.current || 'quick-menu');
            quickMenuToastRef.current = null;
            setIsQuickMenuOpen(false);
            return;
        }

        setIsQuickMenuOpen(true);
        const toastId = toast.custom(
                () => (
                    <div id="quick-menu-toast-content" className="w-[min(94vw,620px)] rounded-2xl border border-white/10 bg-black/95 backdrop-blur-xl p-4 shadow-2xl">
                        <div className="flex justify-center pb-2">
                            <div className="h-1 w-10 rounded-full bg-white/20" />
                        </div>
                        <div className="max-h-[70vh] overflow-y-auto pr-1">
                            <p className="text-[17px] font-semibold text-white">Explore Aniflix</p>
                            <p className="text-[13px] text-white/65 mt-1 mb-4">Quick access to everything you need.</p>
                            <div className="mt-4 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                                {floatingFeatures.map((item) => (
                                    <button
                                        key={item.key}
                                        onClick={() => {
                                            toast.dismiss('quick-menu');
                                            setIsQuickMenuOpen(false);
                                            item.action();
                                        }}
                                        className="flex flex-col items-center justify-center gap-2 py-3 px-1 rounded-[14px] text-[12px] font-medium bg-white/5 hover:bg-white/10 active:bg-white/20 text-white/90 transition-colors backdrop-blur-md shadow-[0_8px_18px_rgba(0,0,0,0.25)]"
                                    >
                                        {item.icon}
                                        <span className="leading-tight pointer-events-none">{item.label}</span>
                                    </button>
                                ))}
                            </div>

                            <div className="mt-5">
                                <div className="flex items-center justify-between mb-2">
                                    <p className="text-[11px] uppercase tracking-[0.28em] text-white/40">Genres</p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            toast.dismiss('quick-menu');
                                            setIsQuickMenuOpen(false);
                                            router.push('/anime/catalog');
                                        }}
                                        className="text-[11px] font-semibold text-white/50 hover:text-white/80 transition-colors"
                                    >
                                        All genres
                                    </button>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                    {genreOptions.map((genre) => (
                                        <button
                                            key={genre.value}
                                            type="button"
                                            onClick={() => {
                                                setIsQuickMenuOpen(false);
                                                goGenre(genre.value);
                                            }}
                                            className="px-3 py-2 rounded-full text-[12px] font-semibold text-white/85 bg-white/5 hover:bg-white/12 transition-colors text-center backdrop-blur-md shadow-[0_6px_14px_rgba(0,0,0,0.22)]"
                                        >
                                            {genre.name}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                ),
                {
                    id: 'quick-menu',
                    duration: Infinity,
                    dismissible: true,
                    onDismiss: () => {
                        quickMenuToastRef.current = null;
                        setIsQuickMenuOpen(false);
                    },
                    onAutoClose: () => {
                        quickMenuToastRef.current = null;
                        setIsQuickMenuOpen(false);
                    }
                }
            );
        quickMenuToastRef.current = toastId || 'quick-menu';
    };

    if (pathname?.startsWith('/ai')) {
        return null;
    }

    return (
        <>
            <div className="md:hidden fixed bottom-1 left-1/2 -translate-x-1/2 z-50 w-[min(96vw,420px)] transition-all duration-300">
                <div className="grid grid-cols-6 h-[50px] rounded-2xl border border-white/10 bg-black/75 backdrop-blur-2xl shadow-2xl px-2">
                    <button
                        type="button"
                        onClick={goHome}
                        className="flex flex-col items-center justify-center text-white/85"
                    >
                        <HomeIcon className="w-[16px] h-[16px] pointer-events-none" />
                        <span className="text-[9px] mt-0.5 pointer-events-none">Home</span>
                    </button>

                    <button
                        type="button"
                        onClick={goSchedule}
                        className="flex flex-col items-center justify-center text-white/75"
                    >
                        <ScheduleIcon className="w-[16px] h-[16px] pointer-events-none" />
                        <span className="text-[9px] mt-0.5 pointer-events-none">Schedule</span>
                    </button>

                    <button
                        type="button"
                        onClick={goAi}
                        className="flex flex-col items-center justify-center text-white/80"
                    >
                        <SenseIcon className="w-[16px] h-[16px] pointer-events-none" />
                        <span className="text-[9px] mt-0.5 pointer-events-none">Sense AI</span>
                    </button>

                    <button
                        type="button"
                        onClick={toggleQuickMenu}
                        className="relative flex items-center justify-center"
                        aria-label="Toggle quick features"
                    >
                        <span
                            className="inline-flex items-center justify-center w-[38px] h-[38px] rounded-full shadow-xl border border-white/10 pointer-events-none"
                            style={{ backgroundColor: accentColor }}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.8" stroke="#ffffff" fill="none" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none">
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
                        <HeartIcon className="w-[16px] h-[16px] pointer-events-none" />
                        <span className="text-[9px] mt-0.5 pointer-events-none">My List</span>
                    </button>

                    <button
                        type="button"
                        onClick={goYou}
                        className="flex flex-col items-center justify-center text-white/85"
                    >
                        <div className="w-[23px] h-[23px] rounded-full overflow-hidden border border-white/20 bg-white/5 pointer-events-none">
                            <Image
                                src={userProfile?.avatarURL || user?.photoURL || "https://iili.io/fiPveqJ.md.jpg"}
                                alt="User"
                                width={23}
                                height={23}
                                className="w-full h-full object-cover pointer-events-none"
                                unoptimized
                            />
                        </div>
                        <span className="text-[9px] mt-0.5 pointer-events-none">Profile</span>
                    </button>
                </div>
                <div className="h-[1.5px] w-[50%] mx-auto mt-1 rounded-full bg-white/10 pointer-events-none" />
            </div>

        </>
    );
}

export default FloatingButton
