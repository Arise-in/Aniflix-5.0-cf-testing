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

const isBrowser = typeof window !== 'undefined';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyBVoSnDKtVoLfjazYKBHBlDviB0JP59IVw",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "arise-crew.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "arise-crew",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "arise-crew.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "202354692040",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:202354692040:web:67c6822d828321e1dafafd",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-6BVRDQ6WRP",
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

const hasValidConfig = firebaseConfig.apiKey && firebaseConfig.appId && firebaseConfig.projectId;

if (typeof window !== 'undefined' && firebaseEnvStatus.missing.length > 0) {
  console.error('[Firebase] Missing public environment variables:', firebaseEnvStatus.missing);
}

let _app = null;
let _auth = null;
let _db = null;
let _rtdb = null;
let _storage = null;

if (typeof window !== 'undefined' && hasValidConfig) {
  try {
    _app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    _auth = getAuth(_app);
    _db = getFirestore(_app);
    _rtdb = getDatabase(_app);
    _storage = getStorage(_app);
  } catch (error) {
    console.error('[Firebase] Initialization failed:', error);
  }
}

export const app = _app;
export const auth = _auth;
export const db = _db;
export const rtdb = _rtdb;
export const storage = _storage;
export const googleProvider = typeof window !== 'undefined' && hasValidConfig ? (() => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  provider.addScope('email');
  provider.addScope('profile');
  provider.addScope('https://www.googleapis.com/auth/generative-language.retriever');
  return provider;
})() : null;

export const authReady = (async () => {
  if (typeof window === 'undefined' || !hasValidConfig || !_auth) return;

  const persistenceOrder = [
    browserLocalPersistence,
    indexedDBLocalPersistence,
    browserSessionPersistence,
  ];

  for (const persistence of persistenceOrder) {
    try {
      await setPersistence(_auth, persistence);
      return;
    } catch (error) {
      console.warn('[Firebase] Auth persistence unavailable:', error?.code || error?.message || error);
    }
  }

  console.error('[Firebase] Failed to configure any auth persistence backend.');
})();

export const initRecaptcha = (containerId) => {
  if (typeof window !== 'undefined' && hasValidConfig && _auth) {
    return new RecaptchaVerifier(_auth, containerId, {
      size: 'invisible',
    });
  }
  return null;
};
