"use client"
import React, { useState, useEffect } from 'react'
import { Switch, cn } from "@nextui-org/react";
import { useSettings } from '../../lib/store';
import { useStore } from "zustand";
import { useThemeStore } from "@/utils/themeStore";
import { motion, AnimatePresence } from "framer-motion";
import { AmbientIcon } from "../AmbientIcon";
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/AuthContext';
import { clearCategoryCache } from '@/lib/cacheManager';
import { syncHideAdultContentCookie } from '@/lib/contentFilter';
import { firestoreService } from '@/lib/firestoreService';
import { getNotificationPermissionState, isSystemNotificationSupported, requestNotificationAccess } from '@/lib/browserNotifications';
import { resetAppClientState } from '@/lib/clientReset';
import LibraryImportPanel from './LibraryImportPanel';

const themes = [
    { id: 'default', name: 'Aniflix Red', color: '#ef4444', description: 'The default Aniflix experience' },
    { id: 'gojo', name: 'Gojo Blue', color: '#00bfff', description: 'Infinity and beyond' },
    { id: 'solo', name: 'Solo Leveling Blue', color: '#3b82f6', description: 'Aniflix... and Conquer' },
    { id: 'sukuna', name: 'Sukuna Crimson', color: '#ff0000', description: 'The King of Curses' },
    { id: 'zenitsu', name: 'Zenitsu Gold', color: '#ffd700', description: 'Thunder Breathing: First Form' },
    { id: 'rose', name: 'Rose Pink', color: '#f43f5e', description: 'Elegance in Every Frame' },
    { id: 'emerald', name: 'Emerald Green', color: '#10b981', description: 'Life and Rebirth' },
    { id: 'ichigo', name: 'Ichigo Orange', color: '#f97316', description: 'Protect everything' },
    { id: 'minimal', name: 'Minimalist White', color: '#ffffff', description: 'Pure and Simple' },
];

const playerUIs = [
    {
        value: 'jwplayer-s2',
        label: 'Default',
        description: 'Compact, minimal and efficient, designed for faster navigation and tighter controls.',
    },
    {
        value: 'jwplayer-s1',
        label: 'Simple',
        description: 'A refined layout focused on immersive visuals and a cinematic feel.',
    },
    {
        value: 'vidstack',
        label: 'Classic',
        description: 'Balanced, smooth, and optimized for the best overall viewing experience.',
    },
];

const SwitchSetting = ({ value, onValueChange, label, description }) => {
    return (
        <div className="flex items-center justify-between gap-6 py-2">
            <div className="flex-1 min-w-0">
                {label && <p className="text-base md:text-lg font-semibold text-white/90">{label}</p>}
                {description && <p className="text-xs md:text-sm text-white/50 leading-relaxed mt-1">{description}</p>}
            </div>
            <Switch
                isSelected={value}
                onValueChange={(newValue) => onValueChange(newValue)}
                classNames={{
                    base: cn(
                        "inline-flex flex-row-reverse items-center",
                        "justify-between cursor-pointer rounded-lg gap-2 border-none",
                    ),
                    wrapper: "p-0 h-5 w-10 overflow-visible bg-white/10 group-data-[selected=true]:bg-primary/40",
                    thumb: cn("w-6 h-6 border-none shadow-2xl bg-white",
                        "group-data-[selected=true]:ml-5 group-data-[selected=true]:bg-primary",
                        "transition-all duration-300",
                    ),
                }}
            />
        </div>
    );
};

const SECTIONS = [
    { 
        id: 'general', 
        label: 'General', 
        icon: (props) => (
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" {...props}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
        ) 
    },
    { 
        id: 'player', 
        label: 'Player', 
        icon: (props) => (
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" {...props}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
        ) 
    },
    { 
        id: 'appearance', 
        label: 'Theme', 
        icon: (props) => (
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" {...props}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.172-1.172a4 4 0 115.656 5.656L15 13" />
            </svg>
        ) 
    },
    { 
        id: 'content', 
        label: 'Content', 
        icon: (props) => (
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" {...props}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
        ) 
    },
    { 
        id: 'notifications', 
        label: 'Alerts', 
        icon: (props) => (
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" {...props}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
        ) 
    },
    { 
        id: 'system', 
        label: 'System', 
        icon: (props) => (
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" {...props}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2.25m0 3.75h.007v.008H12v-.008Zm-6.364 2.364 12.728-12.728M4.93 19.07A10 10 0 1119.07 4.93 10 10 0 014.93 19.07Z" />
            </svg>
        ) 
    },
];

const GlassCard = ({ children, className, title, description, icon: Icon }) => (
    <div className={cn("backdrop-blur-3xl bg-white/[0.04] rounded-[2.5rem] p-6 md:p-10 transition-all duration-500 shadow-2xl", className)}>
        {(title || Icon) && (
            <div className='flex items-center gap-5 mb-10'>
                {Icon && (
                    <div className='w-14 h-14 rounded-[1.5rem] bg-primary/10 flex items-center justify-center shadow-inner'>
                        <Icon className="w-7 h-7 text-primary" />
                    </div>
                )}
                <div>
                    {title && <h3 className='text-2xl md:text-3xl font-bold text-white tracking-tight'>{title}</h3>}
                    {description && <p className='text-xs md:text-sm text-white/30 font-medium mt-1'>{description}</p>}
                </div>
            </div>
        )}
        <div className="space-y-8">
            {children}
        </div>
    </div>
);

const MobileLayoutPreview = ({ type }) => {
    const isToast = type === 'toast' || type === 'both';
    const isStacked = type === 'stacked' || type === 'both';

    return (
        <div className="relative w-full aspect-[4/5] bg-black/40 rounded-3xl overflow-hidden p-3 border border-white/5">
            {/* Phone Skeleton */}
            <div className="w-full h-full bg-white/[0.02] rounded-2xl relative overflow-hidden">
                {/* Content Skeleton */}
                <div className="p-3 space-y-3">
                   <div className="w-2/3 h-4 bg-white/5 rounded-full" />
                   <div className="grid grid-cols-2 gap-2">
                      <div className="aspect-[2/2.2] bg-white/5 rounded-xl" />
                      <div className="aspect-[2/2.2] bg-white/5 rounded-xl" />
                   </div>
                </div>

                {/* Overlays */}
                <AnimatePresence>
                    {isStacked && (
                        <motion.div 
                            initial={{ y: 50, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 50, opacity: 0 }}
                            className="absolute bottom-16 left-3 right-3 space-y-2 z-10"
                        >
                            <div className="w-full h-12 bg-white/10 backdrop-blur-md rounded-xl border border-white/10 shadow-xl p-2 flex gap-2">
                                <div className="w-8 h-full bg-white/10 rounded-lg skel" />
                                <div className="flex-1 space-y-2 py-1">
                                    <div className="w-1/2 h-2 bg-white/20 rounded-full" />
                                    <div className="w-1/3 h-1.5 bg-white/10 rounded-full" />
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <AnimatePresence>
                    {isToast && (
                        <motion.div 
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 20, opacity: 0 }}
                            className="absolute bottom-3 left-3 right-3 z-20"
                        >
                            <div className="w-full h-10 bg-primary/20 backdrop-blur-lg border border-primary/30 rounded-full shadow-2xl p-2 flex items-center justify-center gap-2">
                                <div className="w-2 h-2 rounded-full bg-primary skel" />
                                <div className="w-20 h-2 bg-white/40 rounded-full" />
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            
            {/* Glossy overlay */}
            <div className="absolute inset-0 bg-gradient-to-tr from-white/[0.02] to-transparent pointer-events-none" />
        </div>
    );
};

function SettingsPage() {
    const router = useRouter();
    const { user, userProfile, refreshUserProfile } = useAuth();
    const settings = useStore(useSettings, (state) => state.settings);
    const { theme: currentTheme, setTheme } = useThemeStore();
    const [loading, setLoading] = useState(false);
    const [notificationPermission, setNotificationPermission] = useState('default');
    const [savingNotificationPrefs, setSavingNotificationPrefs] = useState(false);
    const [resettingClientData, setResettingClientData] = useState(false);
    const [activeSection, setActiveSection] = useState('general');

    const priorityLabel = (settings.playbackPriority || 'hindi-english-sub')
        .split('-')
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
        .join(' - ');

    const updateSettings = (patch) => {
        useSettings.setState({
            settings: {
                ...useSettings.getState().settings,
                ...patch,
            },
        });
    };

    const handleAdultToggle = async (value) => {
        updateSettings({ hideAdultContent: value });
        syncHideAdultContentCookie(value);
        await Promise.allSettled([
            clearCategoryCache('home'),
            clearCategoryCache('search'),
        ]);
        router.refresh();
    };

    useEffect(() => {
        if (!isSystemNotificationSupported()) {
            setNotificationPermission('unsupported');
            return;
        }

        setNotificationPermission(getNotificationPermissionState());
    }, []);

    const saveNotificationPreferences = async (patch) => {
        if (!user?.uid) {
            toast.error('Please sign in to update notification preferences');
            return;
        }

        setSavingNotificationPrefs(true);

        try {
            await firestoreService.updateUserProfile(user.uid, {
                notificationPreferences: {
                    ...(userProfile?.notificationPreferences || {}),
                    ...patch,
                },
            });
            await refreshUserProfile?.();
            toast.success('Notification preferences updated');
        } catch (error) {
            toast.error(error?.message || 'Failed to update notification preferences');
        } finally {
            setSavingNotificationPrefs(false);
        }
    };

    const handleResetClientData = async () => {
        if (typeof window === 'undefined') return;

        const confirmed = window.confirm(
            'Reset all app settings, cached episodes, and client-side site data on this browser? This will reload the app.',
        );
        if (!confirmed) return;

        setResettingClientData(true);

        try {
            await resetAppClientState();
            toast.success('App data cleared. Reloading...');
            window.setTimeout(() => window.location.reload(), 250);
        } catch (error) {
            setResettingClientData(false);
            toast.error(error?.message || 'Failed to reset app data');
        }
    };

    const handleEnableSystemNotifications = async () => {
        if (!user?.uid) {
            toast.error('Please sign in to enable system notifications');
            return;
        }

        setSavingNotificationPrefs(true);

        try {
            const result = await requestNotificationAccess({ prompt: true });
            setNotificationPermission(result.permission);

            if (result.permission === 'granted') {
                await firestoreService.updateUserProfile(user.uid, {
                    notificationPreferences: {
                        ...(userProfile?.notificationPreferences || {}),
                        push: true,
                        browserPermission: result.permission,
                        ...(result.token ? { fcmToken: result.token } : {}),
                    },
                });
                await refreshUserProfile?.();
                toast.success('System notifications enabled');
                return;
            }

            if (result.permission === 'denied') {
                await firestoreService.updateUserProfile(user.uid, {
                    notificationPreferences: {
                        ...(userProfile?.notificationPreferences || {}),
                        push: false,
                        browserPermission: result.permission,
                    },
                });
                await refreshUserProfile?.();
                toast.error('Notifications are blocked in your browser settings');
                return;
            }

            toast.message('Notification permission was not changed');
        } catch (error) {
            toast.error(error?.message || 'Unable to enable system notifications');
        } finally {
            setSavingNotificationPrefs(false);
        }
    };

    const systemNotificationStatus = notificationPermission === 'unsupported'
        ? 'Unsupported'
        : notificationPermission === 'granted'
            ? 'Enabled'
            : notificationPermission === 'denied'
                ? 'Blocked'
                : 'Not enabled';

    const renderSection = () => {
        switch (activeSection) {
            case 'general':
                return (
                    <motion.div
                        key="general"
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        className="space-y-6"
                    >
                        <GlassCard title="General Experience" description="Customize how the app behaves and looks for you.">
                            <SwitchSetting
                                label="Homepage Trailer"
                                description="Toggle this feature to stop video previews on homepage. Enabled by default for a streamlined experience, consumes more data."
                                value={settings.herotrailer}
                                onValueChange={(value) => updateSettings({ herotrailer: value })}
                            />
                            
                            <div className="space-y-6">
                                <div className="p-6 rounded-[2rem] bg-white/[0.02] border border-white/[0.02]">
                                    <div className="flex flex-col md:flex-row gap-8">
                                        <div className="flex-1 space-y-4">
                                            <div>
                                                <p className="text-lg font-bold text-white/90">Continue Watching Layout</p>
                                                <p className="text-sm text-white/40 leading-relaxed mt-1">
                                                    Select how you want to be reminded of your progress on mobile devices.
                                                </p>
                                            </div>
                                            
                                            <div className='grid grid-cols-2 gap-3'>
                                                {[
                                                    { value: 'toast', label: 'Floating Toast', desc: 'Minimal pill at bottom' },
                                                    { value: 'stacked', label: 'Stacked Cards', desc: 'Recent history list' },
                                                    { value: 'both', label: 'Hybrid View', desc: 'Full interactive access' },
                                                ].map((option) => {
                                                    const isActive = settings.continueWatchingLayout === option.value || (!settings.continueWatchingLayout && option.value === 'toast');
                                                    return (
                                                        <button
                                                            key={option.value}
                                                            type="button"
                                                            onClick={() => updateSettings({ continueWatchingLayout: option.value })}
                                                            className={cn(
                                                                "p-4 rounded-2xl border-none text-left transition-all duration-500 group",
                                                                isActive
                                                                    ? "bg-zinc-100 text-black shadow-xl scale-[1.02]"
                                                                    : "bg-white/5 text-white/50 hover:bg-white/10",
                                                                option.value === 'both' && "col-span-2"
                                                            )}
                                                        >
                                                            <p className="font-bold text-[13px]">{option.label}</p>
                                                            <p className={cn("text-[10px] mt-1 font-medium", isActive ? "text-white/60" : "text-white/30")}>
                                                                {option.desc}
                                                            </p>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="w-full md:w-56 shrink-0">
                                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/20 mb-4 text-center md:text-left">Preview</p>
                                            <MobileLayoutPreview type={settings.continueWatchingLayout || 'toast'} />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <SwitchSetting
                                label="Ambient Mode"
                                description="Enables dynamic background glow around the player. Consumes more resources."
                                value={settings.ambilight}
                                onValueChange={(value) => updateSettings({ ambilight: value })}
                            />
                        </GlassCard>
                    </motion.div>
                );

            case 'player':
                return (
                    <motion.div
                        key="player"
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        className="space-y-6"
                    >
                        <GlassCard title="Player Experience" description="Fine-tune your viewing journey with advanced playback controls.">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
                                <SwitchSetting
                                    label="AutoSkip"
                                    description="Automatically skip intros and outros."
                                    value={settings.autoskip}
                                    onValueChange={(value) => updateSettings({ autoskip: value })}
                                />
                                <SwitchSetting
                                    label="AutoPlay"
                                    description="Start videos automatically."
                                    value={settings.autoplay}
                                    onValueChange={(value) => updateSettings({ autoplay: value })}
                                />
                                <SwitchSetting
                                    label="AutoNext"
                                    description="Jump to next episode instantly."
                                    value={settings.autonext}
                                    onValueChange={(value) => updateSettings({ autonext: value })}
                                />
                                <SwitchSetting
                                    label="Mute Audio"
                                    description="Start videos with audio muted."
                                    value={settings.audio}
                                    onValueChange={(value) => updateSettings({ audio: value })}
                                />
                            </div>

                            <div className="pt-4 border-t border-white/5">
                                <SwitchSetting
                                    label="Collapse Language Labels"
                                    description="Hide Hindi/English/Sub labels and show icons by default. Hover to reveal."
                                    value={settings.collapseLanguageUI}
                                    onValueChange={(value) => updateSettings({ collapseLanguageUI: value })}
                                />
                            </div>

                            <div className='flex items-center justify-between py-2'>
                                <div>
                                    <p className='text-base md:text-lg font-semibold text-white/90'>Playback Priority</p>
                                    <p className='text-xs md:text-sm text-white/50'>Current order of preference.</p>
                                </div>
                                <div className='px-4 py-2 rounded-xl bg-white/5 text-[12px] md:text-[13px] font-bold text-primary'>
                                    {priorityLabel}
                                </div>
                            </div>

                            <div className='space-y-4'>
                                <div>
                                    <p className='text-base md:text-lg font-semibold text-white/90'>Player UI Skin</p>
                                    <p className='text-xs md:text-sm text-white/50'>Select your preferred visual style for the player.</p>
                                </div>
                                <div className='grid grid-cols-1 md:grid-cols-3 gap-4'>
                                    {playerUIs.map((option) => {
                                        const isActive = (settings.playerUI || 'jwplayer-s2') === option.value;
                                        return (
                                            <button
                                                key={option.value}
                                                type="button"
                                                onClick={() => updateSettings({ playerUI: option.value, playerUIPinned: true })}
                                                className={cn(
                                                    "rounded-[1.5rem] border-none p-5 text-left transition-all duration-300",
                                                    isActive
                                                        ? "bg-primary/20 ring-2 ring-primary/50"
                                                        : "bg-white/5 hover:bg-white/10"
                                                )}
                                            >
                                                <p className='text-sm md:text-base font-bold text-white'>{option.label}</p>
                                                <p className='text-[10px] md:text-[11px] text-white/40 mt-1 leading-relaxed'>{option.description}</p>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </GlassCard>

                        <GlassCard title="Loading Behavior" description="Optimize how video content is fetched.">
                            <div className="space-y-4">
                                {[
                                    { id: 'idle', label: 'Idle Loading', desc: 'Load after the page is completely ready. (Recommended)' },
                                    { id: 'visible', label: 'Visible Loading', desc: 'Load only when the player scrolls into view.' },
                                    { id: 'eager', label: 'Eager Loading', desc: 'Load immediately. Highest performance, most data.' }
                                ].map((mode) => (
                                    <button
                                        key={mode.id}
                                        onClick={() => updateSettings({ load: mode.id })}
                                        className={cn(
                                            "w-full flex items-center justify-between p-4 rounded-2xl transition-all duration-300",
                                            settings.load === mode.id ? "bg-white/10" : "hover:bg-white/5"
                                        )}
                                    >
                                        <div className="text-left">
                                            <p className="font-semibold text-white">{mode.label}</p>
                                            <p className="text-xs text-white/40">{mode.desc}</p>
                                        </div>
                                        <div className={cn(
                                            "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                                            settings.load === mode.id ? "border-primary bg-primary" : "border-white/20"
                                        )}>
                                            {settings.load === mode.id && <div className="w-2 h-2 rounded-full bg-white" />}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </GlassCard>
                    </motion.div>
                );

            case 'appearance':
                return (
                    <motion.div
                        key="appearance"
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                    >
                        <GlassCard title="Accent Theme" description="Personalize your UI with a vibe that matches your favorite character.">
                            <div className='grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4'>
                                {themes.map((t) => {
                                    const isActive = currentTheme === t.id;
                                    return (
                                        <button
                                            key={t.id}
                                            onClick={() => setTheme(t.id)}
                                            className={cn(
                                                "p-5 rounded-[2rem] border-none text-left relative overflow-hidden transition-all duration-500",
                                                isActive 
                                                    ? "bg-white/10 ring-2 ring-primary/50 scale-[1.02]" 
                                                    : "bg-white/5 hover:bg-white/10"
                                            )}
                                        >
                                            <div 
                                                className="w-10 h-10 rounded-2xl mb-4 shadow-xl transition-transform duration-300" 
                                                style={{ backgroundColor: t.color, boxShadow: `0 0 20px ${t.color}40` }}
                                            />
                                            <p className='font-bold text-sm md:text-base text-white'>{t.name}</p>
                                            <p className='text-[10px] md:text-[11px] text-white/40 leading-tight mt-1'>{t.description}</p>
                                            
                                            {isActive && (
                                                <div className="absolute top-4 right-4">
                                                    <div className="w-2 h-2 rounded-full bg-primary skel" />
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </GlassCard>
                    </motion.div>
                );

            case 'content':
                return (
                    <motion.div
                        key="content"
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        className="space-y-6"
                    >
                        <GlassCard title="Content Preferences" description="Global visibility rules for the application.">
                            <SwitchSetting
                                label="Hide Adult Content"
                                description="Enable this to hide mature titles across the full app, including AniList and Aniflix content with 18+ signals."
                                value={settings.hideAdultContent}
                                onValueChange={handleAdultToggle}
                            />

                            {/* HIN / ALL language content filter */}
                            <div className="flex items-center justify-between gap-6 py-2">
                                <div className="flex-1 min-w-0">
                                    <p className="text-base md:text-lg font-semibold text-white/90">Language Content Filter</p>
                                    <p className="text-xs md:text-sm text-white/50 leading-relaxed mt-1">
                                        <strong className="text-white/70">HIN</strong> — Show only anime available in Hindi via Aniflix. Works like the 18+ block: non-Hindi anime are hidden across the entire app.<br />
                                        <strong className="text-white/70">ALL</strong> — Show all anime regardless of Hindi availability. (Default)
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                    {['all', 'hin'].map((mode) => {
                                        const isActive = (settings.hindiOnlyMode || 'all') === mode;
                                        return (
                                            <button
                                                key={mode}
                                                type="button"
                                                onClick={() => updateSettings({ hindiOnlyMode: mode })}
                                                className={cn(
                                                    'px-5 py-2 rounded-full text-[11px] font-bold uppercase tracking-widest border-none transition-all duration-300',
                                                    isActive
                                                        ? 'bg-white text-black shadow-lg shadow-white/10 scale-105'
                                                        : 'bg-white/8 text-white/40 hover:bg-white/15 hover:text-white/70'
                                                )}
                                            >
                                                {mode.toUpperCase()}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </GlassCard>
                        
                        <div className="rounded-[3rem] overflow-hidden shadow-2xl">
                            <LibraryImportPanel user={user} refreshUserProfile={refreshUserProfile} />
                        </div>
                    </motion.div>
                );

            case 'notifications':
                return (
                    <motion.div
                        key="notifications"
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                    >
                        <GlassCard title="Notification Policies" description="Realtime social alerts, browser permission, and inbox behavior.">
                            <div className='space-y-6'>
                                {!user && (
                                    <div className='rounded-2xl bg-primary/10 px-6 py-4 text-xs font-semibold text-primary/80 text-center'>
                                        Sign in to receive personal share, friend request, and browser alerts.
                                    </div>
                                )}
                                
                                <SwitchSetting
                                    label="In-app alerts"
                                    description="Show live toast alerts when friends share anime or send requests."
                                    value={Boolean(user?.uid) && userProfile?.notificationPreferences?.inApp !== false}
                                    onValueChange={(value) => saveNotificationPreferences({ inApp: value })}
                                />

                                <div className='flex flex-col gap-4 p-6 rounded-3xl bg-white/5'>
                                    <div className='flex items-center justify-between'>
                                        <div>
                                            <p className='text-base font-bold text-white'>System notifications</p>
                                            <p className='text-xs text-white/40'>Uses browser permission and Firebase messaging.</p>
                                        </div>
                                        <span className={cn(
                                            'rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider',
                                            systemNotificationStatus === 'Enabled'
                                                ? 'bg-emerald-500/20 text-emerald-400'
                                                : systemNotificationStatus === 'Blocked'
                                                    ? 'bg-red-500/20 text-red-400'
                                                    : 'bg-white/10 text-white/40'
                                        )}>
                                            {systemNotificationStatus}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleEnableSystemNotifications}
                                        disabled={!user?.uid || savingNotificationPrefs || notificationPermission === 'unsupported'}
                                        className='w-full rounded-2xl bg-white py-3 text-sm font-bold text-black transition hover:bg-white/90 disabled:opacity-50'
                                    >
                                        {savingNotificationPrefs ? 'Saving...' : notificationPermission === 'granted' ? 'Refresh Access' : 'Enable System Alerts'}
                                    </button>
                                </div>

                                <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                                    {[
                                        { color: 'bg-green-500', label: 'Friend Requests', desc: 'Green ring around avatar' },
                                        { color: 'bg-yellow-500', label: 'Recommendations', desc: 'Yellow ring around avatar' },
                                        { color: 'bg-red-500', label: 'Mixed Alerts', desc: 'Red ring for both types' },
                                        { color: 'bg-primary', label: 'Auto-Delete', desc: 'Cleared after 15 days' },
                                    ].map((item) => (
                                        <div key={item.label} className='flex items-start gap-4 p-4 rounded-2xl bg-white/[0.02]'>
                                            <div className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", item.color)} />
                                            <div>
                                                <p className='text-sm font-bold text-white'>{item.label}</p>
                                                <p className='text-[11px] text-white/40'>{item.desc}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </GlassCard>
                    </motion.div>
                );

            case 'system':
                return (
                    <motion.div
                        key="system"
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                    >
                        <GlassCard title="System & Data" description="Manage your local data and app state." icon={() => (
                            <svg className="w-6 h-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2.25m0 3.75h.007v.008H12v-.008Zm-6.364 2.364 12.728-12.728M4.93 19.07A10 10 0 1119.07 4.93 10 10 0 014.93 19.07Z" />
                            </svg>
                        )}>
                            <div className='flex flex-col gap-6 md:flex-row md:items-center md:justify-between'>
                                <div className='max-w-xl'>
                                    <p className='text-sm text-white/70 leading-relaxed'>
                                        Resetting will clear all local settings, cached episodes, and browser-stored site data. This is useful if the app feels slow or exhibits strange behavior.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleResetClientData}
                                    disabled={resettingClientData}
                                    className={cn(
                                        'inline-flex items-center justify-center rounded-2xl border-none px-8 py-4 text-sm font-bold transition-all duration-300',
                                        resettingClientData
                                            ? 'cursor-wait bg-red-500/10 text-red-200/50'
                                            : 'bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white shadow-lg shadow-red-500/10',
                                    )}
                                >
                                    {resettingClientData ? 'Resetting...' : 'Reset All Local Data'}
                                </button>
                            </div>
                        </GlassCard>
                    </motion.div>
                );

            default:
                return null;
        }
    };

    return (
        <div className="pb-20">
            {/* Header / Hero Section */}
            <div className='relative h-[240px] md:h-[340px] overflow-hidden'>
                <div className='absolute w-full h-full transform scale-110 blur-sm brightness-[0.4]' style={{ backgroundImage: `url('https://a.storyblok.com/f/178900/1920x1080/9dc6a9d44e/jujutsu-kaisen-sukuna.jpg')`, backgroundPosition: "center", backgroundSize: "cover" }}></div>
                <div className='bg-gradient-to-t from-black via-black/40 to-transparent absolute inset-0 z-[4]'></div>
                <div className='absolute left-[5%] md:left-[8%] bottom-10 z-[6]'>
                    <div className="flex items-center gap-4 mb-2">
                        <div className="w-12 h-12 rounded-2xl bg-primary/20 backdrop-blur-md flex items-center justify-center border-none">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-primary">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            </svg>
                        </div>
                        <h1 className='text-4xl md:text-5xl font-bold text-white tracking-tight'>Settings</h1>
                    </div>
                    <p className='text-white/40 text-sm md:text-base ml-1 font-medium'>Control your experience and personalize your dashboard</p>
                </div>
            </div>

            <div className={cn(
                'mx-auto -mt-8 relative z-10 transition-all duration-700',
                activeSection === 'content' 
                    ? 'max-w-[98%] ml-0 mr-auto px-2 md:px-8' 
                    : 'max-w-[96%] md:max-w-[90%] lg:max-w-[85%] xl:max-w-[75%] mx-auto'
            )}>
                <div className="flex flex-col md:flex-row gap-8">
                    
                    {/* Desktop Sidebar / Mobile Top Nav */}
                    <div className="md:w-64 lg:w-72 flex-shrink-0">
                        {/* Mobile Top Nav (Sticky Grid) */}
                        <div className='md:hidden sticky top-4 z-50 mb-8 p-1.5 bg-black/40 backdrop-blur-2xl rounded-3xl border border-white/5 grid grid-cols-3 gap-1.5 shadow-2xl'>
                            {SECTIONS.map((section) => {
                                const isActive = activeSection === section.id;
                                const Icon = section.icon;
                                return (
                                    <button
                                        key={section.id}
                                        onClick={() => setActiveSection(section.id)}
                                        className={cn(
                                            "relative flex flex-col items-center justify-center py-2.5 rounded-2xl transition-all duration-500 overflow-hidden",
                                            isActive ? "text-white" : "text-white/40 hover:text-white/60 hover:bg-white/5"
                                        )}
                                    >
                                        {isActive && (
                                            <motion.div
                                                layoutId="active-nav-mobile"
                                                className="absolute inset-0 bg-primary rounded-2xl shadow-lg shadow-primary/20"
                                                transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                            />
                                        )}
                                        <Icon className={cn("relative z-10 w-4 h-4 mb-1", isActive ? "text-white" : "text-white/40")} />
                                        <span className="relative z-10 text-[9px] font-bold uppercase tracking-wider">{section.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Desktop Sidebar (Sticky) */}
                        <div className="hidden md:block sticky top-8 space-y-1.5 bg-white/[0.02] backdrop-blur-3xl p-3 rounded-[2.5rem] shadow-2xl">
                            {SECTIONS.map((section) => {
                                const isActive = activeSection === section.id;
                                const Icon = section.icon;
                                return (
                                    <button
                                        key={section.id}
                                        onClick={() => setActiveSection(section.id)}
                                        className={cn(
                                            "relative w-full flex items-center gap-4 px-4 py-3 rounded-2xl transition-all duration-500 group overflow-hidden",
                                            isActive ? "text-white shadow-xl" : "text-white/30 hover:text-white/50 hover:bg-white/[0.02]"
                                        )}
                                    >
                                        {isActive && (
                                            <motion.div
                                                layoutId="active-nav-desktop"
                                                className="absolute inset-0 bg-primary shadow-lg shadow-primary/20"
                                                transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                            />
                                        )}
                                        <Icon className={cn("w-6 h-6 relative z-10 transition-transform group-hover:scale-110", isActive ? "text-white" : "text-white/30")} />
                                        <span className="relative z-10 font-bold text-base tracking-wide">{section.label}</span>
                                        
                                        {isActive && (
                                            <motion.div 
                                                initial={{ x: 20, opacity: 0 }}
                                                animate={{ x: 0, opacity: 1 }}
                                                className="ml-auto relative z-10"
                                            >
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" />
                                                </svg>
                                            </motion.div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Content Area */}
                    <div className="flex-1 min-w-0">
                        {loading ? (
                            <div className='h-[40vh] flex items-center justify-center'>
                                <div className='w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin' />
                            </div>
                        ) : (
                            <AnimatePresence mode="wait">
                                {renderSection()}
                            </AnimatePresence>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

export default SettingsPage
