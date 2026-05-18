"use client";

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/AuthContext';
import {
  getNotificationPermissionState,
  isSystemNotificationSupported,
  requestNotificationAccess,
} from '@/lib/browserNotifications';
import { firestoreService } from '@/lib/firestoreService';

const STORAGE_KEY = 'aniflix:notifications-prompt-dismissed-at';
const PROMPT_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

export default function NotificationPermissionPrompt() {
  const { user, userProfile, refreshUserProfile } = useAuth();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [permission, setPermission] = useState('default');

  const pushEnabled = useMemo(
    () => userProfile?.notificationPreferences?.push !== false,
    [userProfile?.notificationPreferences?.push],
  );

  useEffect(() => {
    if (!isSystemNotificationSupported()) {
      setPermission('unsupported');
      return;
    }

    setPermission(getNotificationPermissionState());
  }, []);

  useEffect(() => {
    if (!user?.uid || !pushEnabled) {
      setVisible(false);
      return;
    }

    if (!isSystemNotificationSupported()) return;
    if (permission === 'granted' || permission === 'denied') return;

    try {
      const lastDismissed = Number(localStorage.getItem(STORAGE_KEY) || '0');
      if (lastDismissed && Date.now() - lastDismissed < PROMPT_COOLDOWN_MS) return;
    } catch {
      // Ignore storage failures.
    }

    const timer = window.setTimeout(() => {
      setVisible(true);
    }, 3200);

    return () => window.clearTimeout(timer);
  }, [permission, pushEnabled, user?.uid]);

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures.
    }
    setVisible(false);
  };

  const updatePreferences = async (patch) => {
    if (!user?.uid) return;

    await firestoreService.updateUserProfile(user.uid, {
      notificationPreferences: {
        ...(userProfile?.notificationPreferences || {}),
        ...patch,
      },
    });
    await refreshUserProfile?.();
  };

  const enableNotifications = async () => {
    if (!user?.uid) return;

    setBusy(true);

    try {
      const result = await requestNotificationAccess({ prompt: true });
      setPermission(result.permission);

      if (result.permission === 'granted') {
        const updateData = {
          push: true,
          browserPermission: result.permission,
        };

        if (result.token) {
          const currentTokens = Array.isArray(userProfile?.fcmTokens) ? userProfile.fcmTokens : [];
          if (!currentTokens.includes(result.token)) {
            updateData.fcmTokens = [...currentTokens, result.token];
          }
        }

        await updatePreferences(updateData);
        toast.success('Notifications enabled for friend shares and requests');
        dismiss();
        return;
      }

      if (result.permission === 'denied') {
        await updatePreferences({
          push: false,
          browserPermission: result.permission,
        });
        toast.error('Notifications are blocked in your browser settings');
        dismiss();
        return;
      }

      toast.message('Notification permission was not changed');
    } catch (error) {
      toast.error(error?.message || 'Unable to enable notifications');
    } finally {
      setBusy(false);
    }
  };

  if (!visible || !user?.uid || permission === 'granted' || !pushEnabled) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="fixed inset-x-4 bottom-4 z-[120] mx-auto w-auto max-w-[420px] sm:left-auto sm:right-5 sm:mx-0"
      >
        <div className="overflow-hidden rounded-[28px] border border-white/10 bg-[#09090d]/95 p-4 shadow-[0_30px_90px_rgba(0,0,0,0.55)] backdrop-blur-2xl">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(239,68,68,0.18),transparent_42%),radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.08),transparent_38%)]" />

          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] border border-primary/20 bg-primary/10 text-primary">
                <BellRing className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/80">
                  <Sparkles className="h-3.5 w-3.5" />
                  Alerts
                </div>
                <p className="mt-1 text-base font-semibold text-white">
                  Turn on friend notifications
                </p>
                <p className="mt-1 text-sm leading-6 text-white/60">
                  Get share, friend request, and social updates inside the app and in your system tray.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={dismiss}
              className="rounded-full p-2 text-white/35 transition hover:bg-white/5 hover:text-white/70"
              aria-label="Dismiss notification prompt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex flex-1 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white/70 transition hover:bg-white/[0.08] hover:text-white"
            >
              Maybe later
            </button>
            <button
              type="button"
              onClick={enableNotifications}
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? 'Enabling...' : 'Enable now'}
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
