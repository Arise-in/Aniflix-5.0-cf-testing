"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  updateProfile, GoogleAuthProvider,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc, serverTimestamp, updateDoc, runTransaction } from 'firebase/firestore';
import { auth, authReady, db, firebaseEnvStatus, googleProvider } from '@/lib/firebase';
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';
import { normalizeUserProfile, getRolePermissions, normalizeRole, hasAtLeastRole } from '@/lib/rbac';
import { finalizeSignupEconomy, getClientFingerprint, isUnlimitedActive, readGuestWallet } from '@/lib/economyService';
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

function shouldRestoreExpiredUnlimited(profile = {}) {
  const until = profile.wallet?.unlimitedUntil ?? profile.economy?.unlimitedUntil ?? profile.unlimitedUntil ?? null;
  const previousTokens = Number(profile.wallet?.previousTokens ?? profile.economy?.previousTokens);
  if (!Number.isFinite(previousTokens)) return false;
  if (!until || isUnlimitedActive(until)) return false;
  const currentPoints = Number(profile.points ?? profile.tokens ?? profile.wallet?.points ?? profile.economy?.points ?? 0);
  return currentPoints !== previousTokens || profile.wallet?.blockReason || profile.economy?.blockReason;
}

function buildExpiredUnlimitedRestorePayload(normalized = {}) {
  const restoredPoints = Number(normalized.wallet?.previousTokens ?? normalized.economy?.previousTokens ?? normalized.points ?? 0);
  const restoredAt = serverTimestamp();
  return {
    points: restoredPoints,
    tokens: restoredPoints,
    stats: {
      ...(normalized.stats || {}),
      points: restoredPoints,
    },
    wallet: {
      ...(normalized.wallet || {}),
      points: restoredPoints,
      unlimitedUntil: null,
      blockReason: null,
      restoredUnlimitedAt: restoredAt,
    },
    economy: {
      ...(normalized.economy || {}),
      points: restoredPoints,
      unlimitedUntil: null,
      blockReason: null,
      restoredUnlimitedAt: restoredAt,
    },
    updatedAt: restoredAt,
  };
}


export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [googleAccessToken, setGoogleAccessTokenState] = useState(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('arise:auth:googleAccessToken');
      if (stored) {
        setGoogleAccessTokenState(stored);
      }
    }
  }, []);

  const [accountStatus, setAccountStatus] = useState({ blocked: false, reason: null });
  const [loading, setLoading] = useState(true);
  const [initializing, setInitializing] = useState(true);
  const [redirectChecked, setRedirectChecked] = useState(false);

  // Use a ref to track the current unsubscribe function for the profile snapshot
  const profileUnsubscribeRef = useRef(null);

  const applyUserProfile = useCallback((profileData) => {
    if (!profileData) return null;
    
    const normalized = normalizeUserProfile(profileData);
    setUserProfile(normalized);
    
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('arise:auth:profile', JSON.stringify(normalized));
      } catch { }
    }
    
    useEconomyStore.getState().setWallet(normalized.wallet || normalized.economy || null);

    if (normalized.uid && shouldRestoreExpiredUnlimited(profileData)) {
      setDoc(doc(db, 'users', normalized.uid), buildExpiredUnlimitedRestorePayload(normalized), { merge: true }).catch(() => {});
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

    return normalized;
  }, []);

  const createUserProfile = useCallback(async (uid, data) => {
    const userRef = doc(db, 'users', uid);
    
    // Use a transaction to ensure we don't overwrite existing data
    return await runTransaction(db, async (transaction) => {
      const userSnap = await transaction.get(userRef);
      
      if (userSnap.exists()) {
        return userSnap.data();
      }

      const shortId = firestoreService.generateShortId();
      const initialPoints = Number(data.points ?? data.tokens ?? data.stats?.points ?? 0);
      const canonicalRole = normalizeRole(data.role);
      const canonicalPermissions =
        data.permissions && Object.keys(data.permissions).length > 0
          ? data.permissions
          : getRolePermissions(canonicalRole);
          
      const baseUsername = (data.username || data.displayName || 'user')
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, '');
      const username = baseUsername || `user_${shortId}`;
      const customId = `ARISE-${shortId.toUpperCase()}`;
      const referralId = data.referralId || shortId;
      const referralLink = data.referralLink || (typeof window !== 'undefined' ? `${window.location.origin}/auth/login?ref=${referralId}` : null);

      const newProfile = {
        uid,
        username,
        name: data.name || data.displayName || 'User',
        shortId,
        customId,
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
      };

      transaction.set(userRef, newProfile);
      return newProfile;
    });
  }, []);

  const fetchUserProfile = useCallback(async (uid) => {
    if (!uid) return null;
    
    try {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDoc(userRef);
      
      if (userSnap.exists()) {
        const rawData = userSnap.data();
        const normalized = normalizeUserProfile(rawData, uid);
        
        // Only "repair" missing critical non-sensitive fields
        const repairs = {};
        if (!rawData.joinedAt && !rawData.createdAt) {
          repairs.joinedAt = serverTimestamp();
        }
        if (!rawData.shortId) {
          repairs.shortId = firestoreService.generateShortId();
        }
        
        if (Object.keys(repairs).length > 0) {
          await updateDoc(userRef, { ...repairs, updatedAt: serverTimestamp() });
        }
        
        applyUserProfile(normalized);
        return normalized;
      }
    } catch (error) {
      console.error("[Auth] Error fetching user profile:", error);
    }
    return null;
  }, [applyUserProfile]);

  const setupProfileListener = useCallback((uid) => {
    if (profileUnsubscribeRef.current) {
      profileUnsubscribeRef.current();
      profileUnsubscribeRef.current = null;
    }

    if (!uid) return;

    const userRef = doc(db, 'users', uid);
    profileUnsubscribeRef.current = onSnapshot(userRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        // Crucial: Use normalizeUserProfile to ensure we have a clean object
        const normalized = normalizeUserProfile(data, uid);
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
      }
    }, (error) => {
      console.error("[Auth] Profile sync error:", error);
    });
  }, []);

  const handleGooglePostSignIn = useCallback(async (firebaseUser, referralCode = null) => {
    try {
      // 1. Ensure user document exists (safe check)
      const profileRecord = await createUserProfile(firebaseUser.uid, {
        username: firebaseUser.displayName,
        email: firebaseUser.email,
        photoURL: firebaseUser.photoURL,
        displayName: firebaseUser.displayName,
        referredBy: referralCode
      });
      
      // 2. Check if it was a new registration to trigger economy
      if (profileRecord.createdAt && 
          (new Date().getTime() - (profileRecord.createdAt?.toMillis?.() || 0) < 60000)) {
        const fingerprint = getClientFingerprint();
        const economyResult = await finalizeSignupEconomy({
          uid: firebaseUser.uid,
          referralCode,
          profile: {
            username: profileRecord.username,
            avatarURL: profileRecord.avatarURL,
            email: profileRecord.email,
            referralId: profileRecord.referralId,
            referralLink: profileRecord.referralLink,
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
        });
      } else {
        await firestoreService.trackUserActivity(firebaseUser.uid, 'login', {
          method: 'google'
        });
      }
      
      // 3. Setup listener and fetch final profile
      setupProfileListener(firebaseUser.uid);
      await fetchUserProfile(firebaseUser.uid);
      
      return { success: true, user: firebaseUser };
    } catch (error) {
      console.error("Error in handleGooglePostSignIn:", error);
      return { success: false, error: error.message };
    }
  }, [createUserProfile, fetchUserProfile, setupProfileListener]);

  useEffect(() => {
    let cancelled = false;

    const initAuth = async () => {
      try {
        await authReady;
        if (cancelled) return;

        // Try to hydrate from localStorage first for instant UI response
        if (typeof window !== 'undefined') {
          try {
            const savedUser = localStorage.getItem('arise:auth:user');
            const savedProfile = localStorage.getItem('arise:auth:profile');
            if (savedUser) setUser(JSON.parse(savedUser));
            if (savedProfile) {
              const parsed = JSON.parse(savedProfile);
              setUserProfile(normalizeUserProfile(parsed));
            }
          } catch { }
        }

        // Handle Redirect Results
        const result = await getRedirectResult(auth).catch(() => null);
        if (result?.user && !cancelled) {
          const credential = GoogleAuthProvider.credentialFromResult(result);
          if (credential?.accessToken) {
            localStorage.setItem('arise:auth:googleAccessToken', credential.accessToken);
            setGoogleAccessTokenState(credential.accessToken);
          }
          const referralCode = localStorage.getItem('pendingReferralCode');
          await handleGooglePostSignIn(result.user, referralCode);
          localStorage.removeItem('pendingReferralCode');
          sessionStorage.removeItem('pendingGoogleRedirect');
        }
        
        if (!cancelled) setRedirectChecked(true);

        // Setup Auth State Listener
        onAuthStateChanged(auth, async (firebaseUser) => {
          if (cancelled) return;

          if (firebaseUser) {
            setUser(firebaseUser);
            if (typeof window !== 'undefined') {
              localStorage.setItem('arise:auth:user', JSON.stringify({
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName,
                photoURL: firebaseUser.photoURL,
                emailVerified: firebaseUser.emailVerified,
              }));
            }
            
            // Start sync listener immediately
            setupProfileListener(firebaseUser.uid);
            
            // Fetch fresh profile once
            const profile = await fetchUserProfile(firebaseUser.uid);
            
            // Background cleanup
            try {
              await firestoreService.deleteOldNotifications(firebaseUser.uid, 15);
            } catch { }

            if (typeof window !== 'undefined' && !sessionStorage.getItem('toastShown')) {
              toast.success(`Welcome Back, ${firebaseUser.displayName || 'User'}!`);
              sessionStorage.setItem('toastShown', 'true');
            }
          } else {
            setUser(null);
            setUserProfile(null);
            if (profileUnsubscribeRef.current) {
              profileUnsubscribeRef.current();
              profileUnsubscribeRef.current = null;
            }
            if (typeof window !== 'undefined') {
              localStorage.removeItem('arise:auth:user');
              localStorage.removeItem('arise:auth:profile');
            }
            setAccountStatus({ blocked: false, reason: null });
            useEconomyStore.getState().resetWatchSession();
            useEconomyStore.getState().setWallet(readGuestWallet());
          }
          
          setLoading(false);
          setInitializing(false);
        });
      } catch (error) {
        console.error("[Auth] Initialization error:", error);
        setLoading(false);
        setInitializing(false);
      }
    };

    initAuth();

    return () => {
      cancelled = true;
      if (profileUnsubscribeRef.current) profileUnsubscribeRef.current();
    };
  }, [fetchUserProfile, handleGooglePostSignIn, setupProfileListener]);

  // Token refresh interval
  useEffect(() => {
    if (!user) return undefined;
    const interval = setInterval(async () => {
      try {
        await user.getIdToken(true);
      } catch { }
    }, 45 * 60 * 1000); // 45 mins
    return () => clearInterval(interval);
  }, [user]);

  const signInWithEmail = async (email, password) => {
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      setupProfileListener(result.user.uid);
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
      
      const profileRecord = await createUserProfile(result.user.uid, {
        username: username.toLowerCase().replace(/\s+/g, '_'),
        name: name || username,
        email,
        referredBy: referralCode
      });
      
      const fingerprint = getClientFingerprint();
      const economyResult = await finalizeSignupEconomy({
        uid: result.user.uid,
        referralCode: referralCode && referralCode !== result.user.uid ? referralCode : null,
        profile: {
          username: profileRecord.username,
          email: profileRecord.email,
          referralId: profileRecord.referralId,
          referralLink: profileRecord.referralLink,
        },
        source: 'email',
        fingerprint,
        deviceId: fingerprint.deviceId,
      });

      await firestoreService.trackUserActivity(result.user.uid, 'signup', {
        method: 'email',
        referralApplied: economyResult.referralApplied,
        rewardAmount: economyResult.rewardAmount,
      });
      
      setupProfileListener(result.user.uid);
      await fetchUserProfile(result.user.uid);
      return { success: true, user: result.user };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const signInWithGoogle = async (referralCode = null) => {
    try {
      await authReady;
      if (referralCode) localStorage.setItem('pendingReferralCode', referralCode);

      if (isStandaloneApp()) {
        sessionStorage.setItem('pendingGoogleRedirect', '1');
        await signInWithRedirect(auth, googleProvider);
        return { success: true, redirected: true };
      }

      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        localStorage.setItem('arise:auth:googleAccessToken', credential.accessToken);
        setGoogleAccessTokenState(credential.accessToken);
      }
      return await handleGooglePostSignIn(result.user, referralCode);
    } catch (error) {
      if (shouldFallbackToRedirect(error) || isMobileOrSafari()) {
        sessionStorage.setItem('pendingGoogleRedirect', '1');
        await signInWithRedirect(auth, googleProvider);
        return { success: true, redirected: true };
      }
      return { success: false, error: error.message };
    }
  };

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
      if (profileUnsubscribeRef.current) {
        profileUnsubscribeRef.current();
        profileUnsubscribeRef.current = null;
      }
      setUser(null);
      setUserProfile(null);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('arise:auth:user');
        localStorage.removeItem('arise:auth:profile');
        localStorage.removeItem('arise:auth:googleAccessToken');
        sessionStorage.removeItem('toastShown');
        sessionStorage.removeItem('pendingGoogleRedirect');
      }
      setGoogleAccessTokenState(null);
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

      // Prevent self-elevation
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
      await updateDoc(userRef, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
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
    googleAccessToken,
    accountStatus,
    permissions: userProfile?.permissions || {},
    loading: initializing || loading,
    redirectChecked,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signOut,
    updateUserProfile,
    fetchUserProfile,
    refreshUserProfile,
  };

  if (accountStatus.blocked && !initializing && !loading) {
    return (
      <AuthContext.Provider value={value}>
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-zinc-900/50 p-8 text-center shadow-2xl backdrop-blur-xl">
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
