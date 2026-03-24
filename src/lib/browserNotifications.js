"use client";

import { app } from '@/lib/firebase';

const FIREBASE_MESSAGING_SW_URL = '/firebase-messaging-sw.js';
const FIREBASE_MESSAGING_SW_SCOPE = '/firebase-push/';
const FIREBASE_VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '';

export function isSystemNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
}

export function getNotificationPermissionState() {
  if (!isSystemNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function registerMessagingServiceWorker() {
  if (!isSystemNotificationSupported()) return null;

  const existing = await navigator.serviceWorker.getRegistration(FIREBASE_MESSAGING_SW_SCOPE);
  if (existing) return existing;

  return navigator.serviceWorker.register(FIREBASE_MESSAGING_SW_URL, {
    scope: FIREBASE_MESSAGING_SW_SCOPE,
  });
}

async function getMessagingInstance() {
  if (typeof window === 'undefined') return null;

  const { isSupported, getMessaging } = await import('firebase/messaging');
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;

  return getMessaging(app);
}

export async function requestNotificationAccess(options = {}) {
  const { prompt = true } = options;

  if (!isSystemNotificationSupported()) {
    return {
      supported: false,
      permission: 'unsupported',
      token: null,
      registration: null,
    };
  }

  const registration = await registerMessagingServiceWorker().catch(() => null);
  let permission = Notification.permission;

  if (prompt && permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (!prompt && permission === 'default') {
    return {
      supported: true,
      permission,
      token: null,
      registration,
    };
  }

  if (permission !== 'granted') {
    return {
      supported: true,
      permission,
      token: null,
      registration,
    };
  }

  let token = null;

  try {
    if (FIREBASE_VAPID_KEY) {
      const messaging = await getMessagingInstance();
      if (messaging) {
        const { getToken } = await import('firebase/messaging');
        token = await getToken(messaging, {
          vapidKey: FIREBASE_VAPID_KEY,
          serviceWorkerRegistration: registration || undefined,
        });
      }
    }
  } catch (error) {
    console.warn('[Notifications] Unable to get FCM token:', error);
  }

  return {
    supported: true,
    permission,
    token,
    registration,
  };
}

export async function showSystemNotification(payload = {}) {
  if (getNotificationPermissionState() !== 'granted') return false;

  const registration = await registerMessagingServiceWorker().catch(() => null);
  const title = String(payload.title || 'Aniflix');
  const options = {
    body: String(payload.body || ''),
    icon: payload.icon || '/favicon.ico',
    badge: '/favicon.ico',
    tag: payload.tag || undefined,
    data: payload.data || {},
    renotify: Boolean(payload.tag),
  };

  if (registration?.showNotification) {
    await registration.showNotification(title, options);
    return true;
  }

  new Notification(title, options);
  return true;
}
