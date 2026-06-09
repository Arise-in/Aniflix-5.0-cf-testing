"use client"
import React, { useState, useEffect, useRef } from 'react'
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { CatalogIcon, ProfileIcon, HomeIcon, TrendingIcon, MovieIcon, ScheduleIcon, HeartIcon, SettingsIcon, LoginIcon, LogoutIcon, SenseIcon } from '@/lib/SvgIcons';
import { genreOptions } from '@/components/catalogcomponent/options';
import { LayoutGrid, Send, HelpCircle } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthContext';
import { useAccentColor, useHomeLayoutEditor } from '@/lib/store'

function FloatingButton() {
    const { user, userProfile, loading } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const accentColor = useAccentColor((state) => state.accentColor);
    const openHomeLayout = useHomeLayoutEditor((state) => state.open);

    const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
    const [deferredPrompt, setDeferredPrompt] = useState(null);

    // ===== Bottom sheet physics =====
    const SHEET_HEIGHT = typeof window !== "undefined" ? window.innerHeight * 0.82 : 600;
    const DRAG_CLOSE_THRESHOLD = 120;

    const y = useMotionValue(SHEET_HEIGHT);
    const backdropOpacity = useTransform(y, [0, SHEET_HEIGHT], [0.5, 0]);
    const backdropBlurValue = useTransform(y, [0, SHEET_HEIGHT], [20, 0]);
    const backdropFilter = useTransform(backdropBlurValue, (v) => `blur(${v}px)`);

    useEffect(() => {
        if (isQuickMenuOpen) {
            animate(y, 0, { type: "spring", stiffness: 300, damping: 30 });
            document.body.style.overflow = "hidden";
        } else {
            animate(y, SHEET_HEIGHT, { duration: 0.25 });
            document.body.style.overflow = "";
        }
        return () => { document.body.style.overflow = ""; };
    }, [isQuickMenuOpen, y, SHEET_HEIGHT]);

    const handleDragEnd = (_, info) => {
        if (info.offset.y > DRAG_CLOSE_THRESHOLD || info.velocity.y > 800) {
            setIsQuickMenuOpen(false);
        } else {
            animate(y, 0, { type: "spring", stiffness: 300, damping: 30 });
        }
    };

    const closeMenu = () => setIsQuickMenuOpen(false);

    // ===== PWA prompt =====
    useEffect(() => {
        const handler = (e) => {
            e.preventDefault();
            setDeferredPrompt(e);
        };
        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    // ===== Close on /ai route =====
    useEffect(() => {
        if (pathname?.startsWith('/ai')) {
            setIsQuickMenuOpen(false);
        }
    }, [pathname]);

    // ===== Close on Escape =====
    useEffect(() => {
        if (!isQuickMenuOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape') setIsQuickMenuOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isQuickMenuOpen]);

    // ===== Prefetch routes =====
    useEffect(() => {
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
        routes.forEach((route) => void router.prefetch(route));
    }, [router, user, userProfile, loading]);

    // ===== Navigation helpers =====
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
        closeMenu();
    };

    const goSchedule = () => {
        if (!scrollToSection('schedule')) router.push('/#schedule');
        closeMenu();
    };

    const goAi = () => {
        router.push('/ai');
        closeMenu();
    };

    const launchHomeLayout = () => {
        closeMenu();
        openHomeLayout('floating-menu');
        if (pathname !== '/') router.push('/');
    };

    const goMyList = () => {
        if (loading) return;
        if (user) {
            const profileId = userProfile?.username || user.uid;
            router.push(`/profile/${profileId}?tab=watching`);
            setTimeout(() => {
                const tabList = document.querySelector('.flex.gap-1.mb-4.border-b');
                if (tabList) tabList.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 500);
        } else {
            router.push('/auth/login');
        }
        closeMenu();
    };

    const goYou = () => {
        if (loading) return;
        if (user) {
            const profileId = userProfile?.username || user.uid;
            router.push(`/profile/${profileId}`);
        } else {
            router.push('/auth/login');
        }
        closeMenu();
    };

    const goGenre = (genre) => {
        router.push(`/anime/catalog?genre=${encodeURIComponent(genre)}&sortby=POPULARITY_DESC`);
        closeMenu();
    };

    const floatingFeatures = [
        { key: 'search', icon: <CatalogIcon className="w-5 h-5" />, label: 'Search', action: () => { router.push('/anime/catalog'); closeMenu(); } },
        { key: 'home', icon: <HomeIcon className="w-5 h-5" />, label: 'Home', action: goHome },
        ...(pathname === '/' ? [{ key: 'home-layout', icon: <LayoutGrid className="w-5 h-5" />, label: 'Home Layout', action: launchHomeLayout }] : []),
        { key: 'trending', icon: <TrendingIcon className="w-5 h-5" />, label: 'Trending', action: () => { router.push('/anime/catalog?sortby=TRENDING_DESC'); closeMenu(); } },
        { key: 'popular', icon: <HeartIcon className="w-5 h-5" />, label: 'Popular', action: () => { router.push('/anime/catalog?sortby=POPULARITY_DESC'); closeMenu(); } },
        { key: 'movies', icon: <MovieIcon className="w-5 h-5" />, label: 'Movies', action: () => { router.push('/anime/catalog?format=MOVIE'); closeMenu(); } },
        { key: 'schedule', icon: <ScheduleIcon className="w-5 h-5" />, label: 'Schedule', action: goSchedule },
        { key: 'sense', icon: <SenseIcon className="w-5 h-5" />, label: 'Sense AI', action: goAi },
        { key: 'telegram', icon: <Send className="w-4 h-4" />, label: 'Telegram', action: () => { window.open('https://t.me/aniflix_official', '_blank'); closeMenu(); } },
        { key: 'help', icon: <HelpCircle className="w-5 h-5" />, label: 'Feedback', action: () => { router.push('/contact'); closeMenu(); } },
        { key: 'settings', icon: <SettingsIcon className="w-5 h-5" />, label: 'Settings', action: () => { router.push('/settings'); closeMenu(); } },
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
                closeMenu();
                deferredPrompt.prompt();
                const { outcome } = await deferredPrompt.userChoice;
                if (outcome === 'accepted') setDeferredPrompt(null);
            }
        });
    }

    if (user) {
        floatingFeatures.push(
            { key: 'profile', icon: <ProfileIcon className="w-5 h-5" />, label: 'My Profile', action: goYou },
            { key: 'logout', icon: <LogoutIcon className="w-5 h-5" />, label: 'Log Out', action: () => { router.push('/settings'); closeMenu(); } }
        );
    } else {
        floatingFeatures.push({ key: 'login', icon: <LoginIcon className="w-5 h-5" />, label: 'Sign In', action: () => { router.push('/auth/login'); closeMenu(); } });
    }

    if (pathname?.startsWith('/ai')) return null;

    return (
        <>
            {/* ===== ANIMATED BOTTOM SHEET ===== */}
            {isQuickMenuOpen && (
                <div className="md:hidden fixed inset-0 z-[60]">
                    {/* BACKDROP */}
                    <motion.div
                        className="absolute inset-0 bg-black"
                        style={{
                            opacity: backdropOpacity,
                            backdropFilter,
                            WebkitBackdropFilter: backdropFilter,
                        }}
                        onClick={closeMenu}
                    />

                    {/* SHEET CONTAINER */}
                    <motion.div
                        drag="y"
                        dragConstraints={{ top: 0 }}
                        dragElastic={0.2}
                        onDragEnd={handleDragEnd}
                        style={{ y }}
                        className="absolute bottom-0 left-0 right-0 mx-auto w-full max-w-[480px]
                                   rounded-t-3xl border border-white/10 
                                   bg-gradient-to-b from-[#0c0c0e]/55 to-[#0c0c0e]/30
                                   backdrop-blur-3xl shadow-2xl"
                    >
                        {/* DRAG HANDLE */}
                        <div className="flex justify-center py-3 cursor-grab active:cursor-grabbing select-none">
                            <motion.div 
                                className="h-1.5 w-12 rounded-full bg-white/30"
                                whileHover={{ backgroundColor: "rgba(255, 255, 255, 0.5)" }}
                                transition={{ duration: 0.2 }}
                            />
                        </div>

                        {/* SCROLLABLE CONTENT */}
                        <div 
                            className="overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
                            style={{ maxHeight: 'calc(82svh - 4rem)' }}
                        >
                            {/* HEADER */}
                            <motion.div 
                                className="pt-2 pb-4"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ delay: 0.1 }}
                            >
                                <p className="text-[17px] font-semibold text-white">Explore Aniflix</p>
                                <p className="text-[13px] text-white/60 mt-1">Quick access to everything you need.</p>
                            </motion.div>

                            {/* FEATURE GRID */}
                            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 mb-5">
                                {floatingFeatures.map((item, i) => (
                                    <motion.button
                                        key={item.key}
                                        onClick={item.action}
                                        className="group flex flex-col items-center justify-center gap-2.5 py-3 px-2 rounded-xl text-[12px] font-medium bg-white/[0.04] border border-white/5 hover:bg-white/[0.08] active:bg-white/[0.12] text-white/90 transition-all"
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.05 + i * 0.02, duration: 0.3 }}
                                        whileHover={{ scale: 1.05 }}
                                        whileTap={{ scale: 0.95 }}
                                    >
                                        <motion.div 
                                            className="transition-transform"
                                            whileHover={{ scale: 1.1 }}
                                        >
                                            {item.icon}
                                        </motion.div>
                                        <span className="leading-tight text-center pointer-events-none">{item.label}</span>
                                    </motion.button>
                                ))}
                            </div>

                            {/* GENRES SECTION */}
                            <motion.div 
                                className="mb-4"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ delay: 0.2 }}
                            >
                                <div className="flex items-center justify-between mb-3">
                                    <p className="text-[10px] uppercase tracking-[0.32em] text-white/40 font-semibold">Genres</p>
                                    <motion.button
                                        onClick={() => { router.push('/anime/catalog'); closeMenu(); }}
                                        className="text-[11px] font-semibold text-white/50 hover:text-white/80 transition-colors"
                                        whileHover={{ scale: 1.05 }}
                                    >
                                        All genres
                                    </motion.button>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                    {genreOptions.map((genre) => (
                                        <motion.button
                                            key={genre.value}
                                            onClick={() => goGenre(genre.value)}
                                            className="px-3 py-2.5 rounded-lg text-[12px] font-medium text-white/85 bg-white/5 hover:bg-white/12 active:bg-white/20 transition-all border border-white/5 hover:border-white/15"
                                            whileHover={{ scale: 1.05 }}
                                            whileTap={{ scale: 0.95 }}
                                        >
                                            {genre.name}
                                        </motion.button>
                                    ))}
                                </div>
                            </motion.div>
                        </div>

                        {/* SAFE AREA */}
                        <div style={{ height: 'env(safe-area-inset-bottom)' }} />
                    </motion.div>
                </div>
            )}

            {/* ===== BOTTOM NAV BAR ===== */}
            <div className="md:hidden fixed bottom-1 left-1/2 -translate-x-1/2 z-50 w-[min(96vw,420px)]">
                <div className="grid h-[50px] grid-cols-5 rounded-2xl border border-white/10 bg-black/40 px-2 backdrop-blur-xl shadow-xl">
                    <motion.button
                        onClick={goHome}
                        className="flex flex-col items-center justify-center text-white/85 hover:text-white transition-colors"
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.95 }}
                    >
                        <HomeIcon className="w-[16px] h-[16px]" />
                        <span className="text-[9px] mt-0.5">Home</span>
                    </motion.button>

                    {userProfile?.role === "creator" || userProfile?.role === "admin" || userProfile?.role === "super_admin" ? (
                        <motion.button
                            onClick={() => {
                                if (pathname === "/creator/dashboard") {
                                    window.dispatchEvent(new CustomEvent('open-creator-add-modal'));
                                } else {
                                    router.push("/creator/dashboard?add=true");
                                }
                            }}
                            className="flex flex-col items-center justify-center text-white/75 hover:text-white transition-colors"
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.95 }}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-[16px] h-[16px] text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                            </svg>
                            <span className="text-[9px] mt-0.5 text-red-400 font-medium">Add</span>
                        </motion.button>
                    ) : (
                        <motion.button
                            onClick={goSchedule}
                            className="flex flex-col items-center justify-center text-white/75 hover:text-white transition-colors"
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.95 }}
                        >
                            <ScheduleIcon className="w-[16px] h-[16px]" />
                            <span className="text-[9px] mt-0.5">Schedule</span>
                        </motion.button>
                    )}

                    <motion.button
                        onClick={() => setIsQuickMenuOpen(v => !v)}
                        className="relative flex items-center justify-center"
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.95 }}
                    >
                        <motion.span
                            className="inline-flex items-center justify-center w-[38px] h-[38px] rounded-full shadow-xl border border-white/15"
                            style={{
                                backgroundColor: accentColor,
                                boxShadow: `0 8px 24px ${accentColor}40`,
                            }}
                            animate={{ scale: isQuickMenuOpen ? 0.95 : 1 }}
                        >
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                strokeWidth="1.8"
                                stroke="#ffffff"
                                fill="none"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M4 4h6v6h-6z" />
                                <path d="M14 4h6v6h-6z" />
                                <path d="M4 14h6v6h-6z" />
                                <path d="M14 14h6v6h-6z" />
                            </svg>
                        </motion.span>
                    </motion.button>

                    <motion.button
                        onClick={goMyList}
                        className="flex flex-col items-center justify-center text-white/75 hover:text-white transition-colors"
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.95 }}
                    >
                        <HeartIcon className="w-[16px] h-[16px]" />
                        <span className="text-[9px] mt-0.5">My List</span>
                    </motion.button>

                    <motion.button
                        onClick={goYou}
                        className="flex flex-col items-center justify-center text-white/85 hover:text-white transition-colors"
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.95 }}
                    >
                        <div className="w-[23px] h-[23px] rounded-full overflow-hidden border border-white/20 bg-white/5">
                            <Image
                                src={userProfile?.avatarURL || user?.photoURL || "https://iili.io/fiPveqJ.md.jpg"}
                                alt="User"
                                width={23}
                                height={23}
                                className="w-full h-full object-cover"
                                unoptimized
                            />
                        </div>
                        <span className="text-[9px] mt-0.5">Profile</span>
                    </motion.button>
                </div>
                <div className="h-[1.5px] w-[50%] mx-auto mt-1 rounded-full bg-white/10" />
            </div>
        </>
    );
}

export default FloatingButton