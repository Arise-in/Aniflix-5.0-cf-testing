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

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
};

const requiredPublicEnv = {
  NEXT_PUBLIC_FIREBASE_API_KEY: firebaseConfig.apiKey,
  NEXT_PUBLIC_FIREBASE_APP_ID: firebaseConfig.appId,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: firebaseConfig.authDomain,
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: firebaseConfig.measurementId,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: firebaseConfig.messagingSenderId,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: firebaseConfig.projectId,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: firebaseConfig.storageBucket,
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
