"use client"
import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion'
import { useTitle } from '@/lib/store';
import { useStore } from 'zustand';
import Image from 'next/image';
import { 
  Send, 
  ExternalLink, 
  Play, 
  Tv, 
  Image as ImageIcon, 
  BookOpen 
} from 'lucide-react';

function Footer() {
    const pathname = usePathname();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const year = new Date().getFullYear();
    const month = new Date().getMonth();

    const handleToggle = () => {
        if (animetitle === 'english') {
            useTitle.setState({ animetitle: 'romaji' })
        } else {
            useTitle.setState({ animetitle: 'english' })
        }
    };

    function getSeason(month) {
        if (month === 12 || month === 1 || month === 2) {
            return 'WINTER';
        } else if (month === 3 || month === 4 || month === 5) {
            return 'SPRING';
        } else if (month === 6 || month === 7 || month === 8) {
            return 'SUMMER';
        } else {
            return 'FALL';
        }
    }

    const format = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];

    function nextSeason(currentSeason) {
        const currentSeasonIndex = format.indexOf(currentSeason);
        const nextSeasonIndex = (currentSeasonIndex + 1) % format.length;
        return format[nextSeasonIndex];
    }

    const socialLinks = [
        {
            name: 'Instagram',
            url: 'https://www.instagram.com/aniflix.in_/',
            icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>,
            color: '#E1306C'
        },
        {
            name: 'Telegram',
            url: 'https://t.me/Arise_Officials',
            icon: <Send size={18} />,
            color: '#229ED9'
        },
        {
            name: 'Discord',
            url: 'https://discord.gg/5FmDUSMw67',
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037 19.736 19.736 0 0 0-4.885 1.515.069.069 0 0 0-.032.027C.533 9.048-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z" />
                </svg>
            ),
            color: '#5865F2'
        }
    ];

    const featuredApps = [
        { name: 'Aniflix', url: 'https://aniflix.in', icon: <Play size={14} />, color: '#e63946' },
        { name: 'Anistream', url: 'https://ani-stream.aniflix.in', icon: <Tv size={14} />, color: '#4cc9f0' },
        { name: 'Anipic', url: 'https://anipic.aniflix.in', icon: <ImageIcon size={14} />, color: '#7209b7' },
        { name: 'Anireads', url: 'https://anireads.aniflix.uno', icon: <BookOpen size={14} />, color: '#ef4444' }
    ];

    if (pathname?.startsWith('/ai')) {
        return null;
    }

    return (
        <footer className="relative mt-20 border-t border-white/5 bg-[#0a0a0c] overflow-hidden">
            {/* Futurisic Gradient Accent */}
            <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-primary/50 to-transparent opacity-50 shadow-[0_0_15px_rgba(var(--primary-rgb),0.5)]"></div>
            
            <div className="mx-auto w-full lg:max-w-[90%] px-6 py-12 lg:py-20 relative">
                {/* Background decorative elements */}
                <div className="absolute top-0 right-0 w-[300px] h-[300px] bg-primary/5 rounded-full blur-[120px] -mr-32 -mt-32 pointer-events-none"></div>
                <div className="absolute bottom-0 left-0 w-[200px] h-[200px] bg-primary/5 rounded-full blur-[100px] -ml-20 -mb-20 pointer-events-none"></div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-12 lg:gap-8">
                    {/* Brand Section */}
                    <div className="col-span-1 lg:col-span-1 flex flex-col gap-6">
                        <Link className="flex items-center w-fit group" href="/">
                            <Image
                                src="/aniflix-logo.svg"
                                alt="ANIFLIX"
                                width={120}
                                height={34}
                                className="transition-transform duration-300 group-hover:scale-105"
                                style={{ width: '120px', height: 'auto' }}
                                priority
                            />
                        </Link>
                        <p className="text-[0.8rem] font-light leading-relaxed text-white/50 max-w-xs">
                            Experience anime like never before. High quality, zero ads, and a community that loves the art just as much as you do.
                        </p>
                        <div className="flex items-center gap-3">
                            {socialLinks.map((social) => (
                                <Link 
                                    key={social.name}
                                    href={social.url} 
                                    target="_blank" 
                                    className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/[0.03] border border-white/5 text-white/40 hover:text-white transition-all duration-300 hover:border-primary/30 hover:bg-primary/10 hover:-translate-y-1"
                                    title={social.name}
                                >
                                    {social.icon}
                                </Link>
                            ))}
                        </div>
                    </div>

                    {/* Discovery */}
                    <div className="flex flex-col gap-6">
                        <h3 className="text-white font-space-grotesk font-semibold text-[0.9rem] uppercase tracking-widest text-primary/80">Discovery</h3>
                        <ul className="flex flex-col gap-3 text-[0.8rem] font-light text-white/40">
                            <li><Link href={`/anime/catalog?season=${getSeason(month + 1)}&year=2024`} className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">This Season</Link></li>
                            <li><Link href={`/anime/catalog?season=${nextSeason(getSeason(month + 1))}&year=2024`} className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">Upcoming Season</Link></li>
                            <li><Link href="/anime/catalog?format=MOVIE" className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">Anime Movies</Link></li>
                            <li><Link href="/anime/catalog?format=TV" className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">TV Series</Link></li>
                        </ul>
                    </div>

                    {/* Support */}
                    <div className="flex flex-col gap-6">
                        <h3 className="text-white font-space-grotesk font-semibold text-[0.9rem] uppercase tracking-widest text-primary/80">Support</h3>
                        <ul className="flex flex-col gap-3 text-[0.8rem] font-light text-white/40">
                            <li><Link href="/dmca" className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">DMCA Policy</Link></li>
                            <li><Link href="https://ko-fi.com/luckyhv" target='_blank' className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">Donate & Support</Link></li>
                            <li><Link href="/contact" className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">Contact Us</Link></li>
                            <li><Link href="/terms" className="hover:text-primary transition-colors hover:translate-x-1 inline-block duration-300">Terms of Service</Link></li>
                        </ul>
                    </div>

                    {/* Featured Apps Section (New) */}
                    <div className="flex flex-col gap-6">
                        <h3 className="text-white font-space-grotesk font-semibold text-[0.9rem] uppercase tracking-widest text-primary/80">Our Ecosystem</h3>
                        <div className="grid grid-cols-1 gap-2.5">
                            {featuredApps.map((app) => (
                                <Link 
                                    key={app.name}
                                    href={app.url} 
                                    target="_blank"
                                    className="group flex items-center gap-3 p-2 rounded-xl bg-white/[0.02] border border-white/5 hover:border-primary/20 hover:bg-primary/5 transition-all duration-300"
                                >
                                    <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-white/[0.05] text-white/50 group-hover:text-primary group-hover:bg-primary/10 transition-colors" style={{ color: app.color }}>
                                        {app.icon}
                                    </div>
                                    <span className="text-[0.75rem] font-medium text-white/40 group-hover:text-white transition-colors">{app.name}</span>
                                    <ExternalLink size={10} className="ml-auto opacity-0 group-hover:opacity-40 transition-opacity" />
                                </Link>
                            ))}
                        </div>
                    </div>

                    {/* Preference Section */}
                    <div className="flex flex-col gap-6">
                        <h3 className="text-white font-space-grotesk font-semibold text-[0.9rem] uppercase tracking-widest text-primary/80">Settings</h3>
                        <div className="flex flex-col gap-4">
                            <p className="text-[0.75rem] font-light text-white/30">Display language preference</p>
                            <div className="flex items-center">
                                <label className="relative cursor-pointer group select-none">
                                    {animetitle && (
                                        <input
                                            type="checkbox"
                                            className="sr-only"
                                            checked={animetitle === 'english'}
                                            onChange={handleToggle}
                                        />
                                    )}
                                        <div className="w-[100px] h-10 bg-white/5 rounded-full border border-white/10 flex items-center relative p-1 overflow-hidden transition-all hover:border-white/20 hover:bg-white/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] backdrop-blur-xl">
                                          {/* Fluid Animated Slider Background */}
                                          <motion.div 
                                              layout
                                              layoutId="language-toggle"
                                              initial={false}
                                              animate={{ 
                                                  x: animetitle === 'english' ? 48 : 0,
                                                  scaleX: [1, 1.2, 1],
                                              }}
                                              transition={{ 
                                                  type: "spring", 
                                                  stiffness: 800, 
                                                  damping: 40,
                                                  mass: 0.4,
                                                  scaleX: { duration: 0.15 }
                                              }}
                                              className={`absolute left-1 w-11 h-8 rounded-full shadow-[0_8px_32px_0_rgba(0,0,0,0.37)] z-0 transition-all duration-200 border border-white/30 backdrop-blur-2xl ${animetitle === 'english' ? 'bg-primary/20' : 'bg-white/10'}`}
                                          >
                                              <div className="absolute inset-0 bg-gradient-to-tr from-white/30 to-transparent rounded-full opacity-60" />
                                          </motion.div>
                                          
                                          {/* Labels */}
                                          <div className="flex w-full relative z-10 items-center h-full px-1">
                                              <div className={`w-11 h-full flex items-center justify-center text-[10px] font-black tracking-widest transition-all duration-200 ${animetitle !== 'english' ? 'text-white scale-110' : 'text-white/20'}`}>
                                                  JP
                                              </div>
                                              <div className="flex-1" />
                                              <div className={`w-11 h-full flex items-center justify-center text-[10px] font-black tracking-widest transition-all duration-200 ${animetitle === 'english' ? 'text-white scale-110' : 'text-white/20'}`}>
                                                  EN
                                              </div>
                                          </div>
                                      </div>
                                </label>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bottom Bar */}
                <div className="mt-16 pt-8 border-t border-white/5 flex flex-col md:flex-row items-center justify-between gap-8">
                    <div className="text-[0.75rem] font-light text-white/30 tracking-tight">
                        © {year} <span className="text-primary font-bold font-space-grotesk">ANIFLIX</span>. All rights reserved. 
                        <span className="mx-3 text-white/10">|</span> 
                        Crafted by <Link href="https://www.instagram.com/aniflix.in_" target="_blank" className="text-white/40 hover:text-white transition-colors">Ankit</Link>
                    </div>
                    <div className="flex items-center gap-4">
                        <p className="text-[0.65rem] text-white/20 italic text-center md:text-right max-w-sm leading-relaxed">
                            Aniflix is a non-profit project. We do not host any files on our servers. All content is sourced from independent third-party providers.
                        </p>
                    </div>
                </div>
            </div>
        </footer>
    )
}

export default Footer;

