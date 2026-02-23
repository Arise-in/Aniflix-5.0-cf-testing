"use client"
import React, { useState, useRef, useEffect } from 'react'
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CatalogIcon, LoginIcon, SettingsIcon, LogoutIcon, ProfileIcon, HomeIcon, TrendingIcon, MovieIcon, ScheduleIcon, HeartIcon } from '@/lib/SvgIcons';
import { useAuth } from '@/components/providers/AuthContext';
import { useSearchbar, useAccentColor } from '@/lib/store';

function FloatingButton() {
    const { user, signOut } = useAuth();
    const pathname = usePathname();
    const accentColor = useAccentColor((state) => state.accentColor);
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        const handler = (e) => {
            if (ref.current && !ref.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const handleSignOut = async () => {
        setOpen(false);
        await signOut();
    };

    const handleSearch = () => {
        setOpen(false);
        useSearchbar.setState({ Isopen: true });
    };

    const handleScroll = (id) => {
        setOpen(false);
        if (pathname === '/') {
            if (id === 'top') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            const element = document.getElementById(id);
            if (element) element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    const iconCls = "w-5 h-5 text-default-500 pointer-events-none flex-shrink-0";

    const items = [
        { key: 'search', icon: <CatalogIcon className={iconCls} />, label: 'Search', action: handleSearch },
        {
            key: 'home', icon: <HomeIcon className={iconCls} />, label: 'Home',
            href: pathname === '/' ? null : '/',
            action: pathname === '/' ? () => handleScroll('top') : null,
        },
        ...(!user ? [{ key: 'catalog', icon: <CatalogIcon className={iconCls} />, label: 'Catalog', href: '/anime/catalog' }] : []),
        {
            key: 'trending', icon: <TrendingIcon className={iconCls} />, label: 'Trending',
            href: pathname === '/' ? null : '/anime/catalog?sortby=TRENDING_DESC',
            action: pathname === '/' ? () => handleScroll('trending') : null,
        },
        {
            key: 'popular', icon: <HeartIcon className={iconCls} />, label: 'Popular',
            href: pathname === '/' ? null : '/anime/popular',
            action: pathname === '/' ? () => handleScroll('popular') : null,
        },
        {
            key: 'movies', icon: <MovieIcon className={iconCls} />, label: 'Movies',
            href: pathname === '/' ? null : '/anime/catalog?format=MOVIE',
            action: pathname === '/' ? () => handleScroll('movies') : null,
        },
        {
            key: 'schedule', icon: <ScheduleIcon className={iconCls} />, label: 'Schedule',
            href: pathname === '/' ? null : '/#schedule',
            action: pathname === '/' ? () => handleScroll('schedule') : null,
        },
        ...(user ? [{ key: 'profile', icon: <ProfileIcon className={iconCls} />, label: 'My Profile', href: '/profile' }] : []),
        { key: 'settings', icon: <SettingsIcon className={iconCls} />, label: 'Settings', href: '/settings' },
        user
            ? { key: 'logout', icon: <LogoutIcon className={iconCls} />, label: 'Log Out', action: handleSignOut, danger: true }
            : { key: 'login', icon: <LoginIcon className={iconCls} />, label: 'Sign In', href: '/auth/login', danger: true },
    ];

    return (
        <div ref={ref} className="md:hidden">
            {/* Trigger */}
            <button
                onClick={() => setOpen(o => !o)}
                className="fixed bottom-5 left-4 w-[45px] h-[45px] text-white rounded-full flex items-center justify-center shadow-2xl transition-colors duration-500 z-50"
                style={{ backgroundColor: accentColor }}
                aria-label="Open menu"
            >
                <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" strokeWidth="1.5" stroke="#ffffff" fill="none" strokeLinecap="round" strokeLinejoin="round">
                    <path stroke="none" d="M0 0h24v24H0z" fill="none" />
                    <path d="M4 4h6v6h-6z" />
                    <path d="M14 4h6v6h-6z" />
                    <path d="M4 14h6v6h-6z" />
                    <path d="M17 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
                </svg>
            </button>

            {/* Backdrop */}
            {open && (
                <div
                    className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
                    onClick={() => setOpen(false)}
                />
            )}

            {/* Menu */}
            {open && (
                <div className="fixed bottom-[62px] left-4 z-50 min-w-[180px] rounded-2xl border border-white/10 bg-black/90 backdrop-blur-xl shadow-2xl py-1.5 overflow-hidden">
                    {items.map(item => {
                        const content = (
                            <div className="flex items-center gap-3">
                                {item.icon}
                                <span className={`text-[13px] font-medium ${item.danger ? 'text-red-400' : 'text-white/80'}`}>{item.label}</span>
                            </div>
                        );

                        if (item.action && !item.href) {
                            return (
                                <button
                                    key={item.key}
                                    onClick={item.action}
                                    className="w-full flex items-center px-4 py-2.5 hover:bg-white/8 transition-colors text-left"
                                >
                                    {content}
                                </button>
                            );
                        }

                        return (
                            <Link
                                key={item.key}
                                href={item.href || '#'}
                                onClick={() => setOpen(false)}
                                className="flex items-center px-4 py-2.5 hover:bg-white/8 transition-colors"
                            >
                                {content}
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default FloatingButton
