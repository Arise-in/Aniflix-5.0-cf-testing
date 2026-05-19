"use client";

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { requestNotificationAccess } from '@/lib/browserNotifications';
import { firestoreService } from '@/lib/firestoreService';

export function useFCMToken() {
  const { user, userProfile, refreshUserProfile } = useAuth();
  const [token, setToken] = useState(null);
  const [permission, setPermission] = useState('default');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermission(Notification.permission);
    }
  }, []);

  const requestPermissionAndToken = async () => {
    if (!user?.uid) return null;

    setLoading(true);
    try {
      const result = await requestNotificationAccess({ prompt: true });
      setPermission(result.permission);

      if (result.permission === 'granted' && result.token) {
        setToken(result.token);

        // Make sure token is saved to fcmTokens array in Firestore
        const currentTokens = Array.isArray(userProfile?.fcmTokens) ? userProfile.fcmTokens : [];
        if (!currentTokens.includes(result.token)) {
          await firestoreService.updateUserProfile(user.uid, {
            fcmTokens: [...currentTokens, result.token],
            notificationPreferences: {
              ...(userProfile?.notificationPreferences || {}),
              push: true,
              browserPermission: result.permission,
            }
          });
          await refreshUserProfile?.();
        }
        return result.token;
      }
      return null;
    } catch (error) {
      console.error('Error requesting FCM token:', error);
      return null;
    } finally {
      setLoading(false);
    }
  };

  return {
    token,
    permission,
    loading,
    requestPermissionAndToken,
  };
}
