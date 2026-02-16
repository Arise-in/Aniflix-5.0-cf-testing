"use client"
import React, { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { MotionDiv } from '@/utils/MotionDiv';
import { 
  Send, 
  Instagram, 
  Sparkles,
  ExternalLink, 
  X,
  ArrowRight,
  Play,
  Image,
  BookOpen,
  Tv
} from 'lucide-react';

const STORAGE_KEY = 'social_prompt_dismissed_at';
const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

const SocialPrompt = () => {
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        const dismissedAt = localStorage.getItem(STORAGE_KEY);
        const now = Date.now();

        if (!dismissedAt || now - parseInt(dismissedAt) >= TWENTY_FOUR_HOURS) {
            const timer = setTimeout(() => {
                setIsVisible(true);
            }, 3000);
            return () => clearTimeout(timer);
        }
    }, []);

    const handleClose = (e) => {
        e?.stopPropagation();
        localStorage.setItem(STORAGE_KEY, Date.now().toString());
        setIsVisible(false);
    };

    const socialLinks = [
        {
            name: 'Telegram',
            url: 'https://t.me/Arise_Officials',
            icon: <Send size={18} strokeWidth={2} />,
            gradient: 'linear-gradient(135deg, #229ED9 0%, #1a7fb0 100%)'
        },
        {
            name: 'Discord',
            url: 'https://discord.gg/5FmDUSMw67',
            icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037 19.736 19.736 0 0 0-4.885 1.515.069.069 0 0 0-.032.027C.533 9.048-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z" />
                </svg>
            ),
            gradient: 'linear-gradient(135deg, #5865F2 0%, #4752c4 100%)'
        },
        {
            name: 'Instagram',
            url: 'https://www.instagram.com/aniflix.in_/',
            icon: <Instagram size={18} strokeWidth={2} />,
            gradient: 'linear-gradient(135deg, #E1306C 0%, #F77737 50%, #FCAF45 100%)'
        }
    ];

    const featuredApps = [
        { 
            name: 'Aniflix', 
            url: 'https://aniflix.in', 
            logo: 'https://aniflix.in/favicon.ico',
            fallbackIcon: <Play size={14} />,
            color: '#e63946'
        },
        { 
            name: 'Anistream', 
            url: 'https://ani-stream.aniflix.in', 
            logo: 'https://ani-stream.aniflix.in/favicon.ico',
            fallbackIcon: <Tv size={14} />,
            color: '#4cc9f0'
        },
        { 
            name: 'Anipic', 
            url: 'https://anipic.aniflix.in', 
            logo: 'https://anipic.aniflix.in/favicon.ico',
            fallbackIcon: <Image size={14} />,
            color: '#7209b7'
        },
        { 
            name: 'Anireads', 
            url: 'https://anireads.aniflix.uno', 
            logo: 'https://anireads.aniflix.uno/favicon.ico',
            fallbackIcon: <BookOpen size={14} />,
            color: '#674795'
        }
    ];

    const AppIcon = ({ app }) => {
        const [imgError, setImgError] = useState(false);
        
        return (
            <div 
                className="flex items-center justify-center"
                style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '8px',
                    background: imgError ? `linear-gradient(135deg, ${app.color}40 0%, ${app.color}20 100%)` : 'rgba(255,255,255,0.08)',
                    color: app.color
                }}
            >
                {!imgError ? (
                    <img 
                        src={app.logo}
                        alt={app.name}
                        style={{
                            width: '20px',
                            height: '20px',
                            objectFit: 'contain',
                            borderRadius: '4px'
                        }}
                        onError={() => setImgError(true)}
                    />
                ) : (
                    app.fallbackIcon
                )}
            </div>
        );
    };

    return (
        <AnimatePresence>
            {isVisible && (
                <MotionDiv 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4"
                    onClick={handleClose}
                >
                    <div 
                        className="absolute inset-0"
                        style={{
                            background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.85) 100%)',
                            backdropFilter: 'blur(8px)',
                            WebkitBackdropFilter: 'blur(8px)'
                        }}
                    />
                    
                    <MotionDiv
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        transition={{ type: "spring", damping: 25, stiffness: 300, delay: 0.05 }}
                        onClick={(e) => e.stopPropagation()}
                        className="relative w-full max-w-[360px]"
                        style={{
                            background: 'linear-gradient(145deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 100%)',
                            backdropFilter: 'blur(40px) saturate(150%)',
                            WebkitBackdropFilter: 'blur(40px) saturate(150%)',
                            borderRadius: '20px',
                            border: '1px solid rgba(255,255,255,0.15)',
                            boxShadow: `
                                0 0 0 1px rgba(255,255,255,0.05) inset,
                                0 20px 40px -10px rgba(0,0,0,0.5),
                                0 0 80px -20px rgba(100,100,255,0.15)
                            `,
                            overflow: 'hidden'
                        }}
                    >
                        <div 
                            className="absolute inset-0 opacity-30 pointer-events-none"
                            style={{
                                background: 'radial-gradient(circle at 30% 20%, rgba(120,119,198,0.3) 0%, transparent 50%), radial-gradient(circle at 80% 80%, rgba(255,119,198,0.2) 0%, transparent 50%)',
                            }}
                        />

                        <button
                            onClick={handleClose}
                            className="absolute top-3 right-3 z-10 p-1.5 rounded-full transition-all duration-200 hover:bg-white/10"
                            style={{ color: 'rgba(255,255,255,0.4)' }}
                            onMouseEnter={(e) => e.currentTarget.style.color = 'rgba(255,255,255,0.8)'}
                            onMouseLeave={(e) => e.currentTarget.style.color = 'rgba(255,255,255,0.4)'}
                        >
                            <X size={16} />
                        </button>

                        <div className="relative" style={{ padding: '32px 28px 24px' }}>
                            <div className="flex items-center justify-center gap-2 mb-2">
                                <Sparkles size={16} style={{ color: '#674795' }} />
                                <span 
                                    className="text-[10px] font-semibold uppercase tracking-widest"
                                    style={{ color: '#674795' }}
                                >
                                    Community
                                </span>
                            </div>
                            
                            <h2 
                                className="text-center mb-2"
                                style={{
                                    fontSize: '22px',
                                    fontWeight: '700',
                                    color: '#f0eeef',
                                    letterSpacing: '-0.02em'
                                }}
                            >
                                Stay Connected
                            </h2>
                            <p 
                                className="text-center mb-6"
                                style={{
                                    fontSize: '13px',
                                    color: 'rgba(240,238,239,0.5)',
                                    lineHeight: '1.5'
                                }}
                            >
                                Join our community for updates and exclusive content
                            </p>

                            <div className="flex justify-center gap-3">
                                {socialLinks.map((social, index) => (
                                    <MotionDiv
                                        key={social.name}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.1 + index * 0.05 }}
                                    >
                                        <a
                                            href={social.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title={social.name}
                                            className="group relative flex items-center justify-center transition-all duration-300"
                                            style={{
                                                width: '52px',
                                                height: '52px',
                                                borderRadius: '14px',
                                                background: 'rgba(255,255,255,0.06)',
                                                border: '1px solid rgba(255,255,255,0.1)',
                                                color: '#f0eeef'
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.background = social.gradient;
                                                e.currentTarget.style.borderColor = 'transparent';
                                                e.currentTarget.style.transform = 'translateY(-4px) scale(1.05)';
                                                e.currentTarget.style.boxShadow = '0 12px 24px -6px rgba(0,0,0,0.4)';
                                                e.currentTarget.style.color = 'white';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                                                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                                                e.currentTarget.style.transform = 'translateY(0) scale(1)';
                                                e.currentTarget.style.boxShadow = 'none';
                                                e.currentTarget.style.color = '#f0eeef';
                                            }}
                                        >
                                            {social.icon}
                                        </a>
                                    </MotionDiv>
                                ))}
                            </div>
                        </div>

                        <div 
                            className="mx-6"
                            style={{
                                height: '1px',
                                background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent)'
                            }}
                        />

                        <div className="relative" style={{ padding: '20px 28px 24px' }}>
                            <p 
                                className="text-center mb-4"
                                style={{
                                    fontSize: '10px',
                                    color: 'rgba(240,238,239,0.35)',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.12em',
                                    fontWeight: '600'
                                }}
                            >
                                Explore Our Apps
                            </p>
                            
                            <div className="grid grid-cols-2 gap-2">
                                {featuredApps.map((app, index) => (
                                    <MotionDiv
                                        key={app.name}
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.2 + index * 0.03 }}
                                    >
                                        <a
                                            href={app.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="group flex items-center gap-2.5 transition-all duration-200"
                                            style={{
                                                padding: '10px 12px',
                                                borderRadius: '10px',
                                                background: 'rgba(255,255,255,0.03)',
                                                border: '1px solid rgba(255,255,255,0.06)',
                                                textDecoration: 'none'
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                                                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                                                e.currentTarget.style.transform = 'translateY(-1px)';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                                                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)';
                                                e.currentTarget.style.transform = 'translateY(0)';
                                            }}
                                        >
                                            <AppIcon app={app} />
                                            <span 
                                                style={{
                                                    fontSize: '12px',
                                                    color: 'rgba(240,238,239,0.75)',
                                                    fontWeight: '500'
                                                }}
                                            >
                                                {app.name}
                                            </span>
                                            <ExternalLink 
                                                size={10} 
                                                className="ml-auto opacity-0 group-hover:opacity-50 transition-opacity"
                                                style={{ color: 'rgba(240,238,239,0.5)' }}
                                            />
                                        </a>
                                    </MotionDiv>
                                ))}
                            </div>
                        </div>

                        <div 
                            className="flex"
                            style={{
                                background: 'rgba(43,43,45,0.5)',
                                borderTop: '1px solid rgba(255,255,255,0.06)'
                            }}
                        >
                            <button
                                onClick={handleClose}
                                className="flex-1 flex items-center justify-center gap-1.5 transition-all duration-200"
                                style={{
                                    padding: '14px',
                                    fontSize: '12px',
                                    fontWeight: '500',
                                    color: 'rgba(240,238,239,0.4)',
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.color = 'rgba(240,238,239,0.7)';
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.color = 'rgba(240,238,239,0.4)';
                                    e.currentTarget.style.background = 'transparent';
                                }}
                            >
                                Maybe Later
                            </button>
                            <div style={{ width: '1px', background: 'rgba(255,255,255,0.06)' }} />
                            <button
                                onClick={handleClose}
                                className="flex-1 flex items-center justify-center gap-1.5 transition-all duration-200"
                                style={{
                                    padding: '14px',
                                    fontSize: '12px',
                                    fontWeight: '600',
                                    color: '#f0eeef',
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer'
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.background = 'rgba(150,218,240,0.15)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.background = 'transparent';
                                }}
                            >
                                Got it
                                <ArrowRight size={14} />
                            </button>
                        </div>
                    </MotionDiv>
                </MotionDiv>
            )}
        </AnimatePresence>
    );
};

export default SocialPrompt;
