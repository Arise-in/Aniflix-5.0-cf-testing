import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, RecaptchaVerifier } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';
import { getStorage } from 'firebase/storage';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: "AIzaSyBVoSnDKtVoLfjazYKBHBlDviB0JP59IVw",
  authDomain: "arise-crew.firebaseapp.com",
  projectId: "arise-crew",
  storageBucket: "arise-crew.firebasestorage.app",
  messagingSenderId: "202354692040",
  appId: "1:202354692040:web:67c6822d828321e1dafafd",
  measurementId: "G-6BVRDQ6WRP"
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const rtdb = getDatabase(app);
export const storage = getStorage(app);
export const messaging = typeof window !== 'undefined' ? getMessaging(app) : null;
export const googleProvider = new GoogleAuthProvider();

export const initRecaptcha = (containerId) => {
  if (typeof window !== 'undefined') {
    return new RecaptchaVerifier(auth, containerId, {
      size: 'invisible',
    });
  }
  return null;
};
