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
import { doc, getDoc, setDoc, serverTimestamp, updateDoc, increment } from 'firebase/firestore';
import { auth, db, googleProvider } from '@/lib/firebase';
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';

const AuthContext = createContext({
  user: null,
  userProfile: null,
  loading: true,
  signInWithEmail: async () => ({ success: false, error: 'Not initialized' }),
  signUpWithEmail: async () => ({ success: false, error: 'Not initialized' }),
    signInWithGoogle: async () => ({ success: false, error: 'Not initialized' }),
    signOut: async () => ({ success: false, error: 'Not initialized' }),
    updateUserProfile: async () => ({ success: false, error: 'Not initialized' }),
    fetchUserProfile: async () => null
  });


export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const createUserProfile = useCallback(async (uid, data) => {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      const shortId = firestoreService.generateShortId();
      // Default username to shortId if not provided, or clean the display name
      const baseUsername = (data.username || data.displayName || 'user').toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
      const username = baseUsername || `user_${shortId}`;
      const customId = `ARISE-${shortId.toUpperCase()}`;

      await setDoc(userRef, {
        username: username,
        name: data.name || data.displayName || 'User',
        shortId: shortId,
        customId: customId,
        avatarURL: data.photoURL || null,
        email: data.email || null,
        phone: data.phoneNumber || null,
        joinedAt: serverTimestamp(),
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
          points: 0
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
      const data = userSnap.data();
      if (!data.joinedAt) {
        await setDoc(userRef, { joinedAt: serverTimestamp() }, { merge: true });
        const updatedSnap = await getDoc(userRef);
        const updatedData = updatedSnap.data();
        setUserProfile({ ...updatedData, uid });
        return updatedData;
      }
      setUserProfile({ ...data, uid });
      return data;
    }
    return null;
  }, []);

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
      
      if (isNewUser && referralCode) {
        try {
          const validation = await firestoreService.validateReferralCode(referralCode);
          if (validation.valid) {
            await firestoreService.addReferral(validation.referrer.uid, {
              uid: firebaseUser.uid,
              username: firebaseUser.displayName,
              email: firebaseUser.email,
              avatarURL: firebaseUser.photoURL
            });
            
            await firestoreService.trackUserActivity(firebaseUser.uid, 'signup', {
              method: 'google',
              referredBy: validation.referrer.uid,
              referrerUsername: validation.referrer?.username
            });
          }
        } catch (refError) {
          console.warn("Could not update referrer:", refError.message);
        }
      } else if (isNewUser) {
        await firestoreService.trackUserActivity(firebaseUser.uid, 'signup', {
          method: 'google'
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
            await fetchUserProfile(firebaseUser.uid);
            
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
          }
        } catch (error) {
          console.error("Auth state change error:", error);
        } finally {
          setLoading(false);
        }
      });

      return () => unsubscribe();
    }, [fetchUserProfile, handleGooglePostSignIn]);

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
      
        if (referralCode && referralCode !== result.user.uid) {
          try {
            const validation = await firestoreService.validateReferralCode(referralCode);
            if (validation.valid) {
              const added = await firestoreService.addReferral(validation.referrer.uid, {
                uid: result.user.uid,
                username,
                email
              });
              
              if (added) {
                await firestoreService.trackUserActivity(result.user.uid, 'signup', {
                  method: 'email',
                  referredBy: validation.referrer.uid,
                  referrerUsername: validation.referrer?.username
                });
              }
            }
          } catch (refError) {
            console.warn("Could not update referrer:", refError.message);
          }
        } else {
        await firestoreService.trackUserActivity(result.user.uid, 'signup', {
          method: 'email'
        });
      }
      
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
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const updateUserProfile = async (data) => {
    if (!user) return { success: false, error: 'Not authenticated' };
    
    try {
      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, data, { merge: true });
      await fetchUserProfile(user.uid);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const value = {
    user,
    userProfile,
    loading,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signOut,
    updateUserProfile,
    fetchUserProfile
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
