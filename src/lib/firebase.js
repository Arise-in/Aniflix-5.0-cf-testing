import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const rtdb = getDatabase(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({ prompt: 'select_account' });

export const authReady = (async () => {
  if (typeof window === 'undefined') return;

  try {
    await setPersistence(auth, indexedDBLocalPersistence);
    return;
  } catch (e1) {
    try {
      await setPersistence(auth, browserLocalPersistence);
      return;
    } catch (e2) {
      try {
        await setPersistence(auth, browserSessionPersistence);
      } catch (e3) {
        console.warn('[Firebase] Failed to set auth persistence:', e3?.message || e3);
      }
    }
  }
})();

export const initRecaptcha = (containerId) => {
  if (typeof window !== 'undefined') {
    return new RecaptchaVerifier(auth, containerId, {
      size: 'invisible',
    });
  }
  return null;
};
