import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  increment,
  arrayUnion,
  arrayRemove,
  writeBatch,
  documentId,
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "./firebase";
import {
  normalizeRole,
  normalizeUserProfile,
  hasAtLeastRole,
  canManageRole,
  getRolePermissions,
} from "./rbac";
import {
  fetchAnimeStats,
  getAnimeLikeState,
  recordAnimeView,
  subscribeToAnimeStatsEdge,
  toggleAnimeLikeEdge,
} from "./animeStatsEdge";

const ANIME_STATS_BOOTSTRAP_TTL_MS = 10 * 1000;

const animeStatsFeeds = new Map();
const animeViewBootstrapCache = new Map();
const animeViewSubmissionPromises = new Map();

function isHiddenProfile(profile) {
  return Boolean(profile?.isBanned || profile?.isSuspended);
}

function shouldExposeProfile(profile, options = {}) {
  if (!profile) return false;
  if (options.includeHidden) return true;
  if (!isHiddenProfile(profile)) return true;

  const viewerRole = normalizeRole(options.viewerRole);
  if (hasAtLeastRole(viewerRole, "admin")) return true;
  if (options.viewerUid && profile.uid && options.viewerUid === profile.uid)
    return true;
  return false;
}

function getAnonymousViewerId() {
  if (typeof window === "undefined") return "server";

  try {
    const storageKey = "arise:edge-stats-viewer-id";
    const existing = window.localStorage.getItem(storageKey);
    if (existing) return existing;

    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return `anon-${Date.now()}`;
  }
}

function getEpisodeViewLockKey(animeId, epNum, uid) {
  const viewerKey = uid ? `user:${uid}` : `anon:${getAnonymousViewerId()}`;
  return `anime:view-lock:${animeId}:${epNum}:${viewerKey}`;
}

function writeLocalTimestamp(key, value = Date.now()) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage failures.
  }
}

function parsePositiveInteger(value, fallback = 0) {
  const num = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function markEpisodeView(animeId, epNum, uid) {
  writeLocalTimestamp(getEpisodeViewLockKey(animeId, epNum, uid));
}

function createAnimeStatsFeed(animeId) {
  const key = String(animeId);
  const state = { views: 0, likes: 0, collections: 0 };
  const listeners = new Set();
  let disposed = false;

  const emit = () => {
    if (disposed) return;
    const snapshot = { ...state };
    listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch {
        // Ignore subscriber failures.
      }
    });
  };

  const animeRef = doc(db, "anime", key);
  const applyEdgeStats = (payload = {}) => {
    const nextViews = parsePositiveInteger(payload?.views, state.views);
    const nextLikes = parsePositiveInteger(payload?.likes, state.likes);
    const nextCollections = parsePositiveInteger(
      payload?.collections,
      state.collections,
    );
    const shouldUpdateCollections =
      payload?.collections !== undefined && payload?.collections !== null;
    const changed =
      nextViews !== state.views ||
      nextLikes !== state.likes ||
      (shouldUpdateCollections && nextCollections !== state.collections);

    state.views = nextViews;
    state.likes = nextLikes;
    if (shouldUpdateCollections) {
      state.collections = nextCollections;
    }

    if (nextViews > 0) {
      animeViewBootstrapCache.set(key, { views: nextViews, ts: Date.now() });
    }

    if (changed) emit();
  };

  const unsubscribeAnime = onSnapshot(
    animeRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() || {};
        const nextCollections = parsePositiveInteger(data.collectionCount, 0);
        if (nextCollections !== state.collections) {
          state.collections = nextCollections;
          emit();
        }
      } else {
        if (state.collections !== 0) {
          state.collections = 0;
          emit();
        }
      }
    },
    () => {
      if (state.collections !== 0) {
        state.collections = 0;
        emit();
      }
    },
  );

  const unsubscribeEdge = subscribeToAnimeStatsEdge(key, applyEdgeStats);

  return {
    state,
    listeners,
    notify: emit,
    dispose() {
      disposed = true;
      unsubscribeAnime();
      unsubscribeEdge();
      listeners.clear();
    },
  };
}

export const firestoreService = {
  async getUserProfilesByUids(uids, options = {}) {
    if (!uids || !Array.isArray(uids) || uids.length === 0) return [];

    // De-duplicate uids
    const uniqueUids = [...new Set(uids)].filter(Boolean);
    if (uniqueUids.length === 0) return [];

    const usersRef = collection(db, "users");
    const profiles = [];

    // Firestore 'in' query supports maximum of 30 items
    const CHUNK_SIZE = 30;
    const chunks = [];
    for (let i = 0; i < uniqueUids.length; i += CHUNK_SIZE) {
      chunks.push(uniqueUids.slice(i, i + CHUNK_SIZE));
    }

    const chunkPromises = chunks.map(async (chunk) => {
      const q = query(usersRef, where(documentId(), "in", chunk));
      const snap = await getDocs(q);
      return snap.docs
        .map((docSnap) => {
          const profile = normalizeUserProfile(docSnap.data(), docSnap.id);
          return shouldExposeProfile(profile, options) ? profile : null;
        })
        .filter(Boolean);
    });

    const results = await Promise.all(chunkPromises);
    results.forEach((res) => profiles.push(...res));

    // Return in the original order
    const profileMap = new Map(profiles.map((p) => [p.uid, p]));
    return uids.map((uid) => profileMap.get(uid) || null).filter(Boolean);
  },

  async getUserProfile(id, options = {}) {
    if (!id) return null;

    // Primary: Get by username (neat and clean identification)
    const usersRef = collection(db, "users");
    const qUser = query(
      usersRef,
      where("username", "==", id.toLowerCase()),
      limit(1),
    );
    const userQuerySnap = await getDocs(qUser);
    if (!userQuerySnap.empty) {
      const profile = normalizeUserProfile(
        userQuerySnap.docs[0].data(),
        userQuerySnap.docs[0].id,
      );
      return shouldExposeProfile(profile, options) ? profile : null;
    }

    // Fallback: Get by UID (internal use only)
    const userRef = doc(db, "users", id);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const profile = normalizeUserProfile(userSnap.data(), id);
      return shouldExposeProfile(profile, options) ? profile : null;
    }

    return null;
  },

  generateShortId(length = 6) {
    const characters = "abcdefghijklmnopqrstuvwxyz0123456789";
    let result = "";
    for (let i = 0; i < length; i++) {
      result += characters.charAt(
        Math.floor(Math.random() * characters.length),
      );
    }
    return result;
  },

  async isUsernameAvailable(username, currentUid = null) {
    if (!username) return false;
    const usersRef = collection(db, "users");
    const q = query(
      usersRef,
      where("username", "==", username.toLowerCase()),
      limit(1),
    );
    const snap = await getDocs(q);

    if (snap.empty) return true;

    // If it exists, check if it belongs to the current user
    if (currentUid && snap.docs[0].id === currentUid) return true;

    return false;
  },

  async searchUsers(queryText, limitCount = 10, options = {}) {
    if (!queryText) return [];
    const usersRef = collection(db, "users");

    // Firestore doesn't support full-text search easily, so we use a simple range query for prefix matching
    // and exact username matching. Note: usernames should be stored in lowercase for this to work effectively.
    const q = query(
      usersRef,
      where("username", ">=", queryText.toLowerCase()),
      where("username", "<=", queryText.toLowerCase() + "\uf8ff"),
      limit(limitCount),
    );

    const snap = await getDocs(q);
    return snap.docs
      .map((doc) =>
        normalizeUserProfile({ ...doc.data(), uid: doc.id }, doc.id),
      )
      .filter((profile) => shouldExposeProfile(profile, options));
  },

  async listUsers(options = {}) {
    const { includeHidden = false, limitCount = 250 } = options;
    const usersRef = collection(db, "users");
    const q = query(usersRef, limit(limitCount));
    const snap = await getDocs(q);

    return snap.docs
      .map((docSnap) =>
        normalizeUserProfile(
          { ...docSnap.data(), uid: docSnap.id },
          docSnap.id,
        ),
      )
      .filter(
        (profile) => includeHidden || shouldExposeProfile(profile, options),
      );
  },

  async updateUserProfile(uid, data) {
    const userRef = doc(db, "users", uid);
    await setDoc(userRef, data, { merge: true });
    return await this.getUserProfile(uid);
  },

  async uploadAvatar(uid, file) {
    const storageRef = ref(
      storage,
      `avatars/${uid}/${Date.now()}_${file.name}`,
    );
    await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(storageRef);
    return downloadURL;
  },

  async uploadImageViaApi(fileOrUrl) {
    const formData = new FormData();
    formData.append("action", "upload");
    formData.append("format", "json");

    if (typeof fileOrUrl === "string") {
      formData.append("sourceUrl", fileOrUrl);
    } else {
      formData.append("source", fileOrUrl);
    }

    const response = await fetch("/api/uploads/image", {
      method: "POST",
      body: formData,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.url) {
      throw new Error(data?.error || "Failed to upload image");
    }
    return data.url;
  },

  async findUserByRegisteredId(registeredId) {
    const normalized = String(registeredId || "").trim();
    if (!normalized) return null;

    const directRef = doc(db, "users", normalized);
    const directSnap = await getDoc(directRef);
    if (directSnap.exists()) {
      return normalizeUserProfile(
        { ...directSnap.data(), uid: directSnap.id },
        directSnap.id,
      );
    }

    const usersRef = collection(db, "users");
    const customIdQuery = query(
      usersRef,
      where("customId", "==", normalized),
      limit(1),
    );
    const snap = await getDocs(customIdQuery);
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      return normalizeUserProfile(
        { ...docSnap.data(), uid: docSnap.id },
        docSnap.id,
      );
    }

    return null;
  },

  async listCrewMembers(uid) {
    if (!uid) return [];
    const crewRef = collection(db, "users", uid, "crewMembers");
    const q = query(crewRef, orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
  },

  async getCreatorStudioMeta(uid) {
    if (!uid) return null;
    const metaRef = doc(db, "users", uid, "studioMeta", "main");
    const snap = await getDoc(metaRef);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  },

  async updateCreatorStudioMeta(uid, data = {}) {
    if (!uid) throw new Error("Missing creator uid");
    const metaRef = doc(db, "users", uid, "studioMeta", "main");
    const payload = {
      ...data,
      updatedAt: serverTimestamp(),
    };
    if (Array.isArray(data.highlightOrder)) {
      payload.highlightOrder = data.highlightOrder
        .map((item) => String(item || "").trim())
        .filter(Boolean);
    }
    await setDoc(metaRef, payload, { merge: true });
    return { id: "main", ...payload };
  },

  async addCrewMember(uid, member = {}) {
    if (!uid) throw new Error("Missing creator uid");
    const crewRef = collection(db, "users", uid, "crewMembers");
    const payload = {
      name: String(member.name || "").trim(),
      role: String(member.role || "").trim(),
      registeredId: String(member.registeredId || "").trim(),
      linkedUid: member.linkedUid || null,
      avatarURL: member.avatarURL || null,
      imageSource: member.imageSource || "manual",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const refDoc = await addDoc(crewRef, payload);
    return { id: refDoc.id, ...payload };
  },

  async removeCrewMember(uid, crewMemberId) {
    if (!uid || !crewMemberId) return false;
    const crewRef = doc(db, "users", uid, "crewMembers", crewMemberId);
    await deleteDoc(crewRef);
    return true;
  },

  async updateManagedUser(actorProfile, targetUid, updates = {}) {
    if (!actorProfile?.uid || !targetUid) {
      throw new Error("Missing actor or target");
    }

    const actorRole = normalizeRole(actorProfile.role);
    const targetRef = doc(db, "users", targetUid);
    const targetSnap = await getDoc(targetRef);
    if (!targetSnap.exists()) {
      throw new Error("Target user not found");
    }

    const targetProfile = normalizeUserProfile(targetSnap.data(), targetUid);
    const roleChangeRequested =
      updates.role !== undefined &&
      normalizeRole(updates.role) !== normalizeRole(targetProfile.role);
    const nextRole = normalizeRole(updates.role ?? targetProfile.role);

    if (
      roleChangeRequested &&
      !canManageRole(actorRole, targetProfile.role, nextRole)
    ) {
      throw new Error("You are not allowed to manage this role");
    }

    if (
      !hasAtLeastRole(actorRole, "editor") &&
      actorProfile.uid !== targetUid
    ) {
      throw new Error("You are not allowed to update other users");
    }

    const restrictedKeys = ["role", "permissions", "createdAt", "uid"];
    if (!hasAtLeastRole(actorRole, "admin")) {
      restrictedKeys.push("isVerified", "isBanned", "isSuspended", "crewId");
    } else if (actorRole === "admin" && targetProfile.role === "super_admin") {
      throw new Error(
        "Super Admin accounts can only be managed by Master Admins",
      );
    }

    const sanitized = Object.entries(updates).reduce((acc, [key, value]) => {
      if (!restrictedKeys.includes(key)) {
        acc[key] = value;
      }
      return acc;
    }, {});

    const mergeUpdate = {
      ...sanitized,
      updatedAt: serverTimestamp(),
    };

    if (updates.role !== undefined) {
      mergeUpdate.role = nextRole;
      mergeUpdate.permissions = getRolePermissions(nextRole);
    }

    if (
      updates.isVerified !== undefined &&
      hasAtLeastRole(actorRole, "admin")
    ) {
      mergeUpdate.isVerified = Boolean(updates.isVerified);
    }

    if (
      updates.isBanned !== undefined &&
      hasAtLeastRole(actorRole, "moderator")
    ) {
      if (
        targetProfile.role === "admin" ||
        targetProfile.role === "super_admin"
      ) {
        throw new Error("Staff accounts cannot be banned by moderators");
      }
      mergeUpdate.isBanned = Boolean(updates.isBanned);
    }

    if (
      updates.isSuspended !== undefined &&
      hasAtLeastRole(actorRole, "moderator")
    ) {
      if (
        targetProfile.role === "admin" ||
        targetProfile.role === "super_admin"
      ) {
        throw new Error("Staff accounts cannot be suspended by moderators");
      }
      mergeUpdate.isSuspended = Boolean(updates.isSuspended);
    }

    if (
      (updates.points !== undefined || updates.tokens !== undefined) &&
      hasAtLeastRole(actorRole, "editor")
    ) {
      const nextPoints = Number(updates.points ?? updates.tokens ?? 0);
      const unlimitedUntil =
        targetProfile.wallet?.unlimitedUntil ??
        targetProfile.economy?.unlimitedUntil ??
        null;
      const dailyTasks = targetProfile.wallet?.dailyTasks ||
        targetProfile.economy?.dailyTasks || { dateKey: null, tasks: {} };
      mergeUpdate.points = nextPoints;
      mergeUpdate.tokens = nextPoints;
      mergeUpdate.stats = {
        ...(targetProfile.stats || {}),
        points: nextPoints,
      };
      mergeUpdate.wallet = {
        ...(targetProfile.wallet || {}),
        points: nextPoints,
        unlimitedUntil,
        dailyTasks,
      };
      mergeUpdate.economy = {
        ...(targetProfile.economy || {}),
        points: nextPoints,
        unlimitedUntil,
        dailyTasks,
        referralId:
          targetProfile.economy?.referralId ??
          targetProfile.referralId ??
          targetProfile.shortId ??
          targetProfile.customId ??
          null,
        referralLink:
          targetProfile.economy?.referralLink ??
          targetProfile.referralLink ??
          null,
      };
    }

    if (updates.crewId !== undefined && hasAtLeastRole(actorRole, "creator")) {
      mergeUpdate.crewId = updates.crewId || null;
    }

    await setDoc(targetRef, mergeUpdate, { merge: true });
    return this.getUserProfile(targetUid, { includeHidden: true });
  },

  async submitAdminApproval(payload = {}) {
    const { type, studioName, studioAvatar, payload: data } = payload;
    if (!type || !studioName) {
      throw new Error("Missing required fields for admin approval");
    }

    const queueRef = collection(db, "admin_approval_queue");
    const docRef = await addDoc(queueRef, {
      type,
      studioName,
      studioAvatar: studioAvatar || null,
      status: "PENDING",
      payload: data || {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Send instant notification to all Admins/Super Admins
    try {
      const usersRef = collection(db, "users");
      const usersSnap = await getDocs(usersRef);
      const admins = usersSnap.docs.filter((doc) => {
        const r = doc.data().role;
        return r === "admin" || r === "super_admin";
      });

      const title =
        type === "NEW_ANIME"
          ? "New Anime Submission Request"
          : "New Episode Upload Request";
      const message =
        type === "NEW_ANIME"
          ? `Studio "${studioName}" requested to add a new anime: "${data.title || "Unknown"}".`
          : `Studio "${studioName}" submitted Ep ${data.episodeNumber || "?"} for "${data.animeName || "Unknown"}".`;

      const notificationPromises = admins.map((adminDoc) => {
        const notifRef = collection(db, "users", adminDoc.id, "notifications");
        return addDoc(notifRef, {
          type: "admin_alert",
          title,
          message,
          read: false,
          createdAt: serverTimestamp(),
          data: {
            requestId: docRef.id,
            requestType: type,
            studioName,
            link: "/creator/dashboard",
          },
        });
      });
      await Promise.all(notificationPromises);
    } catch (err) {
      console.error(
        "[submitAdminApproval] Failed to dispatch admin notifications:",
        err,
      );
    }

    return { id: docRef.id, ...payload };
  },

  async clearApprovalHistory() {
    const queueRef = collection(db, "admin_approval_queue");
    const approvalsSnap = await getDocs(queueRef);
    const historyDocs = approvalsSnap.docs.filter((docSnap) => {
      const data = docSnap.data();
      return data.status === "APPROVED" || data.status === "REJECTED";
    });

    if (historyDocs.length === 0) return true;

    const batch = writeBatch(db);
    historyDocs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
    return true;
  },

  async getPendingApprovals() {
    const queueRef = collection(db, "admin_approval_queue");
    const q = query(
      queueRef,
      where("status", "==", "PENDING"),
      orderBy("createdAt", "desc"),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async updateApprovalStatus(requestId, status) {
    if (!requestId || !status) throw new Error("Missing required fields");
    const docRef = doc(db, "admin_approval_queue", requestId);
    await updateDoc(docRef, {
      status,
      updatedAt: serverTimestamp(),
    });
    return true;
  },

  async batchUpdateApprovalStatus(requests, status) {
    if (!requests || !Array.isArray(requests) || !status) {
      throw new Error("Missing required fields for batch update");
    }

    if (requests.length === 0) return true;

    // Firestore batch writes support up to 500 operations.
    const BATCH_LIMIT = 500;
    const chunks = [];

    for (let i = 0; i < requests.length; i += BATCH_LIMIT) {
      chunks.push(requests.slice(i, i + BATCH_LIMIT));
    }

    const promises = chunks.map(async (chunk) => {
      const batch = writeBatch(db);
      chunk.forEach((req) => {
        if (!req.id) return;
        const docRef = doc(db, "admin_approval_queue", req.id);
        batch.update(docRef, {
          status,
          updatedAt: serverTimestamp(),
        });
      });
      return batch.commit();
    });

    await Promise.all(promises);
    return true;
  },

  async broadcastNotification(actorProfile, payload = {}) {
    if (!actorProfile?.uid) throw new Error("Missing actor");
    const actorRole = normalizeRole(actorProfile.role);
    if (!hasAtLeastRole(actorRole, "moderator")) {
      throw new Error("You are not allowed to broadcast notifications");
    }

    const title = String(payload.title || "").trim();
    const message = String(payload.message || "").trim();
    if (!title || !message) {
      throw new Error("Title and message are required");
    }

    const delivery =
      Array.isArray(payload.delivery) && payload.delivery.length > 0
        ? payload.delivery
        : ["inApp"];

    const audience = payload.audience || "subscribers";
    const users = await this.listUsers({
      includeHidden: false,
      limitCount: 1000,
    });
    const recipients = users.filter((profile) => {
      const pref = profile.notificationPreferences || {};
      return pref.inApp !== false || pref.push === true;
    });

    const campaignRef = await addDoc(collection(db, "notifications"), {
      title,
      message,
      audience,
      delivery,
      senderUid: actorProfile.uid,
      senderRole: actorRole,
      recipientCount: recipients.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      status: "sent",
    });

    const targetCollection = recipients.map(async (recipient) => {
      const userNotificationRef = collection(
        db,
        "users",
        recipient.uid,
        "notifications",
      );
      await addDoc(userNotificationRef, {
        type: "broadcast",
        title,
        message,
        delivery,
        broadcastId: campaignRef.id,
        fromUid: actorProfile.uid,
        fromUsername:
          actorProfile.username || actorProfile.displayName || "Staff",
        read: false,
        createdAt: serverTimestamp(),
        data: {
          title,
          message,
          audience,
        },
      });
    });

    await Promise.all(targetCollection);
    return { id: campaignRef.id, recipientCount: recipients.length };
  },

  async updateWatchStats(
    uid,
    watchTimeSeconds,
    episodeCompleted = false,
    animeId = null,
    animeData = null,
  ) {
    const userRef = doc(db, "users", uid);
    const updates = {
      "stats.totalWatchTimeSeconds": increment(watchTimeSeconds),
    };

    if (episodeCompleted) {
      updates["stats.episodesWatched"] = increment(1);
    }

    await updateDoc(userRef, updates);

    if (animeId && animeData) {
      const watchHistoryRef = doc(
        db,
        "users",
        uid,
        "watchHistory",
        String(animeId),
      );
      const historySnap = await getDoc(watchHistoryRef);

      if (historySnap.exists()) {
        const existing = historySnap.data();
        await setDoc(watchHistoryRef, {
          ...existing,
          watchTimeSeconds: (existing.watchTimeSeconds || 0) + watchTimeSeconds,
          episodesWatched: episodeCompleted
            ? (existing.episodesWatched || 0) + 1
            : existing.episodesWatched || 0,
          lastWatched: serverTimestamp(),
          ...animeData,
        });
      } else {
        await setDoc(watchHistoryRef, {
          animeId: String(animeId),
          watchTimeSeconds: watchTimeSeconds,
          episodesWatched: episodeCompleted ? 1 : 0,
          lastWatched: serverTimestamp(),
          startedAt: serverTimestamp(),
          ...animeData,
        });
      }
    }

    return true;
  },

  async getWatchHistory(uid, limitCount = 50) {
    const historyRef = collection(db, "users", uid, "watchHistory");
    const q = query(
      historyRef,
      orderBy("lastWatched", "desc"),
      limit(limitCount),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async markAnimeStatus(uid, animeId, status, animeData = {}) {
    const statusRef = doc(db, "users", uid, "animeStatus", String(animeId));
    const userRef = doc(db, "users", uid);
    const animeRef = doc(db, "anime", String(animeId));

    const existingSnap = await getDoc(statusRef);
    const oldStatus = existingSnap.exists() ? existingSnap.data().status : null;

    if (oldStatus && oldStatus !== status) {
      await updateDoc(userRef, { [`stats.${oldStatus}Count`]: increment(-1) });
    }

    await setDoc(statusRef, {
      animeId: String(animeId),
      status,
      updatedAt: serverTimestamp(),
      ...animeData,
    });

    if (oldStatus !== status) {
      await updateDoc(userRef, { [`stats.${status}Count`]: increment(1) });
    }

    // Maintain collectionCount on anime doc (increment on first add, decrement on remove)
    try {
      if (!oldStatus && status) {
        await setDoc(
          animeRef,
          { collectionCount: increment(1) },
          { merge: true },
        );
      }
    } catch {}

    return true;
  },

  async removeAnimeStatus(uid, animeId) {
    const statusRef = doc(db, "users", uid, "animeStatus", String(animeId));
    const userRef = doc(db, "users", uid);
    const animeRef = doc(db, "anime", String(animeId));

    const existingSnap = await getDoc(statusRef);
    if (!existingSnap.exists()) return true;

    const oldStatus = existingSnap.data().status;
    await deleteDoc(statusRef);

    if (oldStatus) {
      await updateDoc(userRef, { [`stats.${oldStatus}Count`]: increment(-1) });
      try {
        await setDoc(
          animeRef,
          { collectionCount: increment(-1) },
          { merge: true },
        );
      } catch {}
    }
    return true;
  },

  async getAnimeStatus(uid, animeId) {
    const statusRef = doc(db, "users", uid, "animeStatus", String(animeId));
    const snap = await getDoc(statusRef);
    return snap.exists() ? snap.data() : null;
  },

  async getAnimesByStatus(uid, status) {
    const statusRef = collection(db, "users", uid, "animeStatus");
    const q = query(
      statusRef,
      where("status", "==", status),
      orderBy("updatedAt", "desc"),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async importAnimeStatuses(uid, entries = []) {
    const normalizedEntries = entries
      .filter((entry) => entry?.animeId && entry?.status)
      .map((entry) => ({
        animeId: String(entry.animeId),
        status: String(entry.status),
        progress: Number(entry.progress) || 0,
        score: Number(entry.score) || 0,
        repeat: Number(entry.repeat) || 0,
        notes: entry.notes || null,
        startDate: entry.startDate || null,
        finishDate: entry.finishDate || null,
        title: entry.title || null,
        coverImage: entry.coverImage || null,
        bannerImage: entry.bannerImage || null,
        genres: Array.isArray(entry.genres) ? entry.genres : [],
        format: entry.format || null,
        episodes: Number(entry.episodes) || null,
        isAdult: Boolean(entry.isAdult),
      }));

    if (normalizedEntries.length === 0) {
      return { imported: 0, skipped: entries.length };
    }

    const chunkSize = 400;
    for (let index = 0; index < normalizedEntries.length; index += chunkSize) {
      const chunk = normalizedEntries.slice(index, index + chunkSize);
      const batch = writeBatch(db);

      chunk.forEach((entry) => {
        const statusRef = doc(db, "users", uid, "animeStatus", entry.animeId);
        batch.set(
          statusRef,
          {
            ...entry,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      });

      await batch.commit();
    }

    const statusSnapshot = await getDocs(
      collection(db, "users", uid, "animeStatus"),
    );
    const counts = {
      watchingCount: 0,
      plannedCount: 0,
      completedCount: 0,
      droppedCount: 0,
      rewatchingCount: 0,
      pausedCount: 0,
    };

    statusSnapshot.docs.forEach((item) => {
      const status = String(item.data()?.status || "").toLowerCase();
      if (status === "watching") counts.watchingCount += 1;
      if (status === "planned") counts.plannedCount += 1;
      if (status === "completed") counts.completedCount += 1;
      if (status === "dropped") counts.droppedCount += 1;
      if (status === "rewatching") counts.rewatchingCount += 1;
      if (status === "paused") counts.pausedCount += 1;
    });

    const userRef = doc(db, "users", uid);
    try {
      await updateDoc(userRef, {
        "stats.watchingCount": counts.watchingCount,
        "stats.plannedCount": counts.plannedCount,
        "stats.completedCount": counts.completedCount,
        "stats.droppedCount": counts.droppedCount,
        "stats.rewatchingCount": counts.rewatchingCount,
        "stats.pausedCount": counts.pausedCount,
      });
    } catch {
      await setDoc(
        userRef,
        {
          stats: {
            watchingCount: counts.watchingCount,
            plannedCount: counts.plannedCount,
            completedCount: counts.completedCount,
            droppedCount: counts.droppedCount,
            rewatchingCount: counts.rewatchingCount,
            pausedCount: counts.pausedCount,
          },
        },
        { merge: true },
      );
    }

    return {
      imported: normalizedEntries.length,
      skipped: Math.max(0, entries.length - normalizedEntries.length),
    };
  },

  async addToWatchlist(uid, animeId, animeData) {
    const watchlistRef = doc(db, "users", uid, "watchlist", String(animeId));
    await setDoc(watchlistRef, {
      ...animeData,
      animeId: String(animeId),
      addedAt: serverTimestamp(),
    });

    const userRef = doc(db, "users", uid);
    await updateDoc(userRef, {
      "stats.watchCount": increment(1),
    });

    return true;
  },

  async removeFromWatchlist(uid, animeId) {
    const watchlistRef = doc(db, "users", uid, "watchlist", String(animeId));
    await deleteDoc(watchlistRef);

    const userRef = doc(db, "users", uid);
    await updateDoc(userRef, {
      "stats.watchCount": increment(-1),
    });

    return true;
  },

  async getWatchlist(uid) {
    const watchlistRef = collection(db, "users", uid, "watchlist");
    const q = query(watchlistRef, orderBy("addedAt", "desc"));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async isInWatchlist(uid, animeId) {
    const watchlistRef = doc(db, "users", uid, "watchlist", String(animeId));
    const snap = await getDoc(watchlistRef);
    return snap.exists();
  },

  async addToFavorites(uid, animeId, animeData) {
    const favoritesRef = doc(db, "users", uid, "favorites", String(animeId));
    await setDoc(favoritesRef, {
      ...animeData,
      animeId: String(animeId),
      addedAt: serverTimestamp(),
    });
    return true;
  },

  async removeFromFavorites(uid, animeId) {
    const favoritesRef = doc(db, "users", uid, "favorites", String(animeId));
    await deleteDoc(favoritesRef);
    return true;
  },

  async getFavorites(uid) {
    const favoritesRef = collection(db, "users", uid, "favorites");
    const q = query(favoritesRef, orderBy("addedAt", "desc"));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async isInFavorites(uid, animeId) {
    const favoritesRef = doc(db, "users", uid, "favorites", String(animeId));
    const snap = await getDoc(favoritesRef);
    return snap.exists();
  },

  async addComment(animeId, uid, commentData) {
    const commentsRef = collection(db, "anime", String(animeId), "comments");
    const docRef = await addDoc(commentsRef, {
      uid,
      text: commentData.text || "",
      createdAt: serverTimestamp(),
      likes: [],
      dislikes: [],
      spoiler: commentData.spoiler || false,
      edited: false,
      parentId: commentData.parentId || null,
      replyToUsername: commentData.replyToUsername || null,
      animeId: String(animeId),
      animeTitle: commentData.animeTitle || "Unknown Anime",
      animePoster: commentData.animePoster || null,
      // GIF support — store only id + cdn url, never the full blob
      gifId: commentData.gifId || null,
      gifUrl: commentData.gifUrl || null,
    });

    if (commentData.parentId) {
      try {
        const parentRef = doc(
          db,
          "anime",
          String(animeId),
          "comments",
          commentData.parentId,
        );
        await updateDoc(parentRef, {
          replyCount: increment(1),
        });
      } catch (err) {
        console.warn("Could not update parent reply count:", err);
      }
    }

    try {
      const userRef = doc(db, "users", uid);
      await updateDoc(userRef, {
        "stats.commentCount": increment(1),
      });
    } catch (err) {
      console.warn("Could not update user comment stats:", err);
    }

    return docRef.id;
  },

  async updateComment(animeId, commentId, text) {
    const commentRef = doc(db, "anime", String(animeId), "comments", commentId);
    await updateDoc(commentRef, {
      text,
      edited: true,
      editedAt: serverTimestamp(),
    });
    return true;
  },

  async deleteComment(animeId, commentId, authorUid) {
    const commentRef = doc(db, "anime", String(animeId), "comments", commentId);
    await deleteDoc(commentRef);

    if (authorUid) {
      try {
        const userRef = doc(db, "users", authorUid);
        await updateDoc(userRef, {
          "stats.commentCount": increment(-1),
        });
      } catch (err) {
        console.warn("Could not update user stats on delete:", err);
      }
    }

    return true;
  },

  async likeComment(animeId, commentId, uid) {
    const commentRef = doc(db, "anime", String(animeId), "comments", commentId);
    const commentSnap = await getDoc(commentRef);

    if (commentSnap.exists()) {
      const data = commentSnap.data();
      const likes = data.likes || [];
      const dislikes = data.dislikes || [];

      if (likes.includes(uid)) {
        await updateDoc(commentRef, {
          likes: arrayRemove(uid),
        });
      } else {
        await updateDoc(commentRef, {
          likes: arrayUnion(uid),
          dislikes: arrayRemove(uid),
        });

        if (data.uid !== uid) {
          const authorRef = doc(db, "users", data.uid);
          await updateDoc(authorRef, {
            "stats.likesReceived": increment(1),
          });
        }
      }
    }
    return true;
  },

  async dislikeComment(animeId, commentId, uid) {
    const commentRef = doc(db, "anime", String(animeId), "comments", commentId);
    const commentSnap = await getDoc(commentRef);

    if (commentSnap.exists()) {
      const data = commentSnap.data();
      const dislikes = data.dislikes || [];

      if (dislikes.includes(uid)) {
        await updateDoc(commentRef, {
          dislikes: arrayRemove(uid),
        });
      } else {
        await updateDoc(commentRef, {
          dislikes: arrayUnion(uid),
          likes: arrayRemove(uid),
        });
      }
    }
    return true;
  },

  async getComments(animeId, limitCount = 50) {
    const commentsRef = collection(db, "anime", String(animeId), "comments");
    const q = query(commentsRef, where("parentId", "==", null));
    const snapshot = await getDocs(q);
    const comments = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    // Sort in memory to avoid index requirement
    return comments
      .sort((a, b) => {
        const dateA = a.createdAt?.toDate
          ? a.createdAt.toDate()
          : a.createdAt?.seconds
            ? new Date(a.createdAt.seconds * 1000)
            : new Date(0);
        const dateB = b.createdAt?.toDate
          ? b.createdAt.toDate()
          : b.createdAt?.seconds
            ? new Date(b.createdAt.seconds * 1000)
            : new Date(0);
        return dateB - dateA;
      })
      .slice(0, limitCount);
  },

  async getReplies(animeId, parentId) {
    const commentsRef = collection(db, "anime", String(animeId), "comments");
    const q = query(commentsRef, where("parentId", "==", parentId));
    const snapshot = await getDocs(q);
    const replies = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    // Sort in memory to avoid index requirement
    return replies.sort((a, b) => {
      const dateA = a.createdAt?.toDate
        ? a.createdAt.toDate()
        : a.createdAt?.seconds
          ? new Date(a.createdAt.seconds * 1000)
          : new Date(0);
      const dateB = b.createdAt?.toDate
        ? b.createdAt.toDate()
        : b.createdAt?.seconds
          ? new Date(b.createdAt.seconds * 1000)
          : new Date(0);
      return dateA - dateB;
    });
  },

  subscribeToComments(animeId, callback) {
    const commentsRef = collection(db, "anime", String(animeId), "comments");
    const q = query(commentsRef, where("parentId", "==", null));

    return onSnapshot(q, (snapshot) => {
      const comments = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      // Sort in memory to avoid index requirement
      const sortedComments = comments
        .sort((a, b) => {
          const dateA = a.createdAt?.toDate
            ? a.createdAt.toDate()
            : a.createdAt?.seconds
              ? new Date(a.createdAt.seconds * 1000)
              : new Date(0);
          const dateB = b.createdAt?.toDate
            ? b.createdAt.toDate()
            : b.createdAt?.seconds
              ? new Date(b.createdAt.seconds * 1000)
              : new Date(0);
          return dateB - dateA;
        })
        .slice(0, 50);

      callback(sortedComments);
    });
  },

  async reportComment(animeId, commentId, uid, reason) {
    const reportsRef = collection(db, "reports");
    await addDoc(reportsRef, {
      type: "comment",
      animeId: String(animeId),
      commentId,
      reportedBy: uid,
      reason,
      createdAt: serverTimestamp(),
      status: "pending",
    });
    return true;
  },

  async getRecentComments(limitCount = 10) {
    const { collectionGroup, query, limit, getDocs } =
      await import("firebase/firestore");
    const commentsRef = collectionGroup(db, "comments");
    const q = query(
      commentsRef,
      limit(100), // Fetch more to allow in-memory sorting
    );

    try {
      const snapshot = await getDocs(q);
      const comments = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      // Sort in memory and filter replies if possible
      return comments
        .filter((c) => !c.parentId) // Only top-level comments
        .sort((a, b) => {
          const dateA = a.createdAt?.toDate
            ? a.createdAt.toDate()
            : a.createdAt?.seconds
              ? new Date(a.createdAt.seconds * 1000)
              : new Date(0);
          const dateB = b.createdAt?.toDate
            ? b.createdAt.toDate()
            : b.createdAt?.seconds
              ? new Date(b.createdAt.seconds * 1000)
              : new Date(0);
          return dateB - dateA;
        })
        .slice(0, limitCount);
    } catch (error) {
      console.error("Error fetching recent comments:", error);
      return [];
    }
  },

  async getUserReferrals(uid) {
    const referralsRef = collection(db, "users", uid, "referrals");
    const q = query(referralsRef, orderBy("joinedAt", "desc"));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async addReferral(referrerUid, referredUser) {
    const { doc, getDoc, setDoc, updateDoc, serverTimestamp, increment } =
      await import("firebase/firestore");

    try {
      const referralRef = doc(
        db,
        "users",
        referrerUid,
        "referrals",
        referredUser.uid,
      );
      const referrerRef = doc(db, "users", referrerUid);
      const referredUserRef = doc(db, "users", referredUser.uid);

      // 1. Check if this specific referral record already exists
      const referralSnap = await getDoc(referralRef);
      if (referralSnap.exists()) {
        console.log("Referral already recorded");
        return false;
      }

      // 2. Check if referred user was already referred by someone ELSE
      const referredUserSnap = await getDoc(referredUserRef);
      if (
        referredUserSnap.exists() &&
        referredUserSnap.data().referredBy &&
        referredUserSnap.data().referredBy !== referrerUid
      ) {
        console.log("User already referred by someone else");
        return false;
      }

      // 3. Check if referrer exists
      const referrerSnap = await getDoc(referrerRef);
      if (!referrerSnap.exists()) {
        console.log("Referrer not found");
        return false;
      }

      // 4. Create the referral document
      await setDoc(referralRef, {
        uid: referredUser.uid,
        username: referredUser.username || referredUser.displayName || "User",
        avatarURL: referredUser.avatarURL || referredUser.photoURL || null,
        email: referredUser.email || null,
        joinedAt: serverTimestamp(),
        status: "active",
      });

      // 5. Update referrer stats (add points and increment referral count)
      await updateDoc(referrerRef, {
        "stats.referralCount": increment(1),
        "stats.points": increment(10),
        points: increment(10),
        tokens: increment(10),
        "wallet.points": increment(10),
        "economy.points": increment(10),
      });

      // 6. Update referred user's profile to mark them as referred (use setDoc with merge for new users)
      await setDoc(
        referredUserRef,
        {
          referredBy: referrerUid,
        },
        { merge: true },
      );

      // 7. Automatically make them friends (follow each other)
      await this.followUser(referrerUid, referredUser.uid);
      await this.followUser(referredUser.uid, referrerUid);

      // 8. Send notification to referrer
      await this.sendNotification(referrerUid, {
        type: "referral_joined",
        fromUid: referredUser.uid,
        fromUsername:
          referredUser.username || referredUser.displayName || "A new user",
        fromAvatarURL: referredUser.avatarURL || referredUser.photoURL || null,
        message: `${referredUser.username || "A new user"} joined using your link! You are now friends.`,
      });

      console.log(
        "Referral successfully added and friends linked! Referrer:",
        referrerUid,
        "Referred:",
        referredUser.uid,
      );
      return true;
    } catch (error) {
      console.error("Referral failed:", error.message);
      return false;
    }
  },

  async getReferralStats(uid) {
    const userRef = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const stats = userSnap.data().stats || {};
      return {
        totalReferrals: stats.referralCount || 0,
        referredBy: userSnap.data().referredBy || null,
      };
    }

    return { totalReferrals: 0, referredBy: null };
  },

  async validateReferralCode(referralCode) {
    if (!referralCode) return { valid: false };

    const normalizedCode = String(referralCode).trim();
    const usersRef = collection(db, "users");

    const lookups = [
      { field: "referralId", value: normalizedCode },
      { field: "shortId", value: normalizedCode },
      { field: "customId", value: normalizedCode },
      { field: "username", value: normalizedCode.toLowerCase() },
    ];

    for (const lookup of lookups) {
      const qUser = query(
        usersRef,
        where(lookup.field, "==", lookup.value),
        limit(1),
      );
      const userQuerySnap = await getDocs(qUser);

      if (!userQuerySnap.empty) {
        const userData = userQuerySnap.docs[0].data();
        return {
          valid: true,
          referrer: {
            uid: userQuerySnap.docs[0].id,
            username: userData.username,
            avatarURL: userData.avatarURL,
            referralId:
              userData.referralId ||
              userData.shortId ||
              userData.customId ||
              null,
          },
        };
      }
    }

    // Fallback: Try by UID
    const userRef = doc(db, "users", normalizedCode);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const userData = userSnap.data();
      return {
        valid: true,
        referrer: {
          uid: normalizedCode,
          username: userData.username,
          avatarURL: userData.avatarURL,
          referralId:
            userData.referralId ||
            userData.shortId ||
            userData.customId ||
            null,
        },
      };
    }

    return { valid: false };
  },

  async trackUserActivity(uid, activityType, data = {}) {
    const activityRef = collection(db, "users", uid, "activities");
    await addDoc(activityRef, {
      type: activityType,
      data,
      timestamp: serverTimestamp(),
    });
    return true;
  },

  async getUserActivities(uid, limitCount = 20) {
    const activitiesRef = collection(db, "users", uid, "activities");
    const q = query(
      activitiesRef,
      orderBy("timestamp", "desc"),
      limit(limitCount),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async followUser(followerUid, targetUid) {
    const followerFollowingRef = doc(
      db,
      "users",
      followerUid,
      "following",
      targetUid,
    );
    const targetFollowersRef = doc(
      db,
      "users",
      targetUid,
      "followers",
      followerUid,
    );

    const followerRef = doc(db, "users", followerUid);
    const targetRef = doc(db, "users", targetUid);

    await setDoc(followerFollowingRef, {
      uid: targetUid,
      followedAt: serverTimestamp(),
    });

    await setDoc(targetFollowersRef, {
      uid: followerUid,
      followedAt: serverTimestamp(),
    });

    await updateDoc(followerRef, {
      "stats.followingCount": increment(1),
    });

    await updateDoc(targetRef, {
      "stats.followersCount": increment(1),
    });

    return true;
  },

  async unfollowUser(followerUid, targetUid) {
    const followerFollowingRef = doc(
      db,
      "users",
      followerUid,
      "following",
      targetUid,
    );
    const targetFollowersRef = doc(
      db,
      "users",
      targetUid,
      "followers",
      followerUid,
    );

    const followerRef = doc(db, "users", followerUid);
    const targetRef = doc(db, "users", targetUid);

    await deleteDoc(followerFollowingRef);
    await deleteDoc(targetFollowersRef);

    await updateDoc(followerRef, {
      "stats.followingCount": increment(-1),
    });

    await updateDoc(targetRef, {
      "stats.followersCount": increment(-1),
    });

    return true;
  },

  async isFollowing(followerUid, targetUid) {
    if (!followerUid || !targetUid) return false;
    const followingRef = doc(db, "users", followerUid, "following", targetUid);
    const snap = await getDoc(followingRef);
    return snap.exists();
  },

  async getFollowers(uid) {
    const followersRef = collection(db, "users", uid, "followers");
    const q = query(followersRef, orderBy("followedAt", "desc"));
    const snapshot = await getDocs(q);

    const followerIds = snapshot.docs.map((doc) => doc.id);
    return await this.getUserProfilesByUids(followerIds);
  },

  async getFollowing(uid) {
    const followingRef = collection(db, "users", uid, "following");
    const q = query(followingRef, orderBy("followedAt", "desc"));
    const snapshot = await getDocs(q);

    const followingIds = snapshot.docs.map((doc) => doc.id);
    return await this.getUserProfilesByUids(followingIds);
  },

  async sendNotification(targetUid, notificationData) {
    const notificationsRef = collection(
      db,
      "users",
      targetUid,
      "notifications",
    );

    // Clean notificationData to remove undefined values
    const cleanedData = Object.entries(notificationData).reduce(
      (acc, [key, value]) => {
        if (value !== undefined) {
          acc[key] = value;
        }
        return acc;
      },
      {},
    );

    const docRef = await addDoc(notificationsRef, {
      ...cleanedData,
      createdAt: serverTimestamp(),
      read: false,
    });
    return docRef.id;
  },

  async sendFriendRequest(fromUser, toUid) {
    // 1. Check if already friends
    const isFriends = await this.isFollowing(fromUser.uid, toUid);
    if (isFriends) return { success: false, message: "Already friends" };

    // 2. Check if a request is already sent
    const isSent = await this.isFriendRequestSent(fromUser.uid, toUid);
    if (isSent) return { success: false, message: "Request already sent" };

    // 3. Make requester follow the target immediately (adds to Fans of target)
    await this.followUser(fromUser.uid, toUid);

    // 4. Send notification
    await this.sendNotification(toUid, {
      type: "friend_request",
      fromUid: fromUser.uid,
      fromUsername: fromUser.username,
      fromAvatarURL: fromUser.avatarURL || null,
      message: `${fromUser.username} sent you a friend request!`,
    });

    return { success: true };
  },

  async isFriendRequestSent(fromUid, toUid) {
    if (!fromUid || !toUid) return false;
    const notificationsRef = collection(db, "users", toUid, "notifications");
    const q = query(
      notificationsRef,
      where("type", "==", "friend_request"),
      where("fromUid", "==", fromUid),
      where("read", "==", false),
    );
    const snap = await getDocs(q);
    return !snap.empty;
  },

  async acceptFriendRequest(notificationId, targetUid, fromUid) {
    // 1. Mark as read
    await this.markNotificationAsRead(targetUid, notificationId);

    // 2. Target follows back (completes the Friend connection)
    await this.followUser(targetUid, fromUid);

    // 3. Increment friendsCount for both users
    const targetRef = doc(db, "users", targetUid);
    const fromRef = doc(db, "users", fromUid);

    await updateDoc(targetRef, {
      "stats.friendsCount": increment(1),
    });
    await updateDoc(fromRef, {
      "stats.friendsCount": increment(1),
    });

    // 4. Send confirmation notification to the requester
    const targetProfile = await this.getUserProfile(targetUid);
    await this.sendNotification(fromUid, {
      type: "friend_request_accepted",
      fromUid: targetUid,
      fromUsername: targetProfile.username,
      fromAvatarURL: targetProfile.avatarURL || null,
      message: `${targetProfile.username} accepted your friend request!`,
    });

    return true;
  },

  async rejectFriendRequest(notificationId, targetUid) {
    // Just mark as read/deleted
    await this.markNotificationAsRead(targetUid, notificationId);
    return true;
  },

  async getNotifications(uid, limitCount = 20) {
    const notificationsRef = collection(db, "users", uid, "notifications");
    const q = query(
      notificationsRef,
      orderBy("createdAt", "desc"),
      limit(limitCount),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  },

  async getGlobalBroadcasts(limitCount = 50) {
    const globalRef = collection(db, "notifications");
    const q = query(globalRef, orderBy("createdAt", "desc"), limit(limitCount));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        type: "broadcast",
        isGlobal: true,
        title: data.title || "Announcement",
        message: data.message || "",
        fromUsername: "Staff",
        read: false,
        createdAt: data.createdAt,
        ...data,
      };
    });
  },

  subscribeToNotifications(uid, callback, limitCount = 20) {
    if (!uid || typeof callback !== "function") return () => {};

    const notificationsRef = collection(db, "users", uid, "notifications");
    const q = query(
      notificationsRef,
      orderBy("createdAt", "desc"),
      limit(limitCount),
    );

    return onSnapshot(q, (snapshot) => {
      callback(
        snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })),
        snapshot.docChanges(),
      );
    });
  },

  async markNotificationAsRead(uid, notificationId) {
    const notificationRef = doc(
      db,
      "users",
      uid,
      "notifications",
      notificationId,
    );
    await updateDoc(notificationRef, {
      read: true,
    });
    return true;
  },

  async deleteNotification(uid, notificationId) {
    const notificationRef = doc(
      db,
      "users",
      uid,
      "notifications",
      notificationId,
    );
    await deleteDoc(notificationRef);
    return true;
  },

  async batchDeleteNotifications(uid, notificationIds) {
    if (!uid || !notificationIds || notificationIds.length === 0) return true;

    // Firestore batch writes support up to 500 operations.
    const BATCH_LIMIT = 500;
    const chunks = [];

    for (let i = 0; i < notificationIds.length; i += BATCH_LIMIT) {
      chunks.push(notificationIds.slice(i, i + BATCH_LIMIT));
    }

    const promises = chunks.map(async (chunk) => {
      const batch = writeBatch(db);
      chunk.forEach((notificationId) => {
        const notificationRef = doc(
          db,
          "users",
          uid,
          "notifications",
          notificationId,
        );
        // We can just delete the document without marking it as read
        batch.delete(notificationRef);
      });
      return batch.commit();
    });

    await Promise.all(promises);
    return true;
  },

  async getAnimeListCount(animeId) {
    try {
      const animeRef = doc(db, "anime", String(animeId));
      const snap = await getDoc(animeRef);
      if (snap.exists()) return snap.data().collectionCount || 0;
      return 0;
    } catch (e) {
      return 0;
    }
  },

  // ── Anime stats (views, likes, collections) realtime ──────────────────────

  subscribeToAnimeStats(animeId, callback) {
    if (!animeId || typeof callback !== "function") return () => {};

    const key = String(animeId);
    let feed = animeStatsFeeds.get(key);

    if (!feed) {
      feed = createAnimeStatsFeed(key);
      const cached = animeViewBootstrapCache.get(key);
      if (cached && Date.now() - cached.ts < ANIME_STATS_BOOTSTRAP_TTL_MS) {
        feed.state.views = Math.max(feed.state.views, cached.views || 0);
      }
      animeStatsFeeds.set(key, feed);
    }

    feed.listeners.add(callback);
    try {
      callback({ ...feed.state });
    } catch {
      // Ignore subscriber failures.
    }

    return () => {
      const currentFeed = animeStatsFeeds.get(key);
      if (!currentFeed) return;
      currentFeed.listeners.delete(callback);
      if (currentFeed.listeners.size === 0) {
        currentFeed.dispose();
        animeStatsFeeds.delete(key);
      }
    };
  },

  async trackEpisodeView(
    animeId,
    epNum,
    uid,
    fallbackViews = 0,
    fallbackEpisodeViews = 0,
  ) {
    const safeAnimeId = String(animeId || "").trim();
    const safeEpNum = parsePositiveInteger(epNum, 0);
    const safeFallbackViews = parsePositiveInteger(fallbackViews, 0);
    const safeFallbackEpisodeViews = parsePositiveInteger(
      fallbackEpisodeViews,
      0,
    );

    if (!safeAnimeId || safeEpNum <= 0) {
      return {
        counted: false,
        views: safeFallbackViews,
        episodeViews: safeFallbackEpisodeViews,
      };
    }

    const submissionKey = getEpisodeViewLockKey(
      safeAnimeId,
      safeEpNum,
      uid || null,
    );
    const existingPromise = animeViewSubmissionPromises.get(submissionKey);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      try {
        const feed = animeStatsFeeds.get(safeAnimeId);
        const result = await recordAnimeView(safeAnimeId, {
          epNum: safeEpNum,
          uid: uid || null,
          fallbackViews: safeFallbackViews,
          fallbackEpisodeViews: safeFallbackEpisodeViews,
          fallbackLikes: parsePositiveInteger(feed?.state?.likes, 0),
          fallbackCollections: parsePositiveInteger(
            feed?.state?.collections,
            0,
          ),
        });

        const nextViews = parsePositiveInteger(
          result?.views,
          safeFallbackViews,
        );
        const nextEpisodeViews = parsePositiveInteger(
          result?.episodeViews,
          safeFallbackEpisodeViews,
        );
        animeViewBootstrapCache.set(safeAnimeId, {
          views: nextViews,
          ts: Date.now(),
        });

        if (feed) {
          if (nextViews > parsePositiveInteger(feed.state.views, 0)) {
            feed.state.views = nextViews;
            feed.notify?.();
          }
        }

        if (result?.counted || result?.reason === "locked") {
          markEpisodeView(safeAnimeId, safeEpNum, uid || null);
        }

        return {
          counted: result?.counted === true,
          views: nextViews,
          episodeViews: nextEpisodeViews,
          reason: result?.reason || null,
        };
      } catch {
        return {
          counted: false,
          views: Number.isFinite(Number(fallbackViews))
            ? Math.max(0, Number(fallbackViews))
            : 0,
          episodeViews: safeFallbackEpisodeViews,
        };
      } finally {
        animeViewSubmissionPromises.delete(submissionKey);
      }
    })();

    animeViewSubmissionPromises.set(submissionKey, promise);
    return promise;
  },
  async toggleAnimeLike(animeId, uid) {
    try {
      const safeAnimeId = String(animeId || "").trim();
      const feed = animeStatsFeeds.get(safeAnimeId);
      const result = await toggleAnimeLikeEdge(safeAnimeId, uid, {
        fallbackViews: parsePositiveInteger(feed?.state?.views, 0),
        fallbackLikes: parsePositiveInteger(feed?.state?.likes, 0),
        fallbackCollections: parsePositiveInteger(feed?.state?.collections, 0),
      });

      const nextLikes = parsePositiveInteger(
        result?.likes,
        parsePositiveInteger(feed?.state?.likes, 0),
      );
      if (feed) {
        feed.state.likes = nextLikes;
        feed.notify?.();
      }

      return { liked: result?.liked === true, likes: nextLikes, ok: true };
    } catch (e) {
      return { liked: false, ok: false };
    }
  },

  async getUserAnimeLiked(animeId, uid) {
    try {
      return await getAnimeLikeState(animeId, uid);
    } catch {
      return false;
    }
  },

  async deleteOldNotifications(uid, daysOld = 15) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);

    const notificationsRef = collection(db, "users", uid, "notifications");
    const q = query(notificationsRef, where("createdAt", "<", cutoffDate));
    const snapshot = await getDocs(q);

    const deletePromises = snapshot.docs.map((doc) => deleteDoc(doc.ref));
    await Promise.all(deletePromises);

    return snapshot.docs.length;
  },
};
