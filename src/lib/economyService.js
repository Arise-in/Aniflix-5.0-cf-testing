import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  updateDoc,
  runTransaction,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isIgrisServerName, normalizeServerName } from '@/utils/watchUrl';

export const ECONOMY_RULES = {
  signupReward: 200,
  referralSignupReward: 250,
  referrerBonus: 50,
  guestHiddenBalance: 50,
  pointsPerWatchMinute: 1,
  popunderClickReward: 10,
  unlimitedHours: 24,
};

const GUEST_WALLET_KEY = 'arise:economy:guest-wallet';
const GUEST_SESSION_KEY = 'arise:economy:guest-session';
const GUEST_DEVICE_KEY = 'arise:economy:guest-device-id';

function isBrowser() {
  return typeof window !== 'undefined';
}

function safeJsonParse(value, fallback = null) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function safeJsonStringify(value, fallback = '{}') {
  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
}

function storageGet(key) {
  if (!isBrowser()) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures.
  }
}

function storageRemove(key) {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage failures.
  }
}

function getTodayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function coerceDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value?.toDate === 'function') {
    try {
      return value.toDate();
    } catch {
      return null;
    }
  }
  if (typeof value?.seconds === 'number') {
    const d = new Date(value.seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function isUnlimitedActive(until, now = Date.now()) {
  const date = coerceDate(until);
  return Boolean(date && date.getTime() > now);
}

export function formatWatchCountdown(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) {
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  }
  return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

export function formatUnlimitedCountdown(until, now = Date.now()) {
  const date = coerceDate(until);
  if (!date) return null;
  const total = Math.max(0, Math.ceil((date.getTime() - now) / 1000));
  if (total <= 0) return null;

  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatWatchMinutes(minutes) {
  if (minutes === null || minutes === undefined) return "0m";
  if (!Number.isFinite(Number(minutes))) return "∞";
  const safeMinutes = Math.max(0, Math.floor(Number(minutes)));
  if (safeMinutes >= 60) {
    const hours = Math.floor(safeMinutes / 60);
    const remainder = safeMinutes % 60;
    return remainder > 0 ? `${hours}h ${remainder}m` : `${hours}h`;
  }
  return `${safeMinutes}m`;
}

export function getClientFingerprint() {
  if (!isBrowser()) {
    return {
      deviceId: 'server',
      fingerprint: 'server',
    };
  }

  let deviceId = storageGet(GUEST_DEVICE_KEY);
  if (!deviceId) {
    deviceId =
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    storageSet(GUEST_DEVICE_KEY, deviceId);
  }

  const parts = [
    navigator.userAgent || '',
    navigator.language || '',
    navigator.platform || '',
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    String(screen.width || 0),
    String(screen.height || 0),
    String(navigator.hardwareConcurrency || 0),
    String(navigator.deviceMemory || 0),
    String(navigator.maxTouchPoints || 0),
    deviceId,
  ];

  return {
    deviceId,
    fingerprint: parts.join('|'),
  };
}

export function readGuestWallet() {
  const fallback = {
    points: ECONOMY_RULES.guestHiddenBalance,
    unlimitedUntil: null,
    previousTokens: null,
    previousPremiumState: null,
    sessionId: null,
    watchSecondsSpent: 0,
    active: false,
    blockReason: null,
    lastTickAt: null,
  };

  if (!isBrowser()) return fallback;

  const raw = safeJsonParse(storageGet(GUEST_WALLET_KEY), null);
  if (!raw || typeof raw !== 'object') {
    storageSet(GUEST_WALLET_KEY, safeJsonStringify(fallback));
    return fallback;
  }

  const unlimitedUntil = coerceDate(raw.unlimitedUntil);
  const previousTokens = Number(raw.previousTokens);
  const shouldRestore = Boolean(unlimitedUntil && unlimitedUntil.getTime() <= Date.now() && Number.isFinite(previousTokens));
  const normalized = {
    ...fallback,
    ...raw,
    points: shouldRestore
      ? previousTokens
      : Number.isFinite(Number(raw.points)) ? Number(raw.points) : fallback.points,
    unlimitedUntil: shouldRestore ? null : raw.unlimitedUntil || null,
    previousTokens: Number.isFinite(previousTokens) ? previousTokens : fallback.previousTokens,
    previousPremiumState: raw.previousPremiumState || fallback.previousPremiumState,
    watchSecondsSpent: Number.isFinite(Number(raw.watchSecondsSpent))
      ? Number(raw.watchSecondsSpent)
      : fallback.watchSecondsSpent,
  };
  if (shouldRestore) storageSet(GUEST_WALLET_KEY, safeJsonStringify(normalized));
  return normalized;
}

export function writeGuestWallet(nextWallet) {
  if (!isBrowser()) return nextWallet;
  const normalized = {
    points: Number.isFinite(Number(nextWallet?.points)) ? Number(nextWallet.points) : ECONOMY_RULES.guestHiddenBalance,
    unlimitedUntil: nextWallet?.unlimitedUntil || null,
    previousTokens: Number.isFinite(Number(nextWallet?.previousTokens)) ? Number(nextWallet.previousTokens) : null,
    previousPremiumState: nextWallet?.previousPremiumState || null,
    sessionId: nextWallet?.sessionId || null,
    watchSecondsSpent: Number.isFinite(Number(nextWallet?.watchSecondsSpent)) ? Number(nextWallet.watchSecondsSpent) : 0,
    active: Boolean(nextWallet?.active),
    blockReason: nextWallet?.blockReason || null,
    lastTickAt: nextWallet?.lastTickAt || null,
  };

  storageSet(GUEST_WALLET_KEY, safeJsonStringify(normalized));
  return normalized;
}

function readGuestSession() {
  if (!isBrowser()) return null;
  return safeJsonParse(storageGet(GUEST_SESSION_KEY), null);
}

function writeGuestSession(session) {
  if (!isBrowser()) return session;
  storageSet(GUEST_SESSION_KEY, safeJsonStringify(session));
  return session;
}

function clearGuestSession() {
  storageRemove(GUEST_SESSION_KEY);
}

function normalizeProfilePoints(profile = {}) {
  const rawPoints = Number(profile.points ?? profile.tokens ?? profile.wallet?.points ?? profile.stats?.points ?? 0);
  const previousTokens = Number(profile.wallet?.previousTokens ?? profile.economy?.previousTokens);
  const unlimitedUntil = profile.wallet?.unlimitedUntil ?? profile.economy?.unlimitedUntil ?? null;
  if (Number.isFinite(previousTokens) && unlimitedUntil && !isUnlimitedActive(unlimitedUntil)) {
    return previousTokens;
  }
  return rawPoints;
}

function pickReferralRecord(data = {}) {
  return {
    uid: data.uid || null,
    username: data.username || data.name || data.displayName || 'User',
    avatarURL: data.avatarURL || data.photoURL || null,
    email: data.email || null,
    referralId: data.referralId || data.shortId || data.customId || null,
    customId: data.customId || null,
    shortId: data.shortId || null,
    economy: data.economy || {},
    wallet: data.wallet || {},
  };
}

async function lookupReferralTarget(referralCode) {
  const code = String(referralCode || '').trim();
  if (!code) return { valid: false, blocked: false, referrer: null };

  const usersRef = collection(db, 'users');
  const lookups = [
    { field: 'referralId', value: code },
    { field: 'shortId', value: code },
    { field: 'customId', value: code },
    { field: 'username', value: code.toLowerCase() },
  ];

  for (const lookup of lookups) {
    const q = query(usersRef, where(lookup.field, '==', lookup.value), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() || {};
      return {
        valid: true,
        blocked: false,
        referrer: pickReferralRecord({ ...data, uid: docSnap.id }),
      };
    }
  }

  const directSnap = await getDoc(doc(db, 'users', code));
  if (directSnap.exists()) {
    return {
      valid: true,
      blocked: false,
      referrer: pickReferralRecord({ ...directSnap.data(), uid: directSnap.id }),
    };
  }

  return { valid: false, blocked: false, referrer: null };
}

function isFingerprintSuspicious(referrer, fingerprint) {
  if (!referrer || !fingerprint) return false;
  const refFingerprint =
    referrer?.economy?.lastSignupFingerprint ||
    referrer?.wallet?.lastSignupFingerprint ||
    referrer?.economy?.deviceFingerprint ||
    referrer?.wallet?.deviceFingerprint ||
    null;
  return Boolean(refFingerprint && refFingerprint === fingerprint);
}

export function classifyWatchSource({
  provider = null,
  selectedServer = null,
  nowPlaying = null,
  watchRouteServer = null,
} = {}) {
  const normalizedProvider = normalizeServerName(
    selectedServer?.alias ||
      selectedServer?.name ||
      provider ||
      nowPlaying?.provider ||
      watchRouteServer ||
      null,
  );

  const paidServers = new Set([
    'AnimePahe',
    'Anikai',
    'Greed',
    'Kaisel',
    'Kamish',
    'Jima',
    'Cloudio',
    'Anikoto',
  ]);
  const freeServers = new Set(['Filemoon']);

  const sourceType =
    selectedServer?.type ||
    (nowPlaying?.isAnimePahe ? 'animepahe' : null) ||
    (nowPlaying?.isAniflix ? 'aniflix' : null) ||
    (normalizedProvider === 'AnimePahe' ? 'animepahe' : null) ||
    (normalizedProvider === 'Anikai' ? 'zoro' : null) ||
    (['Filemoon', 'Cloudio', 'RpmShare', 'Anikoto'].includes(normalizedProvider) ? 'aniflix' : null) ||
    null;

  const isIgris = isIgrisServerName(
    selectedServer?.alias ||
      selectedServer?.name ||
      provider ||
      nowPlaying?.provider ||
      watchRouteServer ||
      normalizedProvider,
  );

  const isControlled =
    !isIgris &&
    (
      (normalizedProvider && paidServers.has(normalizedProvider) && !freeServers.has(normalizedProvider)) ||
      sourceType === 'animepahe' ||
      sourceType === 'zoro'
    );

  return {
    sourceName: normalizedProvider || null,
    sourceType,
    isControlled,
    isExternalEmbed: sourceType === 'aniflix',
  };
}

function getUserSessionsCollection(uid) {
  return collection(db, 'users', uid, 'watch_sessions');
}

export async function startWatchSession({
  uid = null,
  source = {},
  episode = {},
  fingerprint = null,
  guest = false,
}) {
  const classification = classifyWatchSource(source);
  if (!classification.isControlled) {
    return {
      sessionId: null,
      controlled: false,
      sourceName: classification.sourceName,
      sourceType: classification.sourceType,
    };
  }

  if (guest || !uid) {
    const existing = readGuestSession();
    const sessionId = existing?.sessionId || `guest-${Date.now()}`;
    const session = writeGuestSession({
      sessionId,
      animeId: String(episode?.animeId || episode?.id || source?.animeId || ''),
      episodeNumber: Number(episode?.episodeNumber || episode?.epNum || episode?.number || 0) || null,
      sourceName: classification.sourceName,
      sourceType: classification.sourceType,
      controlled: classification.isControlled,
      startedAt: existing?.startedAt || Date.now(),
      lastTickAt: Date.now(),
      active: true,
      blockReason: null,
      fingerprint: fingerprint || null,
      watchedMinutes: Number(existing?.watchedMinutes || 0),
    });
    return {
      sessionId: session.sessionId,
      controlled: classification.isControlled,
      sourceName: classification.sourceName,
      sourceType: classification.sourceType,
    };
  }

  const sessionRef = doc(getUserSessionsCollection(uid));
  const payload = {
    sessionId: sessionRef.id,
    uid,
    animeId: String(episode?.animeId || episode?.id || source?.animeId || ''),
    episodeNumber: Number(episode?.episodeNumber || episode?.epNum || episode?.number || 0) || null,
    sourceName: classification.sourceName,
    sourceType: classification.sourceType,
    controlled: classification.isControlled,
    active: true,
    blockReason: null,
    fingerprint: fingerprint || null,
    deviceId: fingerprint?.deviceId || null,
    startedAt: serverTimestamp(),
    lastTickAt: serverTimestamp(),
    deductedMinutes: 0,
    watchedSeconds: 0,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(sessionRef, payload, { merge: true });

  await updateDoc(doc(db, 'users', uid), {
    'economy.activeWatchSessionId': sessionRef.id,
    'economy.lastWatchSourceName': classification.sourceName,
    'economy.lastWatchSourceType': classification.sourceType,
    'economy.lastWatchTickAt': serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return {
    sessionId: sessionRef.id,
    controlled: classification.isControlled,
    sourceName: classification.sourceName,
    sourceType: classification.sourceType,
  };
}

export async function endWatchSession({
  uid = null,
  sessionId = null,
  reason = 'ended',
  guest = false,
}) {
  if (!sessionId) return false;

  if (guest || !uid) {
    const current = readGuestSession();
    if (!current || current.sessionId !== sessionId) return false;
    writeGuestSession({
      ...current,
      active: false,
      status: reason,
      endedAt: Date.now(),
      lastTickAt: Date.now(),
    });
    return true;
  }

  const sessionRef = doc(db, 'users', uid, 'watch_sessions', sessionId);
  await setDoc(
    sessionRef,
    {
      active: false,
      status: reason,
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  await updateDoc(doc(db, 'users', uid), {
    'economy.activeWatchSessionId': null,
    'economy.lastWatchEndReason': reason,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return true;
}

export async function consumeWatchMinute({
  uid = null,
  sessionId = null,
  source = {},
  episode = {},
  fingerprint = null,
  guest = false,
}) {
  const classification = classifyWatchSource(source);
  const controlled = classification.isControlled;

  if (!controlled) {
    return {
      tracked: false,
      deducted: 0,
      blocked: false,
      sourceName: classification.sourceName,
      sourceType: classification.sourceType,
      ignored: true,
    };
  }

  if (guest || !uid) {
    const wallet = readGuestWallet();
    const now = Date.now();
    const unlimitedUntil = coerceDate(wallet.unlimitedUntil);
    if (unlimitedUntil && unlimitedUntil.getTime() > now) {
      const nextWallet = writeGuestWallet({
        ...wallet,
        active: true,
        sessionId: sessionId || wallet.sessionId || null,
        lastTickAt: now,
        watchSecondsSpent: Number(wallet.watchSecondsSpent || 0) + 60,
      });
      return {
        tracked: true,
        deducted: 0,
        blocked: false,
        unlimited: true,
        pointsRemaining: nextWallet.points,
        sourceName: classification.sourceName,
        sourceType: classification.sourceType,
      };
    }

    if (Number(wallet.points || 0) <= 0) {
      const blockedWallet = writeGuestWallet({
        ...wallet,
        active: false,
        blockReason: 'points_exhausted',
        lastTickAt: now,
        sessionId: sessionId || wallet.sessionId || null,
      });
      return {
        tracked: true,
        deducted: 0,
        blocked: true,
        pointsRemaining: blockedWallet.points,
        sourceName: classification.sourceName,
        sourceType: classification.sourceType,
      };
    }

    const nextPoints = Math.max(0, Number(wallet.points || 0) - ECONOMY_RULES.pointsPerWatchMinute);
    const nextWallet = writeGuestWallet({
      ...wallet,
      points: nextPoints,
      active: true,
      sessionId: sessionId || wallet.sessionId || null,
      blockReason: nextPoints <= 0 ? 'points_exhausted' : null,
      lastTickAt: now,
      watchSecondsSpent: Number(wallet.watchSecondsSpent || 0) + 60,
      sourceName: classification.sourceName,
      sourceType: classification.sourceType,
    });
    return {
      tracked: true,
      deducted: 1,
      blocked: nextPoints <= 0,
      pointsRemaining: nextWallet.points,
      sourceName: classification.sourceName,
      sourceType: classification.sourceType,
    };
  }

  const userRef = doc(db, 'users', uid);
  let effectiveSessionId = sessionId;
  if (!effectiveSessionId) {
    const started = await startWatchSession({ uid, source, episode, fingerprint, guest: false });
    effectiveSessionId = started.sessionId;
  }

  const sessionRef = doc(db, 'users', uid, 'watch_sessions', effectiveSessionId);
  const result = {
    tracked: true,
    deducted: 0,
    blocked: false,
    pointsRemaining: 0,
    sourceName: classification.sourceName,
    sourceType: classification.sourceType,
    sessionId: effectiveSessionId,
  };

  await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('User profile not found');
    }

    const userData = userSnap.data() || {};
    const sessionSnap = await tx.get(sessionRef);
    const sessionData = sessionSnap.exists() ? sessionSnap.data() || {} : {};
    const currentPoints = normalizeProfilePoints(userData);
    const unlimitedUntil = userData.wallet?.unlimitedUntil || userData.economy?.unlimitedUntil || null;
    const now = Date.now();

    if (isUnlimitedActive(unlimitedUntil, now)) {
      const nextWatchSeconds = Number(userData.stats?.totalWatchTimeSeconds || 0) + 60;
      tx.set(
        sessionRef,
        {
          ...sessionData,
          sessionId: effectiveSessionId,
          uid,
          controlled: true,
          sourceName: classification.sourceName,
          sourceType: classification.sourceType,
          active: true,
          lastTickAt: serverTimestamp(),
          status: 'unlimited',
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(
        userRef,
        {
          stats: {
            ...(userData.stats || {}),
            points: currentPoints,
            totalWatchTimeSeconds: nextWatchSeconds,
          },
          wallet: {
            ...(userData.wallet || {}),
            activeWatchSessionId: effectiveSessionId,
            lastWatchTickAt: serverTimestamp(),
            lastWatchSourceName: classification.sourceName,
            lastWatchSourceType: classification.sourceType,
            watchSecondsSpent: Number(userData.wallet?.watchSecondsSpent || 0) + 60,
            updatedAt: serverTimestamp(),
          },
          economy: {
            ...(userData.economy || {}),
            activeWatchSessionId: effectiveSessionId,
            lastWatchTickAt: serverTimestamp(),
            lastWatchSourceName: classification.sourceName,
            lastWatchSourceType: classification.sourceType,
            watchSecondsSpent: Number(userData.economy?.watchSecondsSpent || 0) + 60,
            updatedAt: serverTimestamp(),
          },
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      result.blocked = false;
      result.unlimited = true;
      result.pointsRemaining = currentPoints;
      return;
    }

    if (currentPoints <= 0) {
      tx.set(
        sessionRef,
        {
          ...sessionData,
          sessionId: effectiveSessionId,
          uid,
          controlled: true,
          sourceName: classification.sourceName,
          sourceType: classification.sourceType,
          active: false,
          status: 'blocked',
          blockReason: 'points_exhausted',
          blockedAt: serverTimestamp(),
          lastTickAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(
        userRef,
        {
          wallet: {
            ...(userData.wallet || {}),
            activeWatchSessionId: effectiveSessionId,
            blockReason: 'points_exhausted',
            blockAt: serverTimestamp(),
            lastWatchTickAt: serverTimestamp(),
            lastWatchSourceName: classification.sourceName,
            lastWatchSourceType: classification.sourceType,
            updatedAt: serverTimestamp(),
          },
          economy: {
            ...(userData.economy || {}),
            activeWatchSessionId: effectiveSessionId,
            blockReason: 'points_exhausted',
            blockAt: serverTimestamp(),
            lastWatchTickAt: serverTimestamp(),
            lastWatchSourceName: classification.sourceName,
            lastWatchSourceType: classification.sourceType,
            updatedAt: serverTimestamp(),
          },
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      result.blocked = true;
      result.pointsRemaining = 0;
      return;
    }

    const nextPoints = Math.max(0, currentPoints - ECONOMY_RULES.pointsPerWatchMinute);
    const nextWatchSeconds = Number(userData.stats?.totalWatchTimeSeconds || 0) + 60;
    const nextControlledSeconds = Number(userData.wallet?.controlledWatchSeconds || 0) + 60;

    tx.set(
      userRef,
      {
        points: nextPoints,
        tokens: nextPoints,
        stats: {
          ...(userData.stats || {}),
          points: nextPoints,
          totalWatchTimeSeconds: nextWatchSeconds,
        },
        wallet: {
          ...(userData.wallet || {}),
          points: nextPoints,
          lastWatchTickAt: serverTimestamp(),
          lastWatchSourceName: classification.sourceName,
          lastWatchSourceType: classification.sourceType,
          activeWatchSessionId: effectiveSessionId,
          controlledWatchSeconds: nextControlledSeconds,
          watchSecondsSpent: Number(userData.wallet?.watchSecondsSpent || 0) + 60,
          blockReason: nextPoints <= 0 ? 'points_exhausted' : null,
          updatedAt: serverTimestamp(),
        },
        economy: {
          ...(userData.economy || {}),
          lastWatchTickAt: serverTimestamp(),
          lastWatchSourceName: classification.sourceName,
          lastWatchSourceType: classification.sourceType,
          activeWatchSessionId: effectiveSessionId,
          controlledWatchSeconds: Number(userData.economy?.controlledWatchSeconds || 0) + 60,
          watchSecondsSpent: Number(userData.economy?.watchSecondsSpent || 0) + 60,
          blockReason: nextPoints <= 0 ? 'points_exhausted' : null,
          updatedAt: serverTimestamp(),
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    tx.set(
      sessionRef,
      {
        ...sessionData,
        sessionId: effectiveSessionId,
        uid,
        animeId: String(episode?.animeId || episode?.id || source?.animeId || userData?.lastWatchedAnimeId || ''),
        episodeNumber: Number(episode?.episodeNumber || episode?.epNum || episode?.number || 0) || null,
        controlled: true,
        active: true,
        sourceName: classification.sourceName,
        sourceType: classification.sourceType,
        status: nextPoints <= 0 ? 'exhausted' : 'active',
        deductedMinutes: Number(sessionData.deductedMinutes || 0) + 1,
        watchedSeconds: Number(sessionData.watchedSeconds || 0) + 60,
        lastTickAt: serverTimestamp(),
        pointsRemaining: nextPoints,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    result.deducted = 1;
    result.pointsRemaining = nextPoints;
    result.blocked = nextPoints <= 0;
  });

  return result;
}

export async function activateUnlimitedAccess({
  uid = null,
  hours = ECONOMY_RULES.unlimitedHours,
  source = 'bypass',
  guest = false,
  sessionId = null,
  fingerprint = null,
}) {
  const until = new Date(Date.now() + Math.max(1, Number(hours) || ECONOMY_RULES.unlimitedHours) * 60 * 60 * 1000);

  if (guest || !uid) {
    const wallet = readGuestWallet();
    const previousTokens = Number.isFinite(Number(wallet.previousTokens))
      ? Number(wallet.previousTokens)
      : Number(wallet.points || 0);
    const nextWallet = writeGuestWallet({
      ...wallet,
      previousTokens,
      previousPremiumState: wallet.previousPremiumState || { unlimitedUntil: wallet.unlimitedUntil || null },
      unlimitedUntil: until.toISOString(),
      active: false,
      blockReason: null,
      sessionId: sessionId || wallet.sessionId || null,
      lastTickAt: Date.now(),
    });
    return {
      unlimitedUntil: nextWallet.unlimitedUntil,
      guest: true,
      source,
    };
  }

  const userRef = doc(db, 'users', uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    const data = snap.exists() ? snap.data() || {} : {};
    const previousTokens = normalizeProfilePoints(data);
    const previousPremiumState = {
      unlimitedUntil: data.wallet?.unlimitedUntil ?? data.economy?.unlimitedUntil ?? data.unlimitedUntil ?? null,
    };

    tx.set(
      userRef,
      {
        points: previousTokens,
        tokens: previousTokens,
      wallet: {
        ...(data.wallet || {}),
        points: previousTokens,
        unlimitedUntil: until,
        previousTokens,
        previousPremiumState,
        lastUnlimitedAccessAt: serverTimestamp(),
        lastUnlimitedAccessSource: source,
        activeWatchSessionId: sessionId || null,
        blockReason: null,
        updatedAt: serverTimestamp(),
      },
      economy: {
        ...(data.economy || {}),
        points: previousTokens,
        unlimitedUntil: until,
        previousTokens,
        previousPremiumState,
        lastUnlimitedAccessAt: serverTimestamp(),
        lastUnlimitedAccessSource: source,
        activeWatchSessionId: sessionId || null,
        blockReason: null,
        lastSignupFingerprint: fingerprint || null,
        updatedAt: serverTimestamp(),
      },
      stats: {
        ...(data.stats || {}),
        points: previousTokens,
      },
      updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  });

  if (sessionId) {
    await setDoc(
      doc(db, 'users', uid, 'watch_sessions', sessionId),
      {
        status: 'unlimited',
        unlimitedUntil: until,
        lastTickAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {});
  }

  return {
    unlimitedUntil: until,
    guest: false,
    source,
  };
}

export async function claimDailyTaskReward({
  uid = null,
  taskId = null,
  rewardPoints = 0,
  meta = {},
  guest = false,
}) {
  if (!taskId) throw new Error('Missing task id');
  if (guest || !uid) {
    throw new Error('Daily tasks require a signed-in account');
  }

  const userRef = doc(db, 'users', uid);
  const today = getTodayKey();
  const reward = Math.max(0, Number(rewardPoints) || 0);
  let result = { claimed: false, rewardPoints: 0, taskId, dateKey: today };

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) throw new Error('User profile not found');

    const data = snap.data() || {};
    const economy = data.economy || {};
    const wallet = data.wallet || {};
    const tasks = economy.dailyTasks?.tasks || wallet.dailyTasks?.tasks || {};
    const taskState = tasks[taskId] || {};

    if (taskState.dateKey === today && taskState.claimedAt) {
      result = {
        claimed: false,
        alreadyClaimed: true,
        rewardPoints: Number(taskState.rewardPoints || 0),
        taskId,
        dateKey: today,
      };
      return;
    }

    const currentPoints = normalizeProfilePoints(data);
    const nextPoints = currentPoints + reward;
    const nextTaskState = {
      ...taskState,
      taskId,
      dateKey: today,
      claimedAt: serverTimestamp(),
      rewardPoints: reward,
      status: 'claimed',
      updatedAt: serverTimestamp(),
      ...meta,
    };

    const nextTasks = {
      ...tasks,
      [taskId]: nextTaskState,
    };

    tx.set(
      userRef,
      {
        points: nextPoints,
        tokens: nextPoints,
        stats: {
          ...(data.stats || {}),
          points: nextPoints,
        },
        wallet: {
          ...(wallet || {}),
          points: nextPoints,
          dailyTasks: {
            dateKey: today,
            tasks: nextTasks,
          },
          updatedAt: serverTimestamp(),
        },
        economy: {
          ...(economy || {}),
          dailyTasks: {
            dateKey: today,
            tasks: nextTasks,
          },
          updatedAt: serverTimestamp(),
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    result = {
      claimed: true,
      rewardPoints: reward,
      taskId,
      dateKey: today,
    };
  });

  return result;
}

export async function finalizeSignupEconomy({
  uid = null,
  referralCode = null,
  profile = {},
  source = 'signup',
  fingerprint = null,
  deviceId = null,
}) {
  if (!uid) throw new Error('Missing uid');

  const antiAbuse = fingerprint || getClientFingerprint();
  const code = String(referralCode || '').trim();
  const referralTarget = await lookupReferralTarget(code);
  const referrer = referralTarget?.valid ? referralTarget.referrer : null;
  const suspicious = Boolean(
    referrer &&
      isFingerprintSuspicious(referrer, antiAbuse?.fingerprint || fingerprint || null),
  );

  const referralEligible = Boolean(
    referrer &&
      referrer.uid &&
      referrer.uid !== uid &&
      !suspicious,
  );

  const rewardAmount = referralEligible
    ? ECONOMY_RULES.referralSignupReward
    : ECONOMY_RULES.signupReward;

  const userRef = doc(db, 'users', uid);
  const referrerRef = referralEligible ? doc(db, 'users', referrer.uid) : null;
  const referralRecordRef = referralEligible ? doc(db, 'users', referrer.uid, 'referrals', uid) : null;
  const referralNotificationRef = referralEligible ? doc(db, 'users', referrer.uid, 'notifications', `referral-${uid}`) : null;

  let result = {
    applied: false,
    referralApplied: false,
    rewardAmount,
    referrerUid: referralEligible ? referrer.uid : null,
    blockedReferral: suspicious,
  };

  await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('User profile not found');
    }

    const userData = userSnap.data() || {};
    const economy = userData.economy || {};
    if (economy.signupRewardAppliedAt || economy.signupRewardAmount) {
      result = {
        applied: true,
        referralApplied: economy.signupRewardType === 'referral',
        rewardAmount: Number(economy.signupRewardAmount || rewardAmount || 0),
        referrerUid: userData.referredBy || null,
        blockedReferral: false,
      };
      return;
    }

    const currentPoints = normalizeProfilePoints(userData);
    const nextPoints = currentPoints + rewardAmount;
    const baseReferralId = userData.referralId || profile.referralId || userData.shortId || profile.shortId || null;
    const referralLink = userData.referralLink || profile.referralLink || (baseReferralId && isBrowser() ? `${window.location.origin}/auth/login?ref=${baseReferralId}` : null);
    const safeFingerprint = antiAbuse?.fingerprint || fingerprint || null;

    tx.set(
      userRef,
      {
        points: nextPoints,
        tokens: nextPoints,
        referredBy: referralEligible ? referrer.uid : (userData.referredBy || null),
        referralId: baseReferralId,
        referralLink,
        wallet: {
          ...(userData.wallet || {}),
          points: nextPoints,
          signupRewardAmount: rewardAmount,
          signupRewardType: referralEligible ? 'referral' : 'standard',
          signupRewardAppliedAt: serverTimestamp(),
          lastSignupFingerprint: safeFingerprint,
          deviceId: deviceId || antiAbuse?.deviceId || userData.wallet?.deviceId || null,
          updatedAt: serverTimestamp(),
        },
        economy: {
          ...(economy || {}),
          signupRewardAmount: rewardAmount,
          signupRewardType: referralEligible ? 'referral' : 'standard',
          signupRewardAppliedAt: serverTimestamp(),
          lastSignupFingerprint: safeFingerprint,
          deviceId: deviceId || antiAbuse?.deviceId || economy.deviceId || null,
          referralId: baseReferralId,
          referralLink,
          updatedAt: serverTimestamp(),
        },
        stats: {
          ...(userData.stats || {}),
          points: nextPoints,
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    if (referralEligible) {
      const refSnap = await tx.get(referrerRef);
      const refData = refSnap.exists() ? (refSnap.data() || {}) : null;

      if (refData) {
        const refCurrentPoints = normalizeProfilePoints(refData);
        const refNextPoints = refCurrentPoints + ECONOMY_RULES.referrerBonus;
        tx.set(
          referrerRef,
          {
            points: refNextPoints,
            tokens: refNextPoints,
            stats: {
              ...(refData.stats || {}),
              points: refNextPoints,
              referralCount: Number(refData.stats?.referralCount || 0) + 1,
            },
            wallet: {
              ...(refData.wallet || {}),
              points: refNextPoints,
              referralBonusCount: Number(refData.wallet?.referralBonusCount || 0) + 1,
              lastReferralBonusAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            economy: {
              ...(refData.economy || {}),
              referralBonusCount: Number(refData.economy?.referralBonusCount || 0) + 1,
              lastReferralBonusAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );

        tx.set(
          referralRecordRef,
          {
            uid,
            username: profile.username || userData.username || 'User',
            avatarURL: profile.avatarURL || userData.avatarURL || null,
            email: profile.email || userData.email || null,
            referredBy: referrer.uid,
            joinedAt: serverTimestamp(),
            status: 'active',
            rewardAmount: ECONOMY_RULES.referrerBonus,
            fingerprint: safeFingerprint,
            deviceId: deviceId || antiAbuse?.deviceId || null,
            source,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );

        tx.set(
          referralNotificationRef,
          {
            type: 'referral_joined',
            fromUid: uid,
            fromUsername: profile.username || userData.username || 'A new user',
            fromAvatarURL: profile.avatarURL || userData.avatarURL || null,
            message: `${profile.username || 'A new user'} joined using your link!`,
            read: false,
            createdAt: serverTimestamp(),
            data: {
              referralReward: ECONOMY_RULES.referrerBonus,
              rewardAmount: ECONOMY_RULES.referrerBonus,
              newUserUid: uid,
            },
          },
          { merge: true },
        );
      }
    }

    result = {
      applied: true,
      referralApplied: referralEligible,
      rewardAmount,
      referrerUid: referralEligible ? referrer.uid : null,
      blockedReferral: suspicious,
    };
  });

  return result;
}

export async function recordAdClickReward({ uid = null, guest = false }) {
  const reward = ECONOMY_RULES.popunderClickReward || 10;

  if (guest || !uid) {
    const wallet = readGuestWallet();
    const nextPoints = (Number(wallet.points) || 0) + reward;
    const nextWallet = writeGuestWallet({
      ...wallet,
      points: nextPoints,
    });
    return { success: true, reward, points: nextWallet.points, guest: true };
  }

  const userRef = doc(db, 'users', uid);
  let nextPoints = 0;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) throw new Error('User profile not found');

    const data = snap.data() || {};
    const currentPoints = normalizeProfilePoints(data);
    nextPoints = currentPoints + reward;

    tx.set(
      userRef,
      {
        points: nextPoints,
        tokens: nextPoints,
        stats: {
          ...(data.stats || {}),
          points: nextPoints,
          adClicks: (Number(data.stats?.adClicks) || 0) + 1,
        },
        wallet: {
          ...(data.wallet || {}),
          points: nextPoints,
          lastAdClickAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        economy: {
          ...(data.economy || {}),
          lastAdClickAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  });

  return { success: true, reward, points: nextPoints, guest: false };
}
