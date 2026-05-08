"use client";

import { useEffect, useMemo, useRef } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { requestNotificationAccess, showSystemNotification } from '@/lib/browserNotifications';
import { buildWatchUrl, normalizeWatchType } from '@/utils/watchUrl';

function buildNotificationLink(notification) {
  const data = notification?.data || {};

  if (data.link) return data.link;

  if (data.animeId) {
    if (data.episodeNumber) {
      const type = normalizeWatchType(data.subdub || data.type || 'sub');
      return buildWatchUrl({
        animeId: data.animeId,
        episodeNumber: data.episodeNumber,
        type,
        server: type === 'hindi' ? (data.server || data.host) : null,
        episodeId: data.episodeId || null,
      });
    }

    return `/anime/info/${data.animeId}`;
  }

  if (
    notification?.type === 'friend_request' ||
    notification?.type === 'friend_request_accepted' ||
    notification?.type === 'referral_joined'
  ) {
    return data.fromUsername || notification?.fromUsername
      ? `/profile/${encodeURIComponent(String(data.fromUsername || notification.fromUsername).toLowerCase())}`
      : '/user/notifications';
  }

  return '/user/notifications';
}

function buildNotificationPresentation(notification) {
  const data = notification?.data || {};
  const senderName =
    data.senderName ||
    data.fromUsername ||
    notification?.fromUsername ||
    'Aniflix';
  const title =
    notification?.title ||
    (notification?.type === 'friend_request'
      ? `${senderName} sent a friend request`
      : notification?.type === 'friend_request_accepted'
        ? `${senderName} accepted your request`
        : notification?.type === 'referral_joined'
          ? `${senderName} joined with your link`
          : `${senderName} sent you something`);
  const body =
    notification?.message ||
    data.note ||
    (data.animeTitle
      ? `${senderName} shared ${data.animeTitle}${data.episodeNumber ? ` EP ${data.episodeNumber}` : ''}.`
      : 'Open Aniflix to see the latest update.');

  return {
    title,
    body,
    icon:
      data.senderAvatar ||
      data.fromAvatarURL ||
      notification?.fromAvatarURL ||
      '/favicon.ico',
    senderName,
    link: buildNotificationLink(notification),
  };
}

function canAutoMarkRead(notification) {
  return notification?.type !== 'friend_request';
}

function NotificationToast({ presentation, onOpen, onDismiss }) {
  return (
    <div className="w-[min(92vw,380px)] overflow-hidden rounded-[26px] border border-white/10 bg-[#09090d]/95 p-3 shadow-[0_26px_80px_rgba(0,0,0,0.55)] backdrop-blur-2xl">
      <div className="flex items-start gap-3">
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[18px] border border-white/10 bg-white/5">
          <Image
            src={presentation.icon}
            alt={presentation.senderName}
            fill
            unoptimized
            className="object-cover"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex rounded-full border border-primary/30 bg-primary/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
              Social Alert
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-white/30">
              Aniflix
            </span>
          </div>

          <p className="mt-2 text-sm font-semibold leading-5 text-white">
            {presentation.title}
          </p>
          <p className="mt-1 text-xs leading-5 text-white/60">
            {presentation.body}
          </p>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={onOpen}
              className="inline-flex items-center justify-center rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-black transition hover:bg-white/90"
            >
              Open
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center justify-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/65 transition hover:bg-white/[0.08] hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PushNotificationsBridge() {
  const router = useRouter();
  const { user, userProfile, refreshUserProfile } = useAuth();
  const seenIdsRef = useRef(new Set());
  const bootstrappedRef = useRef(false);
  const notificationPreferences = useMemo(
    () => ({ ...(userProfile?.notificationPreferences || {}) }),
    [userProfile?.notificationPreferences],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return undefined;

    const handleServiceWorkerMessage = (event) => {
      const data = event?.data || {};
      if (data.type !== 'aniflix-notification-click' || !data.link) return;
      router.push(data.link);
    };

    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
    };
  }, [router]);

  useEffect(() => {
    if (!user?.uid) {
      seenIdsRef.current = new Set();
      bootstrappedRef.current = false;
      return undefined;
    }

    const syncPermissionState = async () => {
      // Avoid syncing if we already have a recent sync or if push is explicitly disabled
      if (notificationPreferences.push === false) return;

      const result = await requestNotificationAccess({ prompt: false }).catch(() => null);
      if (!result?.supported || result.permission !== 'granted') return;

      const existingToken = notificationPreferences.fcmToken;
      const shouldSync =
        notificationPreferences.browserPermission !== result.permission ||
        (result.token && result.token !== existingToken);

      if (!shouldSync) return;

      const nextPreferences = {
        ...notificationPreferences,
        push: true,
        browserPermission: result.permission,
        fcmToken: result.token || existingToken || null,
        lastTokenSync: Date.now(),
      };

      try {
        const userRef = doc(db, 'users', user.uid);
        await updateDoc(userRef, {
          notificationPreferences: nextPreferences,
          updatedAt: serverTimestamp(),
        });
        // We don't need to refreshUserProfile here as onSnapshot will pick it up
      } catch (error) {
        console.warn("[Notifications] Failed to sync FCM token:", error.message);
      }
    };

    // Delay sync slightly to avoid competing with auth initialization
    const timer = setTimeout(() => {
      syncPermissionState().catch(() => {});
    }, 3000);
    
    return () => clearTimeout(timer);
  }, [
    user?.uid,
    notificationPreferences,
  ]);

  useEffect(() => {
    if (!user?.uid) return undefined;

    seenIdsRef.current = new Set();
    bootstrappedRef.current = false;

    const unsubscribe = firestoreService.subscribeToNotifications(
      user.uid,
      (notifications, changes = []) => {
        if (!bootstrappedRef.current) {
          notifications.forEach((notification) => seenIdsRef.current.add(notification.id));
          bootstrappedRef.current = true;
          return;
        }

        changes.forEach((change) => {
          if (change.type !== 'added') return;

          const notification = { id: change.doc.id, ...change.doc.data() };
          if (seenIdsRef.current.has(notification.id)) return;
          seenIdsRef.current.add(notification.id);

          const presentation = buildNotificationPresentation(notification);
          const toastId = `notification:${notification.id}`;
          
          const openLink = () => {
            if (canAutoMarkRead(notification)) {
              firestoreService.markNotificationAsRead(user.uid, notification.id).catch(() => {});
            }
            toast.dismiss(toastId);
            router.push(presentation.link);
          };
          
          const dismissToast = () => {
            if (canAutoMarkRead(notification)) {
              firestoreService.markNotificationAsRead(user.uid, notification.id).catch(() => {});
            }
            toast.dismiss(toastId);
          };

          const showInApp = userProfile?.notificationPreferences?.inApp !== false;
          const showPush = userProfile?.notificationPreferences?.push !== false;

          if (showInApp) {
            toast.custom(
              () => (
                <NotificationToast
                  presentation={presentation}
                  onOpen={openLink}
                  onDismiss={dismissToast}
                />
              ),
              {
                id: toastId,
                duration: 7000,
              },
            );
          }

          // Also show system notification if enabled and tab is not focused (or always if forced)
          if (showPush && (document.visibilityState !== 'visible' || notification.type === 'message')) {
            showSystemNotification({
              title: presentation.title,
              body: presentation.body,
              icon: presentation.icon,
              tag: toastId,
              data: {
                link: presentation.link,
                notificationId: notification.id,
              },
            }).catch(() => {});
          }
        });
      },
      30,
    );

    return () => unsubscribe();
  }, [
    router,
    user?.uid,
    userProfile?.notificationPreferences?.inApp,
    userProfile?.notificationPreferences?.push,
  ]);

  return null;
}
