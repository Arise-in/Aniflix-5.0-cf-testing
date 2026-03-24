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
        value: 'vidstack',
        label: 'Default',
        description: 'Balanced, smooth, and optimized for the best overall viewing experience.',
    },
    {
        value: 'jwplayer-s1',
        label: 'Simple',
        description: 'A refined layout focused on immersive visuals and a cinematic feel.',
    },
    {
        value: 'jwplayer-s2',
        label: 'Compact',
        description: 'Minimal and efficient, designed for faster navigation and tighter controls.',
    },
];

const importStatusOptions = [
    { value: 'planned', label: 'Plan to watch' },
    { value: 'watching', label: 'Watching' },
    { value: 'paused', label: 'On hold' },
    { value: 'dropped', label: 'Dropped' },
    { value: 'completed', label: 'Finished' },
    { value: 'rewatching', label: 'Rewatching' },
];

const SwitchSetting = ({ value, onValueChange }) => {
    return (
        <Switch
            isSelected={value}
            onValueChange={(newValue) => onValueChange(newValue)}
            classNames={{
                base: cn(
                    "inline-flex flex-row-reverse w-full bg-none hover:bg-none items-center",
                    "justify-between cursor-pointer rounded-lg gap-2 py-4 border-none border-transparent",
                    "data-[selected=true]:border-primary",
                ),
                wrapper: "p-0 h-4 overflow-visible bg-white/5 backdrop-blur-sm",
                thumb: cn("w-6 h-6 border border-white/20 shadow-xl backdrop-blur-md bg-white",
                    "group-data-[hover=true]:border-primary/50",
                    "group-data-[selected=true]:ml-6 group-data-[selected=true]:bg-white group-data-[selected=true]:border-primary/50",
                    "group-data-[pressed=true]:w-7",
                    "group-data-[selected]:group-data-[pressed]:ml-4",
                ),
            }}
        />
    );
};


function SettingsPage() {
    const router = useRouter();
    const { user, userProfile, refreshUserProfile } = useAuth();
    const settings = useStore(useSettings, (state) => state.settings);
    const { theme: currentTheme, setTheme } = useThemeStore();
    const [loading, setLoading] = useState(false);
    const [importUsername, setImportUsername] = useState('');
    const [selectedImportStatuses, setSelectedImportStatuses] = useState(importStatusOptions.map((option) => option.value));
    const [importing, setImporting] = useState(false);
    const [notificationPermission, setNotificationPermission] = useState('default');
    const [savingNotificationPrefs, setSavingNotificationPrefs] = useState(false);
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

    const toggleImportStatus = (value) => {
        setSelectedImportStatuses((current) => (
            current.includes(value)
                ? current.filter((entry) => entry !== value)
                : [...current, value]
        ));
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

    const handleImportList = async () => {
        const username = importUsername.trim();

        if (!user) {
            toast.error('Please sign in to import your AniList list');
            return;
        }

        if (!username) {
            toast.error('Enter an AniList username');
            return;
        }

        if (selectedImportStatuses.length === 0) {
            toast.error('Select at least one AniList status to import');
            return;
        }

        setImporting(true);

        try {
            const response = await fetch('/api/anilist/import-list', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    username,
                    statuses: selectedImportStatuses,
                }),
            });

            const json = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(json?.error || 'Failed to fetch AniList library');
            }

            const entries = Array.isArray(json?.entries) ? json.entries : [];
            if (entries.length === 0) {
                toast.message('No matching AniList titles were found for the selected statuses');
                return;
            }

            const result = await firestoreService.importAnimeStatuses(user.uid, entries);
            const hidden = Number(json?.hiddenCount || 0);
            const skipped = Number(result?.skipped || 0);
            const imported = Number(result?.imported || 0);

            toast.success(
                `Imported ${imported} anime${hidden > 0 || skipped > 0 ? `, skipped ${hidden + skipped}` : ''}`
            );
        } catch (error) {
            toast.error(error?.message || 'Failed to import AniList list');
        } finally {
            setImporting(false);
        }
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

    return (
        <div>
            <div className='relative h-[240px] md:h-[340px]'>
                <div className='absolute w-full h-full' style={{ backgroundImage: `url('https://a.storyblok.com/f/178900/1920x1080/9dc6a9d44e/jujutsu-kaisen-sukuna.jpg')`, backgroundPosition: "center", backgroundSize: "cover", height: "100%" }}></div>
                <div className='bg-gradient-to-t from-black from-2% to-transparent absolute h-[101%] w-full z-[4] bottom-[-1px] inset-0'></div>
                <div className='absolute left-[2%] lg:left-[7%] xl:left-[9.5%] bottom-6 lg:bottom-10  z-[6] text-[35px] text-bold flex flex-row items-center'>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-8 h-8 mr-2 transition-transform duration-300 hover:rotate-6">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    </svg>
                    Settings</div>
            </div>
            <div className='max-w-[94%] md:max-w-[95%] lg:max-w-[85%] xl:max-w-[80%] mx-auto min-h-[58vh] flex flex-col gap-6 mt-5'>
                {loading ? (
                    <div className=' items-center flex justify-center text-semibold text-[22px]'>Loading...</div>
                ) : (
                    <>
                        {/* ... existing settings rows ... */}
                          <div className='flex items-center w-[100%] justify-between'>
                              <div className='mr-4 w-full'>
                                  <p className='text-[18px] md:text-[21px] font-medium'>Homepage Trailer</p>
                                  <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'> Toggle this feature to stop video previews on homepage. Enabled by default for a streamlined experience, consumes more data. </p>
                              </div>
                              <SwitchSetting
                                  value={settings.herotrailer}
                                  onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, herotrailer: value } })}
                              />
                          </div>

                          <div className='flex flex-col w-full mt-4'>
                              <div className='flex items-center w-[100%] justify-between'>
                                  <div className='mr-4 w-full'>
                                      <p className='text-[18px] md:text-[21px] font-medium'>Continue Watching (Mobile)</p>
                                      <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'>Choose how the Continue Watching experience appears on mobile: toast, stacked section, or both. Default is toast.</p>
                                  </div>
                              </div>
                              <div className='grid grid-cols-3 gap-2 mt-3'>
                                  {[
                                      { value: 'toast', label: 'Toast' },
                                      { value: 'stacked', label: 'Stacked' },
                                      { value: 'both', label: 'Both' },
                                  ].map((option) => {
                                      const isActive = settings.continueWatchingLayout === option.value || (!settings.continueWatchingLayout && option.value === 'toast');
                                      return (
                                          <button
                                              key={option.value}
                                              type="button"
                                              onClick={() => useSettings.setState({ settings: { ...useSettings.getState().settings, continueWatchingLayout: option.value } })}
                                              className={cn(
                                                  "py-2.5 rounded-xl border text-[12px] md:text-[13px] font-semibold transition-colors",
                                                  isActive
                                                      ? "border-primary/50 bg-primary/20 text-white"
                                                      : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
                                              )}
                                          >
                                              {option.label}
                                          </button>
                                      );
                                  })}
                              </div>
                          </div>

                          <div className='backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl p-5 mb-2'>
                              <div className='flex items-center gap-3 mb-4'>
                                  <div className='w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center'>
                                      <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
                                      </svg>
                                  </div>
                                  <div>
                                      <p className='text-[18px] md:text-[21px] font-medium text-white'>Content Preferences</p>
                                      <p className='text-[11px] text-gray-400'>Global visibility rules for the app</p>
                                  </div>
                              </div>

                              <div className='flex items-center w-[100%] justify-between'>
                                  <div className='mr-4 w-full'>
                                      <p className='text-[18px] md:text-[21px] font-medium'>Hide Adult Content</p>
                                      <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'>
                                          Enable this to hide mature titles across the full app, including AniList and Aniflix content with 18+, sexual, erotica, or nudity signals.
                                      </p>
                                  </div>
                                  <SwitchSetting
                                      value={settings.hideAdultContent}
                                      onValueChange={handleAdultToggle}
                                  />
                              </div>
                          </div>

                          <div className='backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl p-5 mb-2'>
                              <div className='flex items-center gap-3 mb-4'>
                                  <div className='w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center'>
                                      <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7h16M4 12h10m-10 5h16" />
                                      </svg>
                                  </div>
                                  <div>
                                      <p className='text-[18px] md:text-[21px] font-medium text-white'>Import AniList Library</p>
                                      <p className='text-[11px] text-gray-400'>Bring your AniList statuses into your Aniflix profile lists.</p>
                                  </div>
                              </div>

                              <div className='space-y-4'>
                                  <p className='text-[12px] text-white/70'>Here you can import your list from AniList.</p>
                                  <div className='rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3'>
                                      <input
                                          value={importUsername}
                                          onChange={(event) => setImportUsername(event.target.value)}
                                          placeholder="AniList username"
                                          className='w-full bg-transparent text-white outline-none placeholder:text-white/35'
                                          autoComplete='off'
                                      />
                                  </div>

                                  <div className='grid gap-3 sm:grid-cols-2'>
                                      {importStatusOptions.map((option) => {
                                          const checked = selectedImportStatuses.includes(option.value);
                                          return (
                                              <label
                                                  key={option.value}
                                                  className='flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-white/85'
                                              >
                                                  <span className='text-[15px] font-medium'>{option.label}</span>
                                                  <input
                                                      type="checkbox"
                                                      checked={checked}
                                                      onChange={() => toggleImportStatus(option.value)}
                                                      className='h-4 w-4 accent-white'
                                                  />
                                              </label>
                                          );
                                      })}
                                  </div>

                                  <button
                                      type="button"
                                      onClick={handleImportList}
                                      disabled={importing}
                                      className='w-full rounded-2xl bg-white py-3 text-base font-bold text-black transition-colors hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50'
                                  >
                                      {importing ? 'Importing...' : 'Import'}
                                  </button>
                              </div>
                          </div>

                          <div className='backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl p-5 mb-2'>
                              <div className='flex items-center gap-3 mb-4'>
                                  <div className='w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center'>
                                      <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                                      </svg>
                                  </div>
                                  <div>
                                      <p className='text-[18px] md:text-[21px] font-medium text-white'>Notification Policies</p>
                                      <p className='text-[11px] text-gray-400'>Realtime social alerts, browser permission, and inbox behavior.</p>
                                  </div>
                              </div>
                              <div className='space-y-3'>
                                  {!user && (
                                      <div className='rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] text-white/55'>
                                          Sign in to receive personal share, friend request, and browser alerts.
                                      </div>
                                  )}
                                  <div className='rounded-2xl border border-white/10 bg-white/[0.03] p-4'>
                                      <div className='flex items-center justify-between gap-4'>
                                          <div className='min-w-0'>
                                              <p className='text-sm font-medium text-white'>In-app alerts</p>
                                              <p className='text-[11px] text-gray-400'>Show live toast alerts when friends share anime or send requests.</p>
                                          </div>
                                          <SwitchSetting
                                              value={Boolean(user?.uid) && userProfile?.notificationPreferences?.inApp !== false}
                                              onValueChange={(value) => saveNotificationPreferences({ inApp: value })}
                                          />
                                      </div>
                                  </div>
                                  <div className='rounded-2xl border border-white/10 bg-white/[0.03] p-4'>
                                      <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
                                          <div className='min-w-0'>
                                              <p className='text-sm font-medium text-white'>System notifications</p>
                                              <p className='text-[11px] text-gray-400'>Uses browser permission and Firebase web messaging when available.</p>
                                          </div>
                                          <div className='flex items-center gap-2'>
                                              <span className={cn(
                                                  'rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]',
                                                  systemNotificationStatus === 'Enabled'
                                                      ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
                                                      : systemNotificationStatus === 'Blocked'
                                                          ? 'border-red-400/20 bg-red-400/10 text-red-300'
                                                          : 'border-white/10 bg-white/5 text-white/55'
                                              )}>
                                                  {systemNotificationStatus}
                                              </span>
                                              <button
                                                  type="button"
                                                  onClick={handleEnableSystemNotifications}
                                                  disabled={!user?.uid || savingNotificationPrefs || notificationPermission === 'unsupported'}
                                                  className='rounded-full bg-white px-4 py-2 text-[11px] font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50'
                                              >
                                                  {savingNotificationPrefs ? 'Saving...' : notificationPermission === 'granted' ? 'Refresh Access' : 'Enable'}
                                              </button>
                                          </div>
                                      </div>
                                  </div>
                                  <div className='flex items-start gap-3 p-3 rounded-xl bg-white/5'>
                                      <div className='w-2 h-2 rounded-full bg-green-500 mt-1.5 shrink-0'></div>
                                      <div>
                                          <p className='text-sm font-medium text-white'>Friend Requests</p>
                                          <p className='text-[11px] text-gray-400'>Green ring appears around your avatar when you receive friend requests</p>
                                      </div>
                                  </div>
                                  <div className='flex items-start gap-3 p-3 rounded-xl bg-white/5'>
                                      <div className='w-2 h-2 rounded-full bg-yellow-500 mt-1.5 shrink-0'></div>
                                      <div>
                                          <p className='text-sm font-medium text-white'>Recommendations</p>
                                          <p className='text-[11px] text-gray-400'>Yellow ring appears when friends recommend anime or videos to you</p>
                                      </div>
                                  </div>
                                  <div className='flex items-start gap-3 p-3 rounded-xl bg-white/5'>
                                      <div className='w-2 h-2 rounded-full bg-red-500 mt-1.5 shrink-0'></div>
                                      <div>
                                          <p className='text-sm font-medium text-white'>Mixed Notifications</p>
                                          <p className='text-[11px] text-gray-400'>Red ring appears when you have both friend requests and recommendations</p>
                                      </div>
                                  </div>
                                  <div className='flex items-start gap-3 p-3 rounded-xl bg-white/5'>
                                      <div className='w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0 transition-colors duration-500'></div>
                                      <div>
                                          <p className='text-sm font-medium text-white'>Auto-Delete Policy</p>
                                          <p className='text-[11px] text-gray-400'>Notifications are automatically deleted after 15 days if not read. Read notifications are deleted immediately.</p>
                                      </div>
                                  </div>
                              </div>
                          </div>
                            <div className='backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl p-5 mb-2'>
                                <div className='flex items-center gap-3 mb-4'>
                                    <div className='w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center'>
                                        <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                        </svg>
                                    </div>
                                    <div>
                                        <p className='text-[18px] md:text-[21px] font-medium text-white'>Player Experience</p>
                                        <p className='text-[11px] text-gray-400'>Enhance your viewing journey</p>
                                    </div>
                                </div>
                                <div className='space-y-4'>
                                    <div className='flex items-center w-[100%] justify-between'>
                                        <div className='mr-4 w-full'>
                                            <p className='text-[16px] md:text-[18px] font-medium text-white'>AutoSkip</p>
                                            <p className='text-[11px] text-[#bfc6d0]'>Automatically skip intros and outros.</p>
                                        </div>
                                        <SwitchSetting
                                            value={settings.autoskip}
                                            onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, autoskip: value } })}
                                        />
                                    </div>
                                    <div className='flex items-center w-[100%] justify-between'>
                                        <div className='mr-4 w-full'>
                                            <p className='text-[16px] md:text-[18px] font-medium text-white'>AutoPlay</p>
                                            <p className='text-[11px] text-[#bfc6d0]'>Start videos automatically without clicking.</p>
                                        </div>
                                        <SwitchSetting
                                            value={settings.autoplay}
                                            onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, autoplay: value } })}
                                        />
                                    </div>
                                    <div className='flex items-center w-[100%] justify-between'>
                                        <div className='mr-4 w-full'>
                                            <p className='text-[16px] md:text-[18px] font-medium text-white'>AutoNext</p>
                                            <p className='text-[11px] text-[#bfc6d0]'>Jump to the next episode instantly when current one ends.</p>
                                        </div>
                                        <SwitchSetting
                                            value={settings.autonext}
                                            onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, autonext: value } })}
                                        />
                                    </div>
                                    <div className='flex items-center w-[100%] justify-between'>
                                        <div className='mr-4 w-full'>
                                            <p className='text-[16px] md:text-[18px] font-medium text-white'>Playback Priority</p>
                                            <p className='text-[11px] text-[#bfc6d0]'>Auto-fallback: Hindi, English, Sub.</p>
                                        </div>
                                        <div className='text-[12px] md:text-[13px] font-semibold text-white/80 whitespace-nowrap'>
                                            {priorityLabel}
                                        </div>
                                    </div>
                                    <div className='flex items-center w-[100%] justify-between'>
                                        <div className='mr-4 w-full'>
                                            <p className='text-[18px] md:text-[21px] font-medium text-white'>Collapse Language Labels</p>
                                            <p className='text-[11px] text-[#bfc6d0]'>Hide Hindi/English/Sub labels and show icons by default. Hover to reveal full labels.</p>
                                        </div>
                                        <SwitchSetting
                                            value={settings.collapseLanguageUI}
                                            onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, collapseLanguageUI: value } })}
                                        />
                                    </div>
                                    <div className='flex flex-col w-full gap-3'>
                                        <div className='mr-4 w-full'>
                                            <p className='text-[16px] md:text-[18px] font-medium text-white'>Beru Player UI</p>
                                            <p className='text-[11px] text-[#bfc6d0]'>Vidstack is now the default for Beru. S1 and S2 remain available as auxiliary skins.</p>
                                        </div>
                                        <div className='grid grid-cols-1 md:grid-cols-3 gap-2'>
                                            {playerUIs.map((option) => {
                                                const isActive = (settings.playerUI || 'vidstack') === option.value;
                                                return (
                                                    <button
                                                        key={option.value}
                                                        type="button"
                                                        onClick={() => useSettings.setState({ settings: { ...useSettings.getState().settings, playerUI: option.value, playerUIPinned: true } })}
                                                        className={cn(
                                                            "rounded-2xl border px-4 py-3 text-left transition-colors",
                                                            isActive
                                                                ? "border-primary/50 bg-primary/15 text-white"
                                                                : "border-white/10 bg-white/5 text-white/75 hover:bg-white/10"
                                                        )}
                                                    >
                                                        <p className='text-[13px] md:text-[14px] font-semibold'>{option.label}</p>
                                                        <p className='text-[10px] md:text-[11px] text-white/50 mt-1 leading-relaxed'>{option.description}</p>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className='flex flex-col gap-4 mt-2'>
                                <div className='flex items-center gap-3'>
                                    <div className='w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center transition-colors duration-500'>
                                        <svg className="w-5 h-5 text-primary transition-colors duration-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.172-1.172a4 4 0 115.656 5.656L15 13" />
                                        </svg>
                                    </div>
                                    <div>
                                        <p className='text-[18px] md:text-[21px] font-medium'>Accent Theme</p>
                                        <p className='text-[11px] text-gray-400'>Personalize your "Main Character" vibe</p>
                                    </div>
                                </div>
                                <div className='grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3'>
                                    {themes.map((t) => {
                                        const isActive = currentTheme === t.id;
                                        return (
                                            <motion.button
                                                key={t.id}
                                                whileHover={{ scale: 1.02 }}
                                                whileTap={{ scale: 0.98 }}
                                                onClick={() => setTheme(t.id)}
                                                className={cn(
                                                    "p-4 rounded-2xl border-2 text-left group relative overflow-hidden transition-all duration-500 ease-in-out",
                                                    isActive 
                                                        ? "border-primary/50 bg-primary/20 backdrop-blur-md shadow-[0_8px_32px_0_rgba(var(--primary-rgb),0.3)]" 
                                                        : "border-white/10 bg-white/5 backdrop-blur-sm hover:border-white/20 hover:bg-white/10"
                                                )}
                                            >
                                                {isActive && (
                                                    <motion.div
                                                        layoutId="active-pill"
                                                        className="absolute inset-0 bg-primary/5 z-0"
                                                        transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                                    />
                                                )}
                                                <div className="relative z-10">
                                                    <div 
                                                        className="w-8 h-8 rounded-full mb-3 shadow-lg transition-transform duration-300 group-hover:scale-110" 
                                                        style={{ backgroundColor: t.color }}
                                                    />
                                                    <p className='font-bold text-sm mb-1'>{t.name}</p>
                                                    <p className='text-[10px] text-gray-400 leading-tight'>{t.description}</p>
                                                </div>
                                                
                                                <AnimatePresence>
                                                    {isActive && (
                                                        <motion.div 
                                                            initial={{ scale: 0, opacity: 0 }}
                                                            animate={{ scale: 1, opacity: 1 }}
                                                            exit={{ scale: 0, opacity: 0 }}
                                                            className="absolute top-2 right-2 z-20"
                                                        >
                                                            <div className="w-2 h-2 rounded-full bg-primary animate-ping" />
                                                            <div className="w-2 h-2 rounded-full bg-primary absolute top-0" />
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </motion.button>
                                        );
                                    })}
                                </div>
                            </div>
                            {/* ... rest of the settings ... */}

                                <div className='flex items-center w-[100%] justify-between'>

                                <div className='mr-4 w-full flex items-center'>
                                    <AmbientIcon className="w-14 h-14 mr-4 text-white" />
                                    <div>
                                        <p className='text-[18px] md:text-[21px] font-medium'>Ambient mode</p>
                                        <p className='text-[11px] md:text-[13px] text-[#bfc6d0]/60'>Consumes more internet</p>
                                    </div>
                                </div>
                                <SwitchSetting
                                    value={settings.ambilight}
                                    onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, ambilight: value } })}
                                />
                            </div>
                          <div className='flex items-center w-[100%] justify-between'>
                              <div className='mr-4 w-full'>
                                  <p className='text-[18px] md:text-[21px] font-medium'>Mute Audio</p>
                                <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'>Choose whether to mute the audio or not.</p>
                            </div>
                            <SwitchSetting
                                value={settings.audio}
                                onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings, audio: value } })                            }
                            />
                        </div>
                        <div className='flex flex-col w-[100%]'>
                            <p className='text-[18px] md:text-[21px] font-medium mb-2'>Choose How Video Loads</p>
                            <div className='flex items-center w-[100%] justify-between mb-3'>
                                <div className='mr-4 w-[100%] ml-4 md:ml-6 mx-auto'>
                                    <p className='text-[15px] md:text-[18px] font-medium'>1&#41; Idle</p>
                                    <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'>
                                        Video will be loaded after the page has loaded completely. (Recommended)
                                    </p>
                                </div>
                                <SwitchSetting
                                    value={settings.load === 'idle'}
                                    onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings,  load: value ? 'idle' : settings.load } })                            }
                                />
                            </div>
                            <div className='flex items-center w-[100%] justify-between mb-3'>
                                <div className='mr-4 w-[100%] ml-4 md:ml-6 mx-auto'>
                                    <p className='text-[15px] md:text-[18px] font-medium'>2&#41; Visible</p>
                                    <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'>
                                        Video will only start loading when it becomes visible on the screen.
                                    </p>
                                </div>
                                <SwitchSetting
                                    value={settings.load === 'visible'}
                                    onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings,  load: value ? 'visible' : settings.load } })                            }
                                />
                            </div>
                            <div className='flex items-center w-[100%] justify-between'>
                                <div className='mr-4 w-[100%] ml-4 md:ml-6 mx-auto'>
                                    <p className='text-[15px] md:text-[18px] font-medium'>3&#41; Eager</p>
                                    <p className='text-[11px] md:text-[13px] text-[#bfc6d0] lg:max-w-[55%] line-clamp-3'>
                                        Video will be loaded immediately.Consumes more Internet. (Advanced)
                                    </p>
                                </div>
                                <SwitchSetting
                                    value={settings.load === 'eager'}
                                    onValueChange={(value) => useSettings.setState({ settings: { ...useSettings.getState().settings,  load: value ? 'eager' : settings.load } })                            }
                                />
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}

export default SettingsPage
