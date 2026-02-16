"use client"
import React from 'react'
import { Dropdown, DropdownTrigger, DropdownMenu, DropdownItem } from "@nextui-org/react";
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CatalogIcon, LoginIcon, SettingsIcon, LogoutIcon, ProfileIcon, HomeIcon, TrendingIcon, MovieIcon, ScheduleIcon, HeartIcon } from '@/lib/SvgIcons';
import { useAuth } from '@/components/providers/AuthContext';
import { useSearchbar, useAccentColor } from '@/lib/store';

function FloatingButton() {
    const { user, signOut } = useAuth();
    const pathname = usePathname();
    const accentColor = useAccentColor((state) => state.accentColor);
    const iconClasses = "w-5 h-5 text-xl text-default-500 pointer-events-none flex-shrink-0";

    const handleSignOut = async () => {
        await signOut();
    };

    const handleSearch = () => {
        useSearchbar.setState({ Isopen: true });
    };

    const handleScroll = (id) => {
        if (pathname === '/') {
            if (id === 'top') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return true;
            }
            const element = document.getElementById(id);
            if (element) {
                element.scrollIntoView({ behavior: 'smooth' });
                return true;
            }
        }
        return false;
    };

    return (
        <Dropdown backdrop="blur" placement="bottom-start" classNames={{
            base: "before:bg-default-200",
            content: "py-1 px-1 border border-default-200 bg-gradient-to-br from-white to-default-200 dark:from-default-50 dark:to-black",
        }}>
            <DropdownTrigger>
                <button 
                    className="fixed bottom-5 left-4 w-[45px] h-[45px] text-white rounded-full flex items-center justify-center box-border outline-none shadow-2xl md:hidden transition-colors duration-500"
                    style={{ backgroundColor: accentColor }}
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="icon icon-tabler icon-tabler-category" width="26" height="26" viewBox="0 0 24 24" strokeWidth="1.5" stroke="#ffffff" fill="none" strokeLinecap="round" strokeLinejoin="round">
                        <path stroke="none" d="M0 0h24v24H0z" fill="none" />
                        <path d="M4 4h6v6h-6z" />
                        <path d="M14 4h6v6h-6z" />
                        <path d="M4 14h6v6h-6z" />
                        <path d="M17 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
                    </svg>
                </button>
            </DropdownTrigger>
            <DropdownMenu variant="flat" aria-label="Profile Actions">
                <DropdownItem key="search" startContent={<CatalogIcon className={iconClasses} />} onClick={handleSearch}>
                    <span className='w-full h-full block '>Search</span>
                </DropdownItem>
                <DropdownItem key="home" startContent={<HomeIcon className={iconClasses} />} onClick={() => handleScroll('top')}>
                    {pathname === '/' ? (
                        <span className='w-full h-full block '>Home</span>
                    ) : (
                        <Link href={`/`} className='w-full h-full block '>Home</Link>
                    )}
                </DropdownItem>
                {!user && (
                    <DropdownItem key="catalog" startContent={<CatalogIcon className={iconClasses} />}>
                        <Link href={`/anime/catalog`} className='w-full h-full block '>Catalog</Link>
                    </DropdownItem>
                )}
                <DropdownItem key="trending" startContent={<TrendingIcon className={iconClasses} />} onClick={() => handleScroll('trending')}>
                    {pathname === '/' ? (
                        <span className='w-full h-full block '>Trending</span>
                    ) : (
                        <Link href={`/anime/catalog?sortby=TRENDING_DESC`} className='w-full h-full block '>Trending</Link>
                    )}
                </DropdownItem>
                <DropdownItem key="popular" startContent={<HeartIcon className={iconClasses} />} onClick={() => handleScroll('popular')}>
                    {pathname === '/' ? (
                        <span className='w-full h-full block '>Popular</span>
                    ) : (
                        <Link href={`/anime/popular`} className='w-full h-full block '>Popular</Link>
                    )}
                </DropdownItem>
                <DropdownItem key="movies" startContent={<MovieIcon className={iconClasses} />} onClick={() => handleScroll('movies')}>
                    {pathname === '/' ? (
                        <span className='w-full h-full block '>Movies</span>
                    ) : (
                        <Link href={`/anime/catalog?format=MOVIE`} className='w-full h-full block '>Movies</Link>
                    )}
                </DropdownItem>
                <DropdownItem key="schedule" startContent={<ScheduleIcon className={iconClasses} />} onClick={() => handleScroll('schedule')}>
                    {pathname === '/' ? (
                        <span className='w-full h-full block '>Schedule</span>
                    ) : (
                        <Link href={`/#schedule`} className='w-full h-full block '>Schedule</Link>
                    )}
                </DropdownItem>
                {user && (
                    <DropdownItem key="profile" startContent={<ProfileIcon className={iconClasses} />}>
                        <Link href={`/profile`} className='w-full h-full block '>My Profile</Link>
                    </DropdownItem>
                )}
                <DropdownItem key="settings" startContent={<SettingsIcon className={iconClasses} />}>
                    <Link href={`/settings`} className='w-full h-full block '>Settings</Link>
                </DropdownItem>
                {user ? (
                    <DropdownItem key="logout" color="danger" startContent={<LogoutIcon className={iconClasses} />}>
                        <button className="font-semibold outline-none border-none w-full h-full block text-left" onClick={handleSignOut}>Log Out</button>
                    </DropdownItem>
                ) : (
                    <DropdownItem key="login" color="danger" startContent={<LoginIcon className={iconClasses} />}>
                        <Link href="/auth/login" className="font-semibold w-full h-full block text-left">Sign In</Link>
                    </DropdownItem>
                )}
            </DropdownMenu>
        </Dropdown>
    )
}

export default FloatingButton
