import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  setPersistence,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';
import { getStorage } from 'firebase/storage';

const requiredPublicEnv = {
  NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
};

export const firebaseEnvStatus = {
  missing: Object.entries(requiredPublicEnv)
    .filter(([, value]) => !value)
    .map(([key]) => key),
  hasVapidKey: Boolean(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY),
};

if (typeof window !== 'undefined' && firebaseEnvStatus.missing.length > 0) {
  console.error('[Firebase] Missing public environment variables:', firebaseEnvStatus.missing);
}

// Fallback to dummy values during build / prerendering when API key is missing
// to prevent Firebase SDK from throwing auth/invalid-api-key errors.
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyDummyKeyForBuildPurposesOnly",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "dummy-project.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "dummy-project",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "dummy-project.appspot.com",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "000000000000",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:000000000000:web:0000000000000000000000",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-DUMMY",
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const rtdb = getDatabase(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({ prompt: 'select_account' });
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.addScope('https://www.googleapis.com/auth/generative-language.retriever');

export const authReady = (async () => {
  if (typeof window === 'undefined') return;

  const persistenceOrder = [
    browserLocalPersistence,
    indexedDBLocalPersistence,
    browserSessionPersistence,
  ];

  for (const persistence of persistenceOrder) {
    try {
      await setPersistence(auth, persistence);
      return;
    } catch (error) {
      console.warn('[Firebase] Auth persistence unavailable:', error?.code || error?.message || error);
    }
  }

  console.error('[Firebase] Failed to configure any auth persistence backend.');
})();

export const initRecaptcha = (containerId) => {
  if (typeof window !== 'undefined') {
    return new RecaptchaVerifier(auth, containerId, {
      size: 'invisible',
    });
  }
  return null;
};
