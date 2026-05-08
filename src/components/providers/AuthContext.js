"use client";
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, authReady, db, firebaseEnvStatus, googleProvider } from '@/lib/firebase';
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';
import { normalizeUserProfile, getRolePermissions, normalizeRole, hasAtLeastRole } from '@/lib/rbac';
import { finalizeSignupEconomy, getClientFingerprint, readGuestWallet } from '@/lib/economyService';
import { useEconomyStore } from '@/lib/store';

const AuthContext = createContext({
  user: null,
  userProfile: null,
  accountStatus: { blocked: false, reason: null },
  permissions: {},
  loading: true,
  redirectChecked: false,
  signInWithEmail: async () => ({ success: false, error: 'Not initialized' }),
  signUpWithEmail: async () => ({ success: false, error: 'Not initialized' }),
    signInWithGoogle: async () => ({ success: false, error: 'Not initialized' }),
    signOut: async () => ({ success: false, error: 'Not initialized' }),
    updateUserProfile: async () => ({ success: false, error: 'Not initialized' }),
    fetchUserProfile: async () => null,
    refreshUserProfile: async () => null,
  });

function isStandaloneApp() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone ||
    document.referrer.includes('android-app://')
  );
}

function isMobileOrSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const vendor = navigator.vendor || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isSafari = /Safari/i.test(ua) && /Apple/i.test(vendor) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIOS || isAndroid || isSafari;
}

function shouldFallbackToRedirect(error) {
  return [
    'auth/popup-closed-by-user',
    'auth/popup-blocked',
    'auth/cancelled-popup-request',
    'auth/operation-not-supported-in-this-environment',
    'auth/web-storage-unsupported',
    'auth/unauthorized-domain',
  ].includes(error?.code);
}

function buildProfileRepairPayload(rawProfile = {}, normalized = {}) {
  const payload = {};
  const rawRole = String(rawProfile.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  const defaultDailyTasks = normalized.wallet?.dailyTasks || normalized.economy?.dailyTasks || { dateKey: null, tasks: {} };
  const defaultUnlimitedUntil = normalized.wallet?.unlimitedUntil || normalized.economy?.unlimitedUntil || null;
  const canonicalReferralId = normalized.referralId || normalized.shortId || normalized.customId || null;
  const roleNeedsRepair = !rawProfile.role || rawRole !== normalized.role;

  if (roleNeedsRepair) {
    payload.role = normalized.role;
  }

  if (roleNeedsRepair || !rawProfile.permissions) {
    payload.permissions = normalized.permissions;
  }

  if (rawProfile.isVerified === undefined) payload.isVerified = normalized.isVerified;
  if (rawProfile.isBanned === undefined) payload.isBanned = normalized.isBanned;
  if (rawProfile.isSuspended === undefined) payload.isSuspended = normalized.isSuspended;
  if (rawProfile.points === undefined) payload.points = normalized.points;
  if (rawProfile.tokens === undefined) payload.tokens = normalized.tokens;
  if (rawProfile.referralId === undefined) payload.referralId = canonicalReferralId;
  if (rawProfile.referralLink === undefined) payload.referralLink = normalized.referralLink || null;
  if (rawProfile.notificationPreferences === undefined) {
    payload.notificationPreferences = normalized.notificationPreferences;
  }
  if (rawProfile.crewId === undefined && normalized.crewId !== null) {
    payload.crewId = normalized.crewId;
  }

  if (
    rawProfile.stats?.points === undefined ||
    rawProfile.stats?.totalWatchTimeSeconds === undefined
  ) {
    payload.stats = {
      ...(normalized.stats || {}),
      points: normalized.points,
      totalWatchTimeSeconds: normalized.stats?.totalWatchTimeSeconds || 0,
    };
  }

  if (
    rawProfile.wallet?.points === undefined ||
    rawProfile.wallet?.dailyTasks === undefined ||
    rawProfile.wallet?.unlimitedUntil === undefined
  ) {
    payload.wallet = {
      ...(normalized.wallet || {}),
      points: normalized.points,
      unlimitedUntil: defaultUnlimitedUntil,
      dailyTasks: defaultDailyTasks,
    };
  }

  if (
    rawProfile.economy?.points === undefined ||
    rawProfile.economy?.dailyTasks === undefined ||
    rawProfile.economy?.unlimitedUntil === undefined ||
    rawProfile.economy?.referralId === undefined ||
    rawProfile.economy?.referralLink === undefined
  ) {
    payload.economy = {
      ...(normalized.economy || {}),
      points: normalized.points,
      unlimitedUntil: defaultUnlimitedUntil,
      dailyTasks: defaultDailyTasks,
      referralId: canonicalReferralId,
      referralLink: normalized.referralLink || null,
    };
  }

  return payload;
}


export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('arise:auth:user');
        return saved ? JSON.parse(saved) : null;
      } catch { return null; }
    }
    return null;
  });
  const [userProfile, setUserProfile] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('arise:auth:profile');
        return saved ? JSON.parse(saved) : null;
      } catch { return null; }
    }
    return null;
  });
  const [accountStatus, setAccountStatus] = useState({ blocked: false, reason: null });
  const [loading, setLoading] = useState(true);
  const [redirectChecked, setRedirectChecked] = useState(false);

  const applyUserProfile = useCallback((profileData) => {
    const normalized = normalizeUserProfile(profileData || {});
    setUserProfile(normalized);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('arise:auth:profile', JSON.stringify(normalized));
      } catch { }
    }
    useEconomyStore.getState().setWallet(normalized.wallet || normalized.economy || null);
    const role = normalizeRole(normalized.role);
    const privileged = hasAtLeastRole(role, 'admin');
    const blocked = Boolean((normalized.isBanned || normalized.isSuspended) && !privileged);

    setAccountStatus({
      blocked,
      reason: normalized.isBanned
        ? 'This account is banned.'
        : normalized.isSuspended
          ? 'This account is suspended.'
          : null,
    });

    return normalized;
  }, []);

  const createUserProfile = useCallback(async (uid, data) => {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      const shortId = firestoreService.generateShortId();
      const initialPoints = Number(data.points ?? data.tokens ?? data.stats?.points ?? 0);
      const canonicalRole = normalizeRole(data.role);
      const canonicalPermissions =
        data.permissions && Object.keys(data.permissions).length > 0
          ? data.permissions
          : getRolePermissions(canonicalRole);
      // Default username to shortId if not provided, or clean the display name
      const baseUsername = (data.username || data.displayName || 'user').toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
      const username = baseUsername || `user_${shortId}`;
      const customId = `ARISE-${shortId.toUpperCase()}`;
      const referralId = data.referralId || shortId;
      const referralLink = data.referralLink || (typeof window !== 'undefined' ? `${window.location.origin}/auth/login?ref=${referralId}` : null);

      await setDoc(userRef, {
        username: username,
        name: data.name || data.displayName || 'User',
        shortId: shortId,
        customId: customId,
        referralId,
        referralLink,
        avatarURL: data.photoURL || null,
        email: data.email || null,
        phone: data.phoneNumber || null,
        role: canonicalRole,
        isVerified: data.isVerified || false,
        isBanned: data.isBanned || false,
        isSuspended: data.isSuspended || false,
        points: initialPoints,
        tokens: initialPoints,
        crewId: data.crewId || null,
        permissions: canonicalPermissions,
        notificationPreferences: data.notificationPreferences || {
          inApp: true,
          push: true,
          email: false,
        },
        visibility: data.visibility || {
          profile: 'public',
          comments: 'public',
          watchlist: 'private',
        },
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        wallet: {
          points: initialPoints,
          unlimitedUntil: null,
          dailyTasks: { dateKey: null, tasks: {} },
          signupRewardAppliedAt: null,
          signupRewardAmount: 0,
          signupRewardType: null,
        },
        economy: {
          points: initialPoints,
          unlimitedUntil: null,
          dailyTasks: { dateKey: null, tasks: {} },
          signupRewardAppliedAt: null,
          signupRewardAmount: 0,
          signupRewardType: null,
          referralId,
          referralLink,
        },
        stats: {
          watchCount: 0,
          commentCount: 0,
          likesReceived: 0,
          totalWatchTimeSeconds: 0,
          episodesWatched: 0,
          completedCount: 0,
          watchingCount: 0,
          plannedCount: 0,
          droppedCount: 0,
          referralCount: 0,
          points: initialPoints
        },
        referrals: [],
        referredBy: data.referredBy || null
      });
    }
    
    const updatedSnap = await getDoc(userRef);
    return updatedSnap.data();
  }, []);


  const fetchUserProfile = useCallback(async (uid) => {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const rawData = userSnap.data() || {};
      const data = normalizeUserProfile(rawData, uid);
      const repairPayload = buildProfileRepairPayload(rawData, data);
      if (Object.keys(repairPayload).length > 0) {
        await setDoc(userRef, {
          ...repairPayload,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }
      if (!data.joinedAt) {
        await setDoc(userRef, { joinedAt: serverTimestamp() }, { merge: true });
        const updatedSnap = await getDoc(userRef);
        const updatedData = normalizeUserProfile(updatedSnap.data(), uid);
        applyUserProfile(updatedData);
        return updatedData;
      }
      applyUserProfile(data);
      return data;
    }
    return null;
  }, [applyUserProfile]);

  const handleGooglePostSignIn = useCallback(async (firebaseUser, referralCode = null) => {
    try {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);
      const isNewUser = !userSnap.exists();
      
      const profileRecord = await createUserProfile(firebaseUser.uid, {
        username: firebaseUser.displayName,
        email: firebaseUser.email,
        photoURL: firebaseUser.photoURL,
        displayName: firebaseUser.displayName,
        referredBy: isNewUser ? referralCode : userSnap.data()?.referredBy
      });
      
      if (isNewUser) {
        const fingerprint = getClientFingerprint();
        const economyResult = await finalizeSignupEconomy({
          uid: firebaseUser.uid,
          referralCode,
          profile: {
            username: firebaseUser.displayName,
            avatarURL: firebaseUser.photoURL,
            email: firebaseUser.email,
            referralId: profileRecord?.referralId || profileRecord?.shortId || profileRecord?.customId || null,
            referralLink: profileRecord?.referralLink || null,
          },
          source: 'google',
          fingerprint,
          deviceId: fingerprint.deviceId,
        });

        await firestoreService.trackUserActivity(firebaseUser.uid, 'signup', {
          method: 'google',
          referralApplied: economyResult.referralApplied,
          referredBy: economyResult.referrerUid || null,
          rewardAmount: economyResult.rewardAmount,
          blockedReferral: economyResult.blockedReferral,
        });
      } else {
        await firestoreService.trackUserActivity(firebaseUser.uid, 'login', {
          method: 'google'
        });
      }
      
      await fetchUserProfile(firebaseUser.uid);
      return { success: true, user: firebaseUser };
    } catch (error) {
      console.error("Error in handleGooglePostSignIn:", error);
      return { success: false, error: error.message };
    }
  }, [createUserProfile, fetchUserProfile]);

  useEffect(() => {
    let unsubscribe = null;
    let cancelled = false;

    const hydrateRedirectResult = async () => {
      try {
        await authReady;
        const result = await getRedirectResult(auth);
        if (result?.user) {
          const referralCode = typeof window !== 'undefined' ? localStorage.getItem('pendingReferralCode') : null;
          await handleGooglePostSignIn(result.user, referralCode);
          if (typeof window !== 'undefined') {
            localStorage.removeItem('pendingReferralCode');
            localStorage.removeItem('referralCode');
            sessionStorage.removeItem('pendingGoogleRedirect');
          }
        }
      } catch (error) {
        if (error?.code !== 'auth/no-auth-event') {
          console.error('[Auth] Redirect sign-in error:', error);
          if (typeof window !== 'undefined') {
            sessionStorage.removeItem('pendingGoogleRedirect');
          }
        }
      } finally {
        if (!cancelled) setRedirectChecked(true);
      }
    };

    (async () => {
      if (firebaseEnvStatus.missing.length > 0) {
        console.error('[Auth] Firebase auth cannot start because config is incomplete:', firebaseEnvStatus.missing);
      }
      await hydrateRedirectResult();
      await authReady;
      if (cancelled) return;
      unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        try {
      if (firebaseUser) {
        setUser(firebaseUser);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('arise:auth:user', JSON.stringify({
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName,
              photoURL: firebaseUser.photoURL,
              emailVerified: firebaseUser.emailVerified,
            }));
          } catch { }
        }
        const profile = await fetchUserProfile(firebaseUser.uid);
        if (profile?.isBanned || profile?.isSuspended) {
          // Keep the signed-in user available for admins, but block the app for normal users.
          setAccountStatus((current) => current);
        }
            
            // Auto-delete old notifications (15 days)
            try {
              await firestoreService.deleteOldNotifications(firebaseUser.uid, 15);
            } catch (cleanupError) {
              console.warn("Could not clean old notifications:", cleanupError.message);
            }
            
            if (typeof window !== 'undefined') {
              const hasToastShown = sessionStorage.getItem('toastShown');
              if (!hasToastShown) {
                toast.success(`Welcome Back, ${firebaseUser.displayName || 'User'}!`);
                sessionStorage.setItem('toastShown', 'true');
              }
            }
          } else {
            setUser(null);
            setUserProfile(null);
            if (typeof window !== 'undefined') {
              localStorage.removeItem('arise:auth:user');
              localStorage.removeItem('arise:auth:profile');
            }
            setAccountStatus({ blocked: false, reason: null });
            useEconomyStore.getState().resetWatchSession();
            useEconomyStore.getState().setWallet(readGuestWallet());
          }
        } catch (error) {
          console.error("Auth state change error:", error);
        } finally {
          if (!cancelled) setLoading(false);
        }
      });
    })();

    return () => {
      cancelled = true;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [fetchUserProfile, handleGooglePostSignIn]);

  useEffect(() => {
    if (!user?.uid) return undefined;

    const userRef = doc(db, 'users', user.uid);
    const unsubscribe = onSnapshot(userRef, (snapshot) => {
      if (!snapshot.exists()) return;
      const normalized = normalizeUserProfile(snapshot.data(), user.uid);
      setUserProfile(normalized);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('arise:auth:profile', JSON.stringify(normalized));
        } catch { }
      }
      const role = normalizeRole(normalized.role);
      const privileged = hasAtLeastRole(role, 'admin');
      const blocked = Boolean((normalized.isBanned || normalized.isSuspended) && !privileged);

      setAccountStatus({
        blocked,
        reason: normalized.isBanned
          ? 'This account is banned.'
          : normalized.isSuspended
            ? 'This account is suspended.'
            : null,
      });
    });

    return () => unsubscribe();
  }, [user?.uid]);

  // Token refresh interval to prevent session expiry (24h issue)
  useEffect(() => {
    if (!user) return undefined;
    
    // Refresh token every 50 minutes
    const interval = setInterval(async () => {
      try {
        await user.getIdToken(true);
        console.log("[Auth] Background token refresh successful");
      } catch (e) {
        console.warn("[Auth] Background token refresh failed:", e.message);
      }
    }, 50 * 60 * 1000);
    
    return () => clearInterval(interval);
  }, [user]);

  const signInWithEmail = async (email, password) => {
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      await fetchUserProfile(result.user.uid);
      return { success: true, user: result.user };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const signUpWithEmail = async (email, password, username, name, referralCode = null) => {
    try {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(result.user, { displayName: name || username });
      
      const profileData = {
        username: username.toLowerCase().replace(/\s+/g, '_'),
        name: name || username,
        email,
        referredBy: referralCode
      };
      
      const profileRecord = await createUserProfile(result.user.uid, profileData);
      
      const fingerprint = getClientFingerprint();
      const economyResult = await finalizeSignupEconomy({
        uid: result.user.uid,
        referralCode: referralCode && referralCode !== result.user.uid ? referralCode : null,
        profile: {
          username,
          email,
          referralId: profileRecord?.referralId || profileRecord?.shortId || profileRecord?.customId || null,
          referralLink: profileRecord?.referralLink || null,
        },
        source: 'email',
        fingerprint,
        deviceId: fingerprint.deviceId,
      });

      await firestoreService.trackUserActivity(result.user.uid, 'signup', {
        method: 'email',
        referralApplied: economyResult.referralApplied,
        referredBy: economyResult.referrerUid || null,
        rewardAmount: economyResult.rewardAmount,
        blockedReferral: economyResult.blockedReferral,
      });
      
      await fetchUserProfile(result.user.uid);
      return { success: true, user: result.user };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const signInWithGoogle = async (referralCode = null) => {
    try {
      await authReady;
      if (firebaseEnvStatus.missing.length > 0) {
        return {
          success: false,
          error: `Firebase is missing: ${firebaseEnvStatus.missing.join(', ')}`,
        };
      }
      // Store referral code for redirect flow
      if (referralCode && typeof window !== 'undefined') {
        localStorage.setItem('pendingReferralCode', referralCode);
      }

      if (isStandaloneApp()) {
        if (typeof window !== 'undefined') sessionStorage.setItem('pendingGoogleRedirect', '1');
        await signInWithRedirect(auth, googleProvider);
        return { success: true, redirected: true };
      }

      const result = await signInWithPopup(auth, googleProvider);
      return await handleGooglePostSignIn(result.user, referralCode);
    } catch (error) {
      console.error("Google Sign-In error:", error);
      if (shouldFallbackToRedirect(error) || isMobileOrSafari()) {
        try {
          toast.info('Opening Google sign-in...');
          if (typeof window !== 'undefined') sessionStorage.setItem('pendingGoogleRedirect', '1');
          await signInWithRedirect(auth, googleProvider);
          return { success: true, redirected: true };
        } catch (redirectError) {
          console.error('[Auth] Google redirect fallback failed:', redirectError);
          return { success: false, error: redirectError?.message || 'Google sign-in failed' };
        }
      }
      return { success: false, error: error.message };
    }
  };

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('toastShown');
        sessionStorage.removeItem('pendingGoogleRedirect');
      }
      setUser(null);
      setUserProfile(null);
      setAccountStatus({ blocked: false, reason: null });
      useEconomyStore.getState().resetWatchSession();
      useEconomyStore.getState().setWallet(readGuestWallet());
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const updateUserProfile = async (data) => {
    if (!user) return { success: false, error: 'Not authenticated' };
    
    try {
      const currentRole = normalizeRole(userProfile?.role);
      const canEditAllUserData = hasAtLeastRole(currentRole, 'editor');
      const sanitized = { ...data };

      delete sanitized.role;
      delete sanitized.permissions;
      delete sanitized.isVerified;
      delete sanitized.isBanned;
      delete sanitized.isSuspended;
      delete sanitized.points;
      delete sanitized.tokens;
      delete sanitized.crewId;
      delete sanitized.createdAt;
      delete sanitized.updatedAt;

      if (!canEditAllUserData) {
        delete sanitized.visibility;
        delete sanitized.notificationPreferences;
      }

      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      await fetchUserProfile(user.uid);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const refreshUserProfile = async () => {
    if (!user?.uid) return null;
    return fetchUserProfile(user.uid);
  };

  const value = {
    user,
    userProfile,
    accountStatus,
    permissions: userProfile?.permissions || {},
    loading,
    redirectChecked,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signOut,
    updateUserProfile,
    fetchUserProfile,
    refreshUserProfile,
  };

  if (accountStatus.blocked && !hasAtLeastRole(userProfile?.role, 'admin')) {
    return (
      <AuthContext.Provider value={value}>
        <div className="min-h-screen flex items-center justify-center bg-[#050505] px-4">
          <div className="w-full max-w-md rounded-[28px] border border-white/10 bg-white/5 p-6 text-center shadow-2xl backdrop-blur-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/15 text-red-200">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-8 w-8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 17h.01" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white">Account restricted</h2>
            <p className="mt-2 text-sm text-white/60">{accountStatus.reason || 'Your account cannot access the app right now.'}</p>
            <div className="mt-4 flex justify-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/70">
                <span className="h-2 w-2 rounded-full bg-red-400" />
                {normalizeRole(userProfile?.role).replace('_', ' ')}
              </div>
            </div>
            <button
              onClick={signOut}
              className="mt-6 inline-flex items-center justify-center rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:scale-[1.01]"
            >
              Sign out
            </button>
          </div>
        </div>
      </AuthContext.Provider>
    );
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
