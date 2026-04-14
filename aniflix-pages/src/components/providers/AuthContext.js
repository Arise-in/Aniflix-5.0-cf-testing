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
import { auth, db, googleProvider } from '@/lib/firebase';
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';
import { normalizeUserProfile, getRolePermissions, normalizeRole, hasAtLeastRole } from '@/lib/rbac';
import { finalizeSignupEconomy, getClientFingerprint } from '@/lib/economyService';
import { useEconomyStore } from '@/lib/store';

const AuthContext = createContext({
  user: null,
  userProfile: null,
  accountStatus: { blocked: false, reason: null },
  permissions: {},
  loading: true,
  signInWithEmail: async () => ({ success: false, error: 'Not initialized' }),
  signUpWithEmail: async () => ({ success: false, error: 'Not initialized' }),
    signInWithGoogle: async () => ({ success: false, error: 'Not initialized' }),
    signOut: async () => ({ success: false, error: 'Not initialized' }),
    updateUserProfile: async () => ({ success: false, error: 'Not initialized' }),
    fetchUserProfile: async () => null,
    refreshUserProfile: async () => null,
  });


export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [accountStatus, setAccountStatus] = useState({ blocked: false, reason: null });
  const [loading, setLoading] = useState(true);

  const applyUserProfile = useCallback((profileData) => {
    const normalized = normalizeUserProfile(profileData || {});
    setUserProfile(normalized);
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
        role: data.role || 'user',
        isVerified: data.isVerified || false,
        isBanned: data.isBanned || false,
        isSuspended: data.isSuspended || false,
        points: initialPoints,
        tokens: initialPoints,
        crewId: data.crewId || null,
        permissions: data.permissions || {},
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
      const data = normalizeUserProfile(userSnap.data(), uid);
      if (
        !userSnap.data().role ||
        userSnap.data().isVerified === undefined ||
        userSnap.data().points === undefined ||
        userSnap.data().tokens === undefined ||
        userSnap.data().stats?.points === undefined ||
        userSnap.data().referralId === undefined ||
        userSnap.data().wallet?.points === undefined ||
        userSnap.data().economy?.dailyTasks === undefined
      ) {
        await setDoc(userRef, {
          role: data.role,
          isVerified: data.isVerified,
          isBanned: data.isBanned,
          isSuspended: data.isSuspended,
          points: data.points,
          tokens: data.tokens,
          referralId: data.referralId || data.shortId || data.customId || null,
          referralLink: data.referralLink || null,
          wallet: {
            ...(data.wallet || {}),
            points: data.points,
            unlimitedUntil: data.wallet?.unlimitedUntil || data.economy?.unlimitedUntil || null,
            dailyTasks: data.wallet?.dailyTasks || data.economy?.dailyTasks || { dateKey: null, tasks: {} },
          },
          economy: {
            ...(data.economy || {}),
            points: data.points,
            unlimitedUntil: data.wallet?.unlimitedUntil || data.economy?.unlimitedUntil || null,
            dailyTasks: data.wallet?.dailyTasks || data.economy?.dailyTasks || { dateKey: null, tasks: {} },
            referralId: data.referralId || data.shortId || data.customId || null,
            referralLink: data.referralLink || null,
          },
          stats: {
            ...(data.stats || {}),
            points: data.points,
            totalWatchTimeSeconds: data.stats?.totalWatchTimeSeconds || 0,
          },
          permissions: data.permissions,
          notificationPreferences: data.notificationPreferences,
          crewId: data.crewId,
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
      
      await createUserProfile(firebaseUser.uid, {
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
            referralId: userSnap.data()?.referralId || userSnap.data()?.shortId || null,
            referralLink: userSnap.data()?.referralLink || null,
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
    const handleRedirectResult = async () => {
      // Only call getRedirectResult if we actually triggered a redirect sign-in.
      // This avoids an unnecessary Firebase network round-trip on every page load,
      // which was delaying setLoading(false) and causing intermittent blank layouts.
      const pendingRedirect = typeof window !== 'undefined' && sessionStorage.getItem('pendingGoogleRedirect');
      if (!pendingRedirect) return;

      try {
        const result = await getRedirectResult(auth);
        if (result && result.user) {
          const referralCode = typeof window !== 'undefined' ? localStorage.getItem('pendingReferralCode') : null;
          await handleGooglePostSignIn(result.user, referralCode);
          if (typeof window !== 'undefined') {
            localStorage.removeItem('pendingReferralCode');
            localStorage.removeItem('referralCode');
          }
          toast.success('Signed in with Google!');
        }
      } catch (error) {
        console.error("Redirect sign-in error:", error);
        if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
          toast.error(error.message);
        }
      } finally {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('pendingGoogleRedirect');
        }
      }
    };

    handleRedirectResult();

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        try {
      if (firebaseUser) {
        setUser(firebaseUser);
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
            setAccountStatus({ blocked: false, reason: null });
            useEconomyStore.getState().resetWatchSession();
            useEconomyStore.getState().setWallet(null);
          }
        } catch (error) {
          console.error("Auth state change error:", error);
        } finally {
          setLoading(false);
        }
      });

      return () => unsubscribe();
  }, [fetchUserProfile, handleGooglePostSignIn]);

  useEffect(() => {
    if (!user?.uid) return undefined;

    const userRef = doc(db, 'users', user.uid);
    const unsubscribe = onSnapshot(userRef, (snapshot) => {
      if (!snapshot.exists()) return;
      const normalized = normalizeUserProfile(snapshot.data(), user.uid);
      setUserProfile(normalized);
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
      
      await createUserProfile(result.user.uid, profileData);
      
      const fingerprint = getClientFingerprint();
      const economyResult = await finalizeSignupEconomy({
        uid: result.user.uid,
        referralCode: referralCode && referralCode !== result.user.uid ? referralCode : null,
        profile: {
          username,
          email,
          referralId: profileData.referralId || profileData.shortId || null,
          referralLink: profileData.referralLink || null,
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
      // Store referral code for redirect flow
      if (referralCode && typeof window !== 'undefined') {
        localStorage.setItem('pendingReferralCode', referralCode);
      }

      // Detect if app is running in standalone mode (PWA)
      const isStandalone = typeof window !== 'undefined' && 
        (window.matchMedia('(display-mode: standalone)').matches || 
         window.navigator.standalone || 
         document.referrer.includes('android-app://'));

      // Check if mobile
      const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      
      // Use redirect flow for mobile OR standalone PWA to avoid popup issues
      if (isMobile || isStandalone) {
        if (typeof window !== 'undefined') sessionStorage.setItem('pendingGoogleRedirect', '1');
        await signInWithRedirect(auth, googleProvider);
        return { success: true }; // User will be redirected
      }

      const result = await signInWithPopup(auth, googleProvider);
      return await handleGooglePostSignIn(result.user, referralCode);
    } catch (error) {
      console.error("Google Sign-In error:", error);
      if (error.code === 'auth/popup-closed-by-user') {
        // If popup was closed, we can try redirect as a fallback
        try {
            toast.info('Popup closed. Trying redirect method...');
            if (typeof window !== 'undefined') sessionStorage.setItem('pendingGoogleRedirect', '1');
            await signInWithRedirect(auth, googleProvider);
          return { success: true };
        } catch (redirectError) {
          return { success: false, error: 'Sign-in cancelled' };
        }
      }
      return { success: false, error: error.message };
    }
  };

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
      sessionStorage.removeItem('toastShown');
      setUser(null);
      setUserProfile(null);
      setAccountStatus({ blocked: false, reason: null });
      useEconomyStore.getState().resetWatchSession();
      useEconomyStore.getState().setWallet(null);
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
