"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useAuth } from "@/components/providers/AuthContext";
import { db } from "@/lib/firebase";
import {
  doc,
  collection,
  onSnapshot,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { firestoreService } from "@/lib/firestoreService";
import { calculateLocalStats } from "@/utils/statsCalculator";
import Navbarcomponent from "@/components/navbar/Navbar";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { RoleBadge } from "@/components/admin/RoleBadge";
import {
  getAssignableRoles,
  getRolePermissions,
  normalizeRole,
  normalizeUserProfile,
  ROLE_LABELS,
} from "@/lib/rbac";
import ProfileAdminSurface from "@/components/profile/ProfileAdminSurface";
import CreatorStudioPanel from "@/components/profile/CreatorStudioPanel";
import { useSettings } from "@/lib/store";
import { filterContentList, isAdultContent } from "@/lib/contentFilter";
import BrandBufferLoader from "@/components/BrandBufferLoader";
import BrandSpinner from "@/components/BrandSpinner";

const AVATAR_CATEGORIES = {
  default: [], // Handled dynamically in component
  anime: [], // Handled dynamically in component
  pixel: Array.from(
    { length: 12 },
    (_, i) => `https://api.dicebear.com/9.x/pixel-art/svg?seed=${i + 20}`,
  ),
  lorelei: Array.from(
    { length: 12 },
    (_, i) => `https://api.dicebear.com/9.x/lorelei/svg?seed=${i + 20}`,
  ),
  bottts: Array.from(
    { length: 12 },
    (_, i) => `https://api.dicebear.com/9.x/bottts/svg?seed=${i + 20}`,
  ),
  funEmoji: Array.from(
    { length: 12 },
    (_, i) => `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${i + 20}`,
  ),
  notionists: Array.from(
    { length: 12 },
    (_, i) => `https://api.dicebear.com/9.x/notionists/svg?seed=${i + 20}`,
  ),
};

function normalizeStudioKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function resolveCreatorStudioName(profile) {
  return String(
    profile?.studioName || profile?.username || profile?.name || "",
  ).trim();
}

const getAnilistProxy = () => {
  if (typeof window !== "undefined") {
    const host = window.location.host || "";
    if (host.includes("aniflix.uno") && !host.includes("arise.aniflix.uno")) {
      return "https://arise.aniflix.uno/api/anilist/proxy";
    }
  }
  return "/api/anilist/proxy";
};

const getAnilistUrl = () => {
  if (typeof window !== "undefined") {
    const host = window.location.host || "";
    if (host.includes("aniflix.uno") && !host.includes("arise.aniflix.uno")) {
      return "https://arise.aniflix.uno/api/anilist/proxy";
    }
  }
  return "https://graphql.anilist.co";
};

const fetchAniList = async (query, variables) => {
  const executeFetch = async (isProxy) => {
    const targetUrl = isProxy ? getAnilistProxy() : getAnilistUrl();
    const isGet = targetUrl.startsWith("http") && targetUrl.includes("arise.aniflix.uno");
    const fetchUrl = isGet
      ? `${targetUrl}?query=${encodeURIComponent(query)}&variables=${encodeURIComponent(JSON.stringify(variables || {}))}`
      : targetUrl;

    return await fetch(fetchUrl, {
      method: isGet ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        ...(!isGet && { "Content-Type": "application/json" }),
      },
      ...(!isGet && { body: JSON.stringify({ query, variables }) }),
    });
  };

  try {
    const response = await executeFetch(true);

    let data = null;
    try {
      data = await response.json();
    } catch {
      // failed to parse
    }

    const isBlocked = response.status === 403 ||
      (data?.errors && data.errors.some(err =>
        String(err.message || "").toLowerCase().includes("block") || err.status === 403
      ));

    if (isBlocked || !response.ok || !data) {
      console.warn("AniList proxy blocked or failed. Querying AniList API directly from client...");
      const directResponse = await executeFetch(false);
      return await directResponse.json();
    }

    return data;
  } catch (error) {
    console.warn("AniList proxy error, falling back to direct AniList API query:", error);
    const directResponse = await executeFetch(false);
    return await directResponse.json();
  }
};

export default function UserProfilePage() {
  const router = useRouter();
  const { username } = useParams();
  const searchParams = useSearchParams();
  const {
    user: authUser,
    userProfile: currentUser,
    loading: authLoading,
    updateUserProfile,
  } = useAuth();
  const currentUserUid = currentUser?.uid || null;
  const hideAdultContent = useSettings(
    (state) => state.settings?.hideAdultContent ?? false,
  );
  const fileInputRef = useRef(null);
  const viewerPermissions = getRolePermissions(currentUser?.role);

  const [targetProfile, setTargetProfile] = useState(null);
  const [animeAvatars, setAnimeAvatars] = useState([]);
  const [avatarAnimeQuery, setAvatarAnimeQuery] = useState("");
  const [avatarAnimeResults, setAvatarAnimeResults] = useState([]);
  const [searchingAvatarAnime, setSearchingAvatarAnime] = useState(false);
  const [selectedAvatarAnime, setSelectedAvatarAnime] = useState(null);
  const [loadingAvatarCharacters, setLoadingAvatarCharacters] = useState(false);
  const [watchlist, setWatchlist] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [creatorContent, setCreatorContent] = useState([]);
  const [crewMembers, setCrewMembers] = useState([]);
  const [creatorStudioMeta, setCreatorStudioMeta] = useState(null);
  const [creatorStudioLoading, setCreatorStudioLoading] = useState(false);
  const [creatorStudioVersion, setCreatorStudioVersion] = useState(0);
  const [watchHistory, setWatchHistory] = useState([]);
  const [watchingList, setWatchingList] = useState([]);
  const [plannedList, setPlannedList] = useState([]);
  const [completedList, setCompletedList] = useState([]);
  const [droppedList, setDroppedList] = useState([]);
  const [rewatchingList, setRewatchingList] = useState([]);
  const [pausedList, setPausedList] = useState([]);
  const [localStats, setLocalStats] = useState({
    totalWatchTimeSeconds: 0,
    episodesWatched: 0,
    completedCount: 0,
  });
  const [followers, setFollowers] = useState([]);
  const [following, setFollowing] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [isFollowing, setIsFollowing] = useState(false);

  const mutualFriends = following.filter((f) =>
    followers.some((fol) => fol.uid === f.uid),
  );
  const [isRequestSent, setIsRequestSent] = useState(false);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("watching");
  const [isEditing, setIsEditing] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [editUsername, setEditUsername] = useState("");
  const [editName, setEditName] = useState("");
  const [usernameAvailable, setUsernameAvailable] = useState(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [editAvatarURL, setEditAvatarURL] = useState("");
  const [editBannerURL, setEditBannerURL] = useState("");
  const [editBio, setEditBio] = useState("");
  const [customAvatarURL, setCustomAvatarURL] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showBannerSearch, setShowBannerSearch] = useState(false);
  const [bannerSearchQuery, setBannerSearchQuery] = useState("");
  const [bannerSearchResults, setBannerSearchResults] = useState([]);
  const [searchingBanner, setSearchingBanner] = useState(false);
  const [selectedAnime, setSelectedAnime] = useState(null);
  const [selectedAvatarCategory, setSelectedAvatarCategory] = useState("anime");
  const [showFollowersModal, setShowFollowersModal] = useState(false);
  const [showFollowingModal, setShowFollowingModal] = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(true);
  const [managementRole, setManagementRole] = useState("user");
  const [managementTokens, setManagementTokens] = useState("0");
  const [managementCrewId, setManagementCrewId] = useState("");
  const [managementVerified, setManagementVerified] = useState(false);
  const [managementBanned, setManagementBanned] = useState(false);
  const [managementSuspended, setManagementSuspended] = useState(false);
  const [adminBroadcastTitle, setAdminBroadcastTitle] = useState("");
  const [adminBroadcastMessage, setAdminBroadcastMessage] = useState("");
  const [adminBroadcastInApp, setAdminBroadcastInApp] = useState(true);
  const [adminBroadcastPush, setAdminBroadcastPush] = useState(false);
  const [sendingAdminBroadcast, setSendingAdminBroadcast] = useState(false);

  const [friendSearchQuery, setFriendSearchQuery] = useState("");
  const [friendSearchResults, setFriendSearchResults] = useState([]);
  const [searchingFriends, setSearchingFriends] = useState(false);
  const isAnyModalOpen =
    isEditing ||
    showFollowersModal ||
    showFollowingModal ||
    Boolean(selectedAnime);

  const isOwner =
    currentUser &&
    targetProfile &&
    (currentUser.uid === targetProfile.uid ||
      currentUser.username?.toLowerCase() ===
        targetProfile.username?.toLowerCase());
  const canManageTargetProfile = Boolean(
    targetProfile &&
    currentUser &&
    !isOwner &&
    (viewerPermissions.canEditUserContent ||
      viewerPermissions.canEditAnyUser ||
      viewerPermissions.canModerateContent),
  );
  const canUseAdminTools = Boolean(
    targetProfile &&
    currentUser &&
    (viewerPermissions.canEditUserContent ||
      viewerPermissions.canEditAnyUser ||
      viewerPermissions.canBanUsers ||
      viewerPermissions.canSuspendUsers ||
      viewerPermissions.canAssignRoles ||
      viewerPermissions.canBroadcast),
  );
  const activeProfileUid = isOwner ? currentUser?.uid : targetProfile?.uid;
  const isCreatorProfile = normalizeRole(targetProfile?.role) === "creator";
  const canManageStudio = Boolean(isCreatorProfile && isOwner);
  const creatorHighlightOrder = useMemo(
    () =>
      Array.isArray(creatorStudioMeta?.highlightOrder)
        ? creatorStudioMeta.highlightOrder
            .map((item) => String(item || "").trim())
            .filter(Boolean)
        : [],
    [creatorStudioMeta?.highlightOrder],
  );

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (editUsername && editUsername !== targetProfile?.username) {
        setCheckingUsername(true);
        const available = await firestoreService.isUsernameAvailable(
          editUsername,
          currentUser?.uid,
        );
        setUsernameAvailable(available);
        setCheckingUsername(false);
      } else {
        setUsernameAvailable(null);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [editUsername, targetProfile, currentUser?.uid]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (friendSearchQuery.trim()) {
        setSearchingFriends(true);
        const results = await firestoreService.searchUsers(friendSearchQuery);
        setFriendSearchResults(results);
        setSearchingFriends(false);
      } else {
        setFriendSearchResults([]);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [friendSearchQuery]);

  useEffect(() => {
    if (!targetProfile) return;
    setManagementRole(normalizeRole(targetProfile.role));
    setManagementTokens(
      String(targetProfile.points ?? targetProfile.tokens ?? 0),
    );
    setManagementCrewId(targetProfile.crewId || "");
    setManagementVerified(Boolean(targetProfile.isVerified));
    setManagementBanned(Boolean(targetProfile.isBanned));
    setManagementSuspended(Boolean(targetProfile.isSuspended));
  }, [
    targetProfile,
    targetProfile?.uid,
    targetProfile?.role,
    targetProfile?.points,
    targetProfile?.tokens,
    targetProfile?.crewId,
    targetProfile?.isVerified,
    targetProfile?.isBanned,
    targetProfile?.isSuspended,
  ]);

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab) {
      setActiveTab(tab);
      // Wait a moment for the profile and content to load before scrolling
      setTimeout(() => {
        const tabList = document.querySelector("[data-profile-tabs]");
        if (tabList) {
          tabList.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 1000);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!username) return;
    setLoadingData(true);
    let cancelled = false;
    let cleanupProfileListeners = () => {};

    const fetchProfile = async () => {
      const profile = await firestoreService.getUserProfile(username);
      if (cancelled) return;
      if (profile) {
        setTargetProfile(profile);
        setEditUsername(profile.username || "");
        setEditName(profile.name || profile.displayName || "");
        setEditAvatarURL(profile.avatarURL || "");
        setEditBannerURL(profile.bannerURL || "");
        setEditBio(profile.bio || "");
        setLoadingData(false);

        // Setup real-time listeners using the resolved UID
        const userId = profile.uid;

        const unsubscribeProfile = onSnapshot(
          doc(db, "users", userId),
          (docSnap) => {
            if (docSnap.exists()) {
              const updatedProfile = normalizeUserProfile(
                docSnap.data(),
                docSnap.id,
              );
              setTargetProfile(updatedProfile);
            }
          },
        );

        const statusRef = collection(db, "users", userId, "animeStatus");
        const unsubscribeStatus = onSnapshot(statusRef, (snapshot) => {
          const items = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
          }));
          const watching = items.filter((i) => i.status === "watching");
          const planned = items.filter((i) => i.status === "planned");
          const completed = items.filter((i) => i.status === "completed");
          const dropped = items.filter((i) => i.status === "dropped");
          const rewatching = items.filter((i) => i.status === "rewatching");
          const paused = items.filter((i) => i.status === "paused");

          setWatchingList(watching);
          setPlannedList(planned);
          setCompletedList(completed);
          setDroppedList(dropped);
          setRewatchingList(rewatching);
          setPausedList(paused);
        });

        let unsubscribeIsFollowing = () => {};
        if (currentUserUid) {
          unsubscribeIsFollowing = onSnapshot(
            doc(db, "users", currentUserUid, "following", userId),
            (doc) => {
              setIsFollowing(doc.exists());
            },
          );

          // Also check for pending friend request
          const checkRequest = async () => {
            const sent = await firestoreService.isFriendRequestSent(
              currentUserUid,
              userId,
            );
            if (!cancelled) setIsRequestSent(sent);
          };
          checkRequest();

          // If owner, listen for friend requests
          if (currentUserUid === userId) {
            const q = query(
              collection(db, "users", userId, "notifications"),
              where("type", "==", "friend_request"),
              where("read", "==", false),
            );
            const unsubscribeReqs = onSnapshot(q, (snap) => {
              setFriendRequests(
                snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
              );
            });
            const previousCleanup = unsubscribeIsFollowing;
            unsubscribeIsFollowing = () => {
              previousCleanup();
              unsubscribeReqs();
            };
          }
        }

        cleanupProfileListeners = () => {
          unsubscribeProfile();
          unsubscribeStatus();
          unsubscribeIsFollowing();
        };
      } else {
        toast.error("User not found");
        router.push("/");
      }
    };

    fetchProfile();
    return () => {
      cancelled = true;
      cleanupProfileListeners();
    };
  }, [username, currentUserUid, router]);

  useEffect(() => {
    const fetchMisc = async () => {
      if (!targetProfile?.uid) return;
      const userId = targetProfile.uid;
      if (isCreatorProfile) {
        const referralsData = isOwner
          ? await firestoreService.getUserReferrals(userId)
          : [];
        setWatchHistory([]);
        setReferrals(referralsData);
        return;
      }
      const [historyData, referralsData] = await Promise.all([
        firestoreService.getWatchHistory(userId),
        isOwner
          ? firestoreService.getUserReferrals(userId)
          : Promise.resolve([]),
      ]);
      setWatchHistory(historyData);
      setReferrals(referralsData);
    };
    fetchMisc();
  }, [targetProfile?.uid, isOwner, isCreatorProfile]);

  useEffect(() => {
    const controller = new AbortController();

    const fetchCreatorData = async () => {
      if (
        !targetProfile?.uid ||
        normalizeRole(targetProfile?.role) !== "creator"
      ) {
        setCreatorContent([]);
        setCrewMembers([]);
        setCreatorStudioMeta(null);
        setCreatorStudioLoading(false);
        return;
      }

      const studioName = resolveCreatorStudioName(targetProfile);
      const studioKey = normalizeStudioKey(studioName);
      if (!studioKey) {
        setCreatorContent([]);
        setCrewMembers([]);
        setCreatorStudioMeta(null);
        setCreatorStudioLoading(false);
        return;
      }

      setCreatorStudioLoading(true);

      try {
        const params = new URLSearchParams({
          cid: targetProfile?.uid || "",
          studio: String(
            targetProfile?.studioName ||
              targetProfile?.username ||
              targetProfile?.name ||
              "",
          ).trim(),
          limit: "24",
          sort: "release_date",
        });

        const [contentResponse, crew, creatorMeta] = await Promise.all([
          fetch(`/api/exclusives?${params.toString()}`, {
            signal: controller.signal,
          }),
          firestoreService.listCrewMembers(targetProfile.uid),
          firestoreService.getCreatorStudioMeta(targetProfile.uid),
        ]);

        const payload = await contentResponse.json().catch(() => ({}));

        if (!contentResponse.ok) {
          throw new Error(
            payload?.error || "Failed to load creator studio data",
          );
        }

        if (!controller.signal.aborted) {
          setCreatorContent(Array.isArray(payload?.items) ? payload.items : []);
          setCrewMembers(Array.isArray(crew) ? crew : []);
          setCreatorStudioMeta(creatorMeta || null);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Failed to load creator studio data:", error);
          setCreatorContent([]);
          setCrewMembers([]);
          setCreatorStudioMeta(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCreatorStudioLoading(false);
        }
      }
    };

    fetchCreatorData();
    return () => controller.abort();
  }, [
    targetProfile,
    targetProfile?.uid,
    targetProfile?.role,
    targetProfile?.username,
    targetProfile?.name,
    targetProfile?.studioName,
    creatorStudioVersion,
  ]);

  useEffect(() => {
    if (selectedAvatarCategory !== "anime") {
      setAvatarAnimeQuery("");
      setAvatarAnimeResults([]);
      setSelectedAvatarAnime(null);
      setAnimeAvatars([]);
      setSearchingAvatarAnime(false);
      setLoadingAvatarCharacters(false);
    }
  }, [selectedAvatarCategory]);

  useEffect(() => {
    if (isOwner) {
      const stats = calculateLocalStats();
      setLocalStats(stats);
    }
  }, [isOwner, watchingList.length, watchHistory.length]);

  useEffect(() => {
    if (!isAnyModalOpen) return undefined;

    const { body, documentElement } = document;
    const previousBodyOverflow = body.style.overflow;
    const previousHtmlOverflow = documentElement.style.overflow;
    const previousBodyPosition = body.style.position;
    const previousBodyTop = body.style.top;
    const previousBodyLeft = body.style.left;
    const previousBodyRight = body.style.right;
    const previousBodyWidth = body.style.width;
    const previousBodyPaddingRight = body.style.paddingRight;
    const scrollY = window.scrollY;
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth;

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    documentElement.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      body.style.overflow = previousBodyOverflow;
      body.style.position = previousBodyPosition;
      body.style.top = previousBodyTop;
      body.style.left = previousBodyLeft;
      body.style.right = previousBodyRight;
      body.style.width = previousBodyWidth;
      documentElement.style.overflow = previousHtmlOverflow;
      body.style.paddingRight = previousBodyPaddingRight;
      window.scrollTo(0, scrollY);
    };
  }, [isAnyModalOpen]);

  useEffect(() => {
    if (isCreatorProfile || !targetProfile?.uid || activeTab !== "watchlist") {
      if (activeTab !== "watchlist") setWatchlist([]);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, "users", targetProfile.uid, "watchlist"),
      (snap) => {
        setWatchlist(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      },
    );

    return () => unsubscribe();
  }, [activeTab, targetProfile?.uid, isCreatorProfile]);

  useEffect(() => {
    if (isCreatorProfile || !targetProfile?.uid || activeTab !== "favorites") {
      if (activeTab !== "favorites") setFavorites([]);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, "users", targetProfile.uid, "favorites"),
      (snap) => {
        setFavorites(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      },
    );

    return () => unsubscribe();
  }, [activeTab, targetProfile?.uid, isCreatorProfile]);

  useEffect(() => {
    if (isCreatorProfile || !targetProfile?.uid || activeTab !== "history") {
      if (activeTab !== "history") setWatchHistory([]);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, "users", targetProfile.uid, "watchHistory"),
      (snap) => {
        setWatchHistory(
          snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
        );
      },
    );

    return () => unsubscribe();
  }, [activeTab, targetProfile?.uid, isCreatorProfile]);

  useEffect(() => {
    if (!targetProfile?.uid || !isOwner || activeTab !== "referrals") {
      if (activeTab !== "referrals") setReferrals([]);
      return;
    }

    const loadReferrals = async () => {
      try {
        const snap = await getDocs(
          collection(db, "users", targetProfile.uid, "referrals"),
        );
        setReferrals(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      } catch (error) {
        console.error("Failed to load referrals:", error);
        setReferrals([]);
      }
    };

    loadReferrals();
  }, [activeTab, isOwner, targetProfile?.uid]);

  useEffect(() => {
    if (!showFollowersModal || !targetProfile?.uid) {
      if (!showFollowersModal) setFollowers([]);
      return;
    }

    let cancelled = false;
    const loadFollowers = async () => {
      try {
        const snap = await getDocs(
          collection(db, "users", targetProfile.uid, "followers"),
        );
        const ids = snap.docs.slice(0, 24).map((docSnap) => docSnap.id);
        const profiles = await firestoreService.getUserProfilesByUids(ids);
        if (!cancelled) setFollowers(profiles);
      } catch (error) {
        console.error("Failed to load followers:", error);
        if (!cancelled) setFollowers([]);
      }
    };

    loadFollowers();
    return () => {
      cancelled = true;
    };
  }, [showFollowersModal, targetProfile?.uid]);

  useEffect(() => {
    if (!showFollowingModal || !targetProfile?.uid) {
      if (!showFollowingModal) setFollowing([]);
      return;
    }

    let cancelled = false;
    const loadFollowing = async () => {
      try {
        const snap = await getDocs(
          collection(db, "users", targetProfile.uid, "following"),
        );
        const ids = snap.docs.slice(0, 24).map((docSnap) => docSnap.id);
        const profiles = await firestoreService.getUserProfilesByUids(ids);
        if (!cancelled) setFollowing(profiles);
      } catch (error) {
        console.error("Failed to load following:", error);
        if (!cancelled) setFollowing([]);
      }
    };

    loadFollowing();
    return () => {
      cancelled = true;
    };
  }, [showFollowingModal, targetProfile?.uid]);

  const handleFollow = async () => {
    if (!currentUser) {
      toast.error("Please log in to send friend requests");
      return;
    }
    setFollowingLoading(true);
    try {
      const result = await firestoreService.sendFriendRequest(
        {
          uid: currentUser.uid,
          username: currentUser.username || authUser?.displayName || "User",
          avatarURL: currentUser.avatarURL || authUser?.photoURL || null,
        },
        targetProfile.uid,
      );

      if (result.success) {
        setIsRequestSent(true);
        toast.success(`Friend request sent to ${targetProfile.username}`);
      } else {
        toast.error(result.message);
      }
    } catch (error) {
      console.error("Follow error:", error);
      toast.error("Failed to send request");
    } finally {
      setFollowingLoading(false);
    }
  };

  const handleUnfollow = async () => {
    if (!currentUser || !targetProfile?.uid) return;
    setFollowingLoading(true);
    try {
      await firestoreService.unfollowUser(currentUser.uid, targetProfile.uid);
      setIsFollowing(false);
      toast.success(`Unfollowed ${targetProfile.username}`);
    } catch (error) {
      console.error("Unfollow error:", error);
      toast.error("Failed to unfollow");
    } finally {
      setFollowingLoading(false);
    }
  };

  const handleAcceptRequest = async (req) => {
    try {
      await firestoreService.acceptFriendRequest(
        req.id,
        currentUser.uid,
        req.fromUid,
      );
      toast.success("Friend request accepted!");
    } catch (error) {
      toast.error("Failed to accept request");
    }
  };

  const handleRejectRequest = async (req) => {
    try {
      await firestoreService.rejectFriendRequest(req.id, currentUser.uid);
      toast.success("Friend request declined");
    } catch (error) {
      toast.error("Failed to decline request");
    }
  };

  const searchAnimeBanners = async () => {
    if (!bannerSearchQuery.trim()) return;

    setSearchingBanner(true);
    try {
      const query = `
        query ($search: String) {
          Page(page: 1, perPage: 12) {
            media(search: $search, type: ANIME) {
              id
              isAdult
              genres
              title {
                english
                romaji
              }
              bannerImage
              coverImage {
                extraLarge
                large
              }
            }
          }
        }
      `;

      const data = await fetchAniList(query, { search: bannerSearchQuery });
      const results = filterContentList(
        data.data?.Page?.media || [],
        hideAdultContent,
      ).filter((media) => media?.bannerImage);
      setBannerSearchResults(results);
    } catch (error) {
      console.error("Error searching banners:", error);
      toast.error("Failed to search anime");
    } finally {
      setSearchingBanner(false);
    }
  };

  const searchAvatarAnime = async () => {
    const queryText = avatarAnimeQuery.trim();
    if (!queryText) {
      setAvatarAnimeResults([]);
      return;
    }

    setSearchingAvatarAnime(true);
    setSelectedAvatarAnime(null);
    setAnimeAvatars([]);
    try {
      const query = `
        query ($search: String) {
          Page(page: 1, perPage: 8) {
            media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
              id
              isAdult
              genres
              title {
                english
                romaji
                native
              }
              coverImage {
                extraLarge
                large
              }
              bannerImage
            }
          }
        }
      `;

      const data = await fetchAniList(query, { search: queryText });
      const results = filterContentList(
        data.data?.Page?.media || [],
        hideAdultContent,
      );
      setAvatarAnimeResults(results);
    } catch (error) {
      console.error("Error searching avatar anime:", error);
      toast.error("Failed to search anime");
      setAvatarAnimeResults([]);
    } finally {
      setSearchingAvatarAnime(false);
    }
  };

  const loadAvatarAnimeCharacters = async (anime) => {
    if (!anime?.id) return;
    if (hideAdultContent && isAdultContent(anime)) {
      setAnimeAvatars([]);
      return;
    }

    setSelectedAvatarCategory("anime");
    setSelectedAvatarAnime(anime);
    setLoadingAvatarCharacters(true);
    setAnimeAvatars([]);
    try {
      const query = `
        query ($id: Int) {
          Media(id: $id, type: ANIME) {
            id
            title {
              english
              romaji
              native
            }
            characters(sort: FAVOURITES_DESC) {
              edges {
                node {
                  id
                  name {
                    full
                  }
                  image {
                    large
                  }
                }
              }
            }
          }
        }
      `;

      const data = await fetchAniList(query, { id: anime.id });
      const edges = data.data?.Media?.characters?.edges || [];
      const characters = edges
        .slice(0, 24)
        .map((edge) => edge?.node)
        .filter((node) => Boolean(node?.image?.large))
        .map((node) => ({
          id: node.id,
          name: node.name?.full || "Character",
          avatarURL: node.image.large,
        }));

      setAnimeAvatars(characters);
    } catch (error) {
      console.error("Error loading anime characters:", error);
      toast.error("Failed to load characters");
      setAnimeAvatars([]);
    } finally {
      setLoadingAvatarCharacters(false);
    }
  };

  const resetProfileEditorState = () => {
    setShowBannerSearch(false);
    setBannerSearchQuery("");
    setBannerSearchResults([]);
    setSearchingBanner(false);
    setAvatarAnimeQuery("");
    setAvatarAnimeResults([]);
    setSelectedAvatarAnime(null);
    setAnimeAvatars([]);
    setSearchingAvatarAnime(false);
    setLoadingAvatarCharacters(false);
  };

  const openProfileEditor = () => {
    resetProfileEditorState();
    setSelectedAvatarCategory("anime");
    setCustomAvatarURL("");
    setIsEditing(true);
  };

  const closeProfileEditor = () => {
    resetProfileEditorState();
    setCustomAvatarURL("");
    setIsEditing(false);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be less than 5MB");
      return;
    }

    setUploadingAvatar(true);
    try {
      const downloadURL = await firestoreService.uploadImageViaApi(file);
      setEditAvatarURL(downloadURL);
      setCustomAvatarURL("");
      toast.success("Avatar uploaded!");
    } catch (error) {
      console.error("Error uploading avatar:", error);
      toast.error("Failed to upload avatar");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!editUsername.trim()) {
      toast.error("Username cannot be empty");
      return;
    }

    if (usernameAvailable === false) {
      toast.error("Username is already taken");
      return;
    }

    try {
      const finalAvatarURL = customAvatarURL.trim() || editAvatarURL;
      const payload = {
        username: editUsername.trim().toLowerCase().replace(/\s+/g, "_"),
        name: editName.trim() || editUsername.trim(),
        avatarURL: finalAvatarURL || null,
        bannerURL: editBannerURL || null,
        bio: editBio.trim() || null,
      };

      let result;
      if (canManageTargetProfile && targetProfile?.uid) {
        result = await firestoreService.updateManagedUser(
          currentUser,
          targetProfile.uid,
          {
            ...payload,
            role: managementRole,
            points: Number(managementTokens || 0),
            crewId: managementCrewId.trim() || null,
            isVerified: managementVerified,
            isBanned: managementBanned,
            isSuspended: managementSuspended,
          },
        );
      } else {
        result = await updateUserProfile(payload);
      }

      if (result?.success !== false) {
        toast.success("Profile updated successfully!");
        setTargetProfile((prev) => ({
          ...prev,
          ...payload,
          role: canManageTargetProfile ? managementRole : prev?.role,
          points: canManageTargetProfile
            ? Number(managementTokens || 0)
            : prev?.points,
          tokens: canManageTargetProfile
            ? Number(managementTokens || 0)
            : prev?.tokens,
          crewId: canManageTargetProfile
            ? managementCrewId.trim() || null
            : prev?.crewId,
          isVerified: canManageTargetProfile
            ? managementVerified
            : prev?.isVerified,
          isBanned: canManageTargetProfile ? managementBanned : prev?.isBanned,
          isSuspended: canManageTargetProfile
            ? managementSuspended
            : prev?.isSuspended,
        }));
        closeProfileEditor();

        // If username changed, redirect to new URL
        if (editUsername.trim().toLowerCase() !== username?.toLowerCase()) {
          router.push(`/profile/${editUsername.trim().toLowerCase()}`);
        }
      } else {
        toast.error(result?.error || "Unable to update profile");
      }
    } catch (error) {
      toast.error("Failed to update profile");
    }
  };

  const handleAdminBroadcast = async (e) => {
    e.preventDefault();
    if (!viewerPermissions.canBroadcast) {
      toast.error("Broadcast permission required");
      return;
    }
    if (!adminBroadcastTitle.trim() || !adminBroadcastMessage.trim()) {
      toast.error("Add a title and message");
      return;
    }

    setSendingAdminBroadcast(true);
    try {
      await firestoreService.broadcastNotification(currentUser, {
        title: adminBroadcastTitle.trim(),
        message: adminBroadcastMessage.trim(),
        delivery: [
          adminBroadcastInApp ? "inApp" : null,
          adminBroadcastPush ? "push" : null,
        ].filter(Boolean),
        audience: "subscribers",
      });
      toast.success("Broadcast sent");
      setAdminBroadcastTitle("");
      setAdminBroadcastMessage("");
      setAdminBroadcastInApp(true);
      setAdminBroadcastPush(false);
    } catch (error) {
      toast.error(error.message || "Failed to send broadcast");
    } finally {
      setSendingAdminBroadcast(false);
    }
  };

  const handleQuickManage = async (updates, successMessage) => {
    if (!canManageTargetProfile || !targetProfile?.uid) {
      toast.error("Admin access required");
      return;
    }

    try {
      await firestoreService.updateManagedUser(
        currentUser,
        targetProfile.uid,
        updates,
      );
      setTargetProfile((prev) => ({
        ...prev,
        ...updates,
        points: Object.prototype.hasOwnProperty.call(updates, "points")
          ? Number(updates.points || 0)
          : Object.prototype.hasOwnProperty.call(updates, "tokens")
            ? Number(updates.tokens || 0)
            : prev?.points,
        tokens: Object.prototype.hasOwnProperty.call(updates, "points")
          ? Number(updates.points || 0)
          : Object.prototype.hasOwnProperty.call(updates, "tokens")
            ? Number(updates.tokens || 0)
            : prev?.tokens,
      }));
      if (Object.prototype.hasOwnProperty.call(updates, "role"))
        setManagementRole(normalizeRole(updates.role));
      if (Object.prototype.hasOwnProperty.call(updates, "points"))
        setManagementTokens(String(updates.points || 0));
      if (Object.prototype.hasOwnProperty.call(updates, "tokens"))
        setManagementTokens(String(updates.tokens || 0));
      if (Object.prototype.hasOwnProperty.call(updates, "crewId"))
        setManagementCrewId(updates.crewId || "");
      if (Object.prototype.hasOwnProperty.call(updates, "isVerified"))
        setManagementVerified(Boolean(updates.isVerified));
      if (Object.prototype.hasOwnProperty.call(updates, "isBanned"))
        setManagementBanned(Boolean(updates.isBanned));
      if (Object.prototype.hasOwnProperty.call(updates, "isSuspended"))
        setManagementSuspended(Boolean(updates.isSuspended));
      toast.success(successMessage);
    } catch (error) {
      toast.error(error.message || "Unable to update profile");
    }
  };

  const refreshCreatorStudio = () => {
    setCreatorStudioVersion((value) => value + 1);
  };

  const referralCode =
    targetProfile?.referralId ||
    targetProfile?.shortId ||
    targetProfile?.customId ||
    targetProfile?.username ||
    targetProfile?.uid;

  const copyReferralLink = () => {
    const referralLink = `${window.location.origin}/auth/login?ref=${referralCode}`;
    navigator.clipboard.writeText(referralLink);
    toast.success("Referral link copied to clipboard!");
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return "Recently";
    try {
      let date;
      if (timestamp.toDate) {
        date = timestamp.toDate();
      } else if (timestamp.seconds) {
        date = new Date(timestamp.seconds * 1000);
      } else if (typeof timestamp === "string") {
        date = new Date(timestamp);
      } else {
        return "Recently";
      }
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch (e) {
      return "Recently";
    }
  };

  const formatWatchTime = (seconds) => {
    if (!seconds || seconds === 0) return "0h 0m";
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  const getDisplayAvatar = () => {
    if (targetProfile?.avatarURL) return targetProfile.avatarURL;
    return "/default-avatar.svg";
  };

  const visibleWatchingList = useMemo(
    () => filterContentList(watchingList, hideAdultContent),
    [watchingList, hideAdultContent],
  );
  const visiblePlannedList = useMemo(
    () => filterContentList(plannedList, hideAdultContent),
    [plannedList, hideAdultContent],
  );
  const visibleCompletedList = useMemo(
    () => filterContentList(completedList, hideAdultContent),
    [completedList, hideAdultContent],
  );
  const visibleRewatchingList = useMemo(
    () => filterContentList(rewatchingList, hideAdultContent),
    [rewatchingList, hideAdultContent],
  );
  const visiblePausedList = useMemo(
    () => filterContentList(pausedList, hideAdultContent),
    [pausedList, hideAdultContent],
  );
  const visibleDroppedList = useMemo(
    () => filterContentList(droppedList, hideAdultContent),
    [droppedList, hideAdultContent],
  );
  const visibleWatchlist = useMemo(
    () => filterContentList(watchlist, hideAdultContent),
    [watchlist, hideAdultContent],
  );
  const visibleFavorites = useMemo(
    () => filterContentList(favorites, hideAdultContent),
    [favorites, hideAdultContent],
  );
  const visibleWatchHistory = useMemo(
    () => filterContentList(watchHistory, hideAdultContent),
    [watchHistory, hideAdultContent],
  );

  if ((authLoading || loadingData) && !targetProfile) {
    return <BrandBufferLoader label="Loading profile" />;
  }

  const stats = {
    ...(targetProfile?.stats || {}),
    points:
      targetProfile?.points ??
      targetProfile?.tokens ??
      targetProfile?.stats?.points ??
      0,
    ...(isOwner
      ? {
          totalWatchTimeSeconds: Math.max(
            targetProfile?.stats?.totalWatchTimeSeconds || 0,
            localStats.totalWatchTimeSeconds,
          ),
          episodesWatched: Math.max(
            targetProfile?.stats?.episodesWatched || 0,
            localStats.episodesWatched,
          ),
          completedCount: Math.max(
            targetProfile?.stats?.completedCount || 0,
            localStats.completedCount,
          ),
        }
      : {}),
  };
  const visibleFanCount = Math.max(
    Number(stats.followersCount || 0),
    followers.length || 0,
  );
  const visibleFriendCount = Math.max(
    Number(stats.friendsCount || 0),
    mutualFriends.length || 0,
  );

  const TABS = isCreatorProfile
    ? []
    : [
        {
          id: "watching",
          label: "Watching",
          count: visibleWatchingList.length,
        },
        {
          id: "planned",
          label: "Plan to Watch",
          count: visiblePlannedList.length,
        },
        {
          id: "completed",
          label: "Completed",
          count: visibleCompletedList.length,
        },
        {
          id: "rewatching",
          label: "Rewatching",
          count: visibleRewatchingList.length,
        },
        { id: "paused", label: "Paused", count: visiblePausedList.length },
        { id: "dropped", label: "Dropped", count: visibleDroppedList.length },
        { id: "watchlist", label: "Watchlist", count: visibleWatchlist.length },
        { id: "favorites", label: "Favorites", count: visibleFavorites.length },
        { id: "history", label: "History", count: visibleWatchHistory.length },
      ];

  if (isOwner) {
    TABS.push({ id: "referrals", label: "Referrals", count: referrals.length });
  }

  const getScoreColor = (score) => {
    if (score >= 9) return "text-green-400";
    if (score >= 7) return "text-red-300";
    if (score >= 5) return "text-yellow-400";
    if (score >= 3) return "text-orange-400";
    return "text-red-400";
  };

  const getStatusColor = (status) => {
    const colors = {
      watching: "bg-red-500",
      planned: "bg-red-500",
      completed: "bg-green-500",
      rewatching: "bg-yellow-500",
      paused: "bg-gray-500",
      dropped: "bg-red-500",
    };
    return colors[status] || "bg-gray-500";
  };

  const formatListDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return null;
    }
  };

  const renderAnimeList = (list, emptyMessage) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
      {list.length > 0 ? (
        list.map((item) => (
          <div
            key={item.id}
            className="group relative rounded-xl overflow-hidden bg-white/[0.04] shadow-[0_18px_60px_rgba(0,0,0,0.18)] backdrop-blur-xl transition-all cursor-pointer"
            onClick={() => setSelectedAnime(item)}
          >
            <div className="aspect-[2/3] relative overflow-hidden">
              <Image
                src={item.coverImage || "/placeholder.jpg"}
                alt={item.title || "Anime"}
                fill
                className="object-cover group-hover:scale-110 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity" />

              <div
                className={`absolute top-0 left-0 right-0 h-1 ${getStatusColor(item.status)}`}
              />

              {item.score > 0 && (
                <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/70 backdrop-blur-sm px-2 py-1 rounded-full">
                  <svg
                    className={`w-3 h-3 ${getScoreColor(item.score)}`}
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                  </svg>
                  <span
                    className={`text-xs font-bold ${getScoreColor(item.score)}`}
                  >
                    {item.score}
                  </span>
                </div>
              )}

              {item.progress > 0 && (
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-800">
                  <div
                    className="h-full bg-red-500"
                    style={{
                      width: `${Math.min((item.progress / (item.totalEpisodes || 24)) * 100, 100)}%`,
                    }}
                  />
                </div>
              )}

              <div className="absolute bottom-2 left-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <div className="flex items-center justify-between text-[10px] text-white/80">
                  {item.progress > 0 && (
                    <span className="bg-black/60 px-1.5 py-0.5 rounded">
                      Ep {item.progress}
                    </span>
                  )}
                  {item.repeat > 0 && (
                    <span className="bg-black/60 px-1.5 py-0.5 rounded flex items-center gap-0.5">
                      <svg
                        className="w-2.5 h-2.5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                      </svg>
                      {item.repeat}x
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="p-3">
              <p className="text-sm text-white font-medium line-clamp-2 leading-tight">
                {item.title || "Unknown"}
              </p>
              <p className="text-[10px] text-gray-500 mt-1 capitalize">
                {item.status}
              </p>
            </div>
          </div>
        ))
      ) : (
        <div className="col-span-full text-center py-16">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-[#1a1a1a] flex items-center justify-center">
            <svg
              className="w-10 h-10 text-gray-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"
              />
            </svg>
          </div>
          <p className="text-gray-400 mb-2">{emptyMessage}</p>
          {isOwner && (
            <Link
              href="/anime/catalog"
              className="inline-flex items-center gap-2 text-white bg-[#1a1a1a] px-4 py-2 rounded-lg hover:bg-[#2a2a2a] transition-colors mt-2"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Browse Anime
            </Link>
          )}
        </div>
      )}
    </div>
  );

  const UserCard = ({ user, onClose }) => (
    <Link
      href={`/profile/${user.username || user.uid}`}
      onClick={onClose}
      className="flex items-center gap-3 p-3 hover:bg-[#1a1a1a] rounded-lg transition-colors"
    >
      <Image
        src={user.avatarURL || "/default-avatar.svg"}
        alt={user.username}
        width={44}
        height={44}
        className="rounded-lg bg-[#2a2a2a]"
        unoptimized
      />
      <div className="flex-1 min-w-0">
        <p className="text-white font-medium truncate">{user.username}</p>
        <p className="text-xs text-gray-500 truncate">{user.bio || "No bio"}</p>
      </div>
    </Link>
  );

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <Navbarcomponent home={true} />

      <div className="relative">
        <div className="relative w-full h-[250px] sm:h-[350px]">
          {targetProfile?.bannerURL ? (
            <Image
              src={targetProfile.bannerURL}
              alt="Profile Banner"
              fill
              className="object-cover"
              priority
            />
          ) : (
            <div className="w-full h-full bg-[#141414]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/25 to-[#0a0a0a]" />
        </div>

        <div className="absolute -bottom-8 left-0 right-0 max-w-[100vw] overflow-hidden">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 w-full">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
              <div className="flex items-end gap-3 sm:gap-4 w-full sm:w-auto">
                <div className="relative shrink-0">
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden ring-4 ring-[#0a0a0a] bg-[#1a1a1a]">
                    <Image
                      src={getDisplayAvatar()}
                      alt="Avatar"
                      width={128}
                      height={128}
                      className="w-full h-full object-cover"
                      unoptimized
                    />
                  </div>
                </div>

                <div className="flex-1 min-w-0 pb-0.5 overflow-hidden">
                  <div className="flex flex-col">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <p className="text-xs sm:text-sm text-red-400 font-medium truncate max-w-full">
                        @{targetProfile?.username || "user"}
                      </p>
                      <RoleBadge
                        role={targetProfile?.role}
                        verified={targetProfile?.isVerified}
                        banned={targetProfile?.isBanned}
                        suspended={targetProfile?.isSuspended}
                      />
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold text-white truncate leading-tight break-words max-w-full overflow-hidden">
                      {targetProfile?.name ||
                        targetProfile?.displayName ||
                        "User"}
                    </h1>
                  </div>

                  <div className="flex items-center gap-4 mt-2">
                    <button
                      onClick={() => setShowFollowersModal(true)}
                      className="text-xs hover:underline transition-all"
                    >
                      <span className="text-white font-bold">
                        {visibleFanCount}
                      </span>
                      <span className="text-red-400 ml-1">Fans</span>
                    </button>

                    <button
                      onClick={() => setShowFollowingModal(true)}
                      className="text-xs hover:underline transition-all"
                    >
                      <span className="text-white font-bold">
                        {visibleFriendCount}
                      </span>
                      <span className="text-red-400 ml-1">Friends</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto mb-1">
                {isOwner ? (
                  <button
                    onClick={openProfileEditor}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2 bg-white/[0.06] backdrop-blur-xl hover:bg-white/[0.1] rounded-[18px] transition-colors text-white text-sm font-semibold shadow-[0_14px_40px_rgba(0,0,0,0.18)]"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                      />
                    </svg>
                    Edit Profile
                  </button>
                ) : (
                  <button
                    onClick={isFollowing ? handleUnfollow : handleFollow}
                    disabled={
                      followingLoading || (!isFollowing && isRequestSent)
                    }
                    className={`flex-1 sm:flex-none px-8 py-2.5 rounded-xl text-sm font-bold transition-all shadow-lg active:scale-95 ${
                      isFollowing
                        ? "bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white"
                        : isRequestSent
                          ? "bg-white/[0.06] backdrop-blur-xl text-gray-400 cursor-not-allowed"
                          : "bg-red-500 text-white hover:bg-red-600 hover:shadow-red-500/25"
                    }`}
                  >
                    {followingLoading ? (
                      <BrandSpinner size={20} className="mx-auto" />
                    ) : isFollowing ? (
                      mutualFriends.some((f) => f.uid === currentUser?.uid) ? (
                        "Remove Friend"
                      ) : (
                        "Unfollow"
                      )
                    ) : isRequestSent ? (
                      "Request Sent"
                    ) : (
                      "Add Friend"
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4">
              <p className="text-[10px] text-gray-400">
                Member since {formatDate(targetProfile?.joinedAt)}
              </p>

              {targetProfile?.bio && (
                <p className="text-xs text-gray-300 mt-2 line-clamp-2 max-w-2xl leading-relaxed">
                  {targetProfile.bio}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 mt-16">
        {isCreatorProfile ? (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {creatorContent.length}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Published
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {crewMembers.length}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Crew
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {visibleFanCount}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Fans
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {formatWatchTime(stats.totalWatchTimeSeconds || 0)}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Watch Time
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {stats.commentCount || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Comments
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-red-200 sm:text-xl">
                {stats.points || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Points
              </p>
            </div>
          </div>
        ) : (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {formatWatchTime(stats.totalWatchTimeSeconds || 0)}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Watch Time
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {stats.episodesWatched || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Episodes
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {stats.completedCount || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Completed
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {stats.watchingCount || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Watching
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-white sm:text-xl">
                {stats.commentCount || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Comments
              </p>
            </div>
            <div className="rounded-[22px] bg-[#151515] p-3 text-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
              <p className="text-lg font-black text-red-200 sm:text-xl">
                {stats.points || 0}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/40">
                Points
              </p>
            </div>
          </div>
        )}

        {isCreatorProfile ? (
          <CreatorStudioPanel
            creatorContent={creatorContent}
            crewMembers={crewMembers}
            canManageStudio={canManageStudio}
            highlightOrder={creatorHighlightOrder}
            loading={creatorStudioLoading}
            targetProfile={targetProfile}
            studioLabel={resolveCreatorStudioName(targetProfile)}
            onRefreshStudio={refreshCreatorStudio}
          />
        ) : null}

        {canUseAdminTools && (
          <ProfileAdminSurface
            adminBroadcastInApp={adminBroadcastInApp}
            adminBroadcastMessage={adminBroadcastMessage}
            adminBroadcastPush={adminBroadcastPush}
            adminBroadcastTitle={adminBroadcastTitle}
            canManageTargetProfile={canManageTargetProfile}
            currentUser={currentUser}
            handleAdminBroadcast={handleAdminBroadcast}
            handleQuickManage={handleQuickManage}
            isOwner={isOwner}
            managementBanned={managementBanned}
            managementCrewId={managementCrewId}
            managementRole={managementRole}
            managementSuspended={managementSuspended}
            managementTokens={managementTokens}
            managementVerified={managementVerified}
            sendingAdminBroadcast={sendingAdminBroadcast}
            setIsEditing={setIsEditing}
            setAdminBroadcastInApp={setAdminBroadcastInApp}
            setAdminBroadcastMessage={setAdminBroadcastMessage}
            setAdminBroadcastPush={setAdminBroadcastPush}
            setAdminBroadcastTitle={setAdminBroadcastTitle}
            setManagementCrewId={setManagementCrewId}
            setManagementRole={setManagementRole}
            setManagementTokens={setManagementTokens}
            targetProfile={targetProfile}
            viewerPermissions={viewerPermissions}
          />
        )}

        {isOwner && (
          <div className="rounded-[18px] bg-white/[0.04] p-3 mb-4 flex items-center justify-between gap-4 shadow-[0_16px_50px_rgba(0,0,0,0.18)] backdrop-blur-xl">
            <div className="flex-1 min-w-0">
              <h3 className="text-white text-xs font-semibold">
                Referral Link
              </h3>
              <div className="flex gap-2 mt-1">
                <div className="flex-1 bg-[#0a0a0a] rounded px-2 py-1 text-[10px] text-gray-400 overflow-hidden text-ellipsis whitespace-nowrap">
                  {typeof window !== "undefined" && referralCode
                    ? `${window.location.origin}/auth/login?ref=${referralCode}`
                    : "..."}
                </div>
                <button
                  onClick={copyReferralLink}
                  className="bg-red-600 text-white px-3 py-1 rounded text-[10px] font-medium hover:bg-red-700 transition-colors"
                >
                  Copy
                </button>
              </div>
            </div>
            <div className="text-right shrink-0 pl-4">
              <p className="text-lg font-bold text-red-400">
                {stats.referralCount || 0}
              </p>
              <p className="text-[10px] text-gray-400">Referrals</p>
            </div>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-6 mb-8">
          <div className="flex-1 min-w-0">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold text-white">Find People</h2>
            </div>

            <div className="relative mb-6">
              <div className="relative group">
                <svg
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-red-500 transition-colors w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <input
                  type="text"
                  value={friendSearchQuery}
                  onChange={(e) => setFriendSearchQuery(e.target.value)}
                  placeholder="Search users by username..."
                  className="w-full rounded-[18px] bg-white/[0.04] pl-12 pr-4 py-3 text-white outline-none shadow-[0_14px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl transition-all focus:bg-white/[0.06]"
                />
                {searchingFriends && (
                  <div className="absolute right-4 top-1/2 -translate-y-1/2">
                    <BrandSpinner size={20} />
                  </div>
                )}
              </div>

              {friendSearchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 rounded-[18px] bg-white/[0.04] shadow-[0_18px_60px_rgba(0,0,0,0.22)] z-40 max-h-80 overflow-y-auto p-2 backdrop-blur-xl">
                  {friendSearchResults.map((user) => (
                    <UserCard
                      key={user.uid}
                      user={user}
                      onClose={() => setFriendSearchQuery("")}
                    />
                  ))}
                </div>
              )}
              {friendSearchQuery.trim() &&
                !searchingFriends &&
                friendSearchResults.length === 0 && (
                  <div className="absolute top-full left-0 right-0 mt-2 rounded-[18px] bg-white/[0.04] shadow-[0_18px_60px_rgba(0,0,0,0.22)] z-40 p-4 text-center text-gray-500 text-sm backdrop-blur-xl">
                    No users found matching "{friendSearchQuery}"
                  </div>
                )}
            </div>
          </div>

          {isOwner && friendRequests.length > 0 && (
            <div className="lg:w-80 shrink-0">
              <button
                onClick={() => setShowFriendRequests(!showFriendRequests)}
                className="w-full text-left text-xl font-bold text-white mb-4 flex items-center justify-between gap-2 group"
              >
                <div className="flex items-center gap-2">
                  Friend Requests
                  <span className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full">
                    {friendRequests.length}
                  </span>
                </div>
                {showFriendRequests ? (
                  <ChevronUp className="w-5 h-5 text-gray-500 group-hover:text-white transition-colors" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-gray-500 group-hover:text-white transition-colors" />
                )}
              </button>

              {showFriendRequests && (
                <div className="rounded-[18px] bg-white/[0.04] p-2 space-y-2 max-h-[400px] overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-200 backdrop-blur-xl">
                  {friendRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-[16px] bg-white/[0.04] p-3 backdrop-blur-xl"
                    >
                      <div className="flex items-center gap-3 mb-3">
                        <Image
                          src={req.fromAvatarURL || "/default-avatar.svg"}
                          alt={req.fromUsername}
                          width={40}
                          height={40}
                          className="rounded-lg object-cover bg-[#2a2a2a]"
                          unoptimized
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">
                            {req.fromUsername}
                          </p>
                          <p className="text-[10px] text-gray-500">
                            wants to be friends
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAcceptRequest(req)}
                          className="flex-1 bg-red-500 hover:bg-red-600 text-white text-[11px] font-bold py-1.5 rounded-lg transition-colors"
                        >
                          Accept
                        </button>
                        <button
                          onClick={() => handleRejectRequest(req)}
                          className="flex-1 bg-[#2a2a2a] hover:bg-[#3a3a3a] text-gray-300 text-[11px] font-bold py-1.5 rounded-lg transition-colors"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div
          data-profile-tabs
          className={
            isCreatorProfile
              ? "hidden"
              : "mb-4 flex gap-1 overflow-x-auto pb-1 no-scrollbar snap-x snap-mandatory"
          }
          style={{
            WebkitOverflowScrolling: "touch",
            overscrollBehaviorX: "contain",
            touchAction: "pan-x",
            contain: "layout paint",
          }}
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`snap-start px-3 py-2 text-xs font-medium transition-colors capitalize whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? "text-red-300"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              {tab.label}
              {tab.count > 0 && (
                <span
                  className={`text-[9px] px-1 py-0.5 rounded-full ${
                    activeTab === tab.id ? "bg-red-500" : "bg-[#2a2a2a]"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {loadingData ? (
          <div className="text-center py-12">
            <BrandSpinner size={32} className="mx-auto" />
          </div>
        ) : !isCreatorProfile ? (
          <div className="pb-12">
            {activeTab === "published" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {creatorContent.length > 0 ? (
                  creatorContent.map((item) => (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl bg-white/[0.04] shadow-[0_18px_60px_rgba(0,0,0,0.18)] backdrop-blur-xl"
                    >
                      <div className="relative aspect-[16/10]">
                        <Image
                          src={
                            item.imageUrl ||
                            item.avatarURL ||
                            "/default-avatar.svg"
                          }
                          alt={item.title || "Creator content"}
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                      <div className="p-4">
                        <p className="text-base font-bold text-white">
                          {item.title || "Untitled"}
                        </p>
                        <p className="mt-2 text-sm text-gray-400 line-clamp-3">
                          {item.description || "No description yet."}
                        </p>
                        {item.linkUrl ? (
                          <Link
                            href={item.linkUrl}
                            target="_blank"
                            className="mt-3 inline-flex text-sm font-semibold text-red-300"
                          >
                            Open project
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="col-span-full text-center py-16 text-gray-400">
                    No published creator content yet.
                  </div>
                )}
              </div>
            )}

            {activeTab === "crew" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {crewMembers.length > 0 ? (
                  crewMembers.map((member) => (
                    <div
                      key={member.id}
                      className="rounded-2xl bg-white/[0.04] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.18)] backdrop-blur-xl"
                    >
                      <div className="flex items-start gap-3">
                        <div className="relative h-16 w-16 overflow-hidden rounded-2xl bg-black/40">
                          <Image
                            src={member.avatarURL || "/default-avatar.svg"}
                            alt={member.name || "Crew member"}
                            fill
                            className="object-cover"
                            unoptimized
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-base font-bold text-white">
                            {member.name || "Crew member"}
                          </p>
                          <p className="mt-1 text-sm text-white/75">
                            {member.role || "Role"}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            Registered ID: {member.registeredId || "Unknown"}
                          </p>
                          {member.linkedUid ? (
                            <Link
                              href={`/profile/${member.linkedUid}`}
                              className="mt-2 inline-flex text-xs font-semibold text-red-300"
                            >
                              Linked profile
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="col-span-full text-center py-16 text-gray-400">
                    No crew members added yet.
                  </div>
                )}
              </div>
            )}

            {activeTab === "watching" &&
              renderAnimeList(
                visibleWatchingList,
                "No anime currently being watched",
              )}
            {activeTab === "planned" &&
              renderAnimeList(
                visiblePlannedList,
                "Plan to watch list is empty",
              )}
            {activeTab === "completed" &&
              renderAnimeList(visibleCompletedList, "No completed anime yet")}
            {activeTab === "rewatching" &&
              renderAnimeList(
                visibleRewatchingList,
                "No anime being rewatched",
              )}
            {activeTab === "paused" &&
              renderAnimeList(visiblePausedList, "No paused anime")}
            {activeTab === "dropped" &&
              renderAnimeList(visibleDroppedList, "No dropped anime")}
            {activeTab === "watchlist" &&
              renderAnimeList(visibleWatchlist, "Watchlist is empty")}
            {activeTab === "favorites" &&
              renderAnimeList(visibleFavorites, "No favorites yet")}

            {activeTab === "history" && (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3">
                {visibleWatchHistory.length > 0 ? (
                  visibleWatchHistory.map((item) => (
                    <Link
                      href={`/anime/info/${item.animeId}`}
                      key={item.id}
                      className="group"
                    >
                      <div className="aspect-[2/3] rounded-lg overflow-hidden bg-[#1a1a1a] relative">
                        <Image
                          src={item.coverImage || "/placeholder.jpg"}
                          alt={item.title || "Anime"}
                          width={150}
                          height={225}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute bottom-0 left-0 right-0 bg-black/80 px-2 py-1">
                          <p className="text-[10px] text-gray-300">
                            {item.episodesWatched || 0} eps •{" "}
                            {formatWatchTime(item.watchTimeSeconds)}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-gray-300 mt-1 line-clamp-2">
                        {item.title || "Unknown"}
                      </p>
                    </Link>
                  ))
                ) : (
                  <div className="col-span-full text-center py-12">
                    <p className="text-gray-400">No watch history yet</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === "referrals" && isOwner && (
              <div className="space-y-3">
                {referrals.length > 0 ? (
                  <>
                    <div className="rounded-xl bg-[#171717] p-4 mb-4 shadow-[0_14px_40px_rgba(0,0,0,0.24)]">
                      <p className="text-red-300 text-sm">
                        You've successfully referred{" "}
                        <span className="font-bold text-white">
                          {referrals.length}
                        </span>{" "}
                        {referrals.length === 1 ? "friend" : "friends"}!
                      </p>
                    </div>
                    {referrals.map((referral) => (
                      <Link
                        key={referral.uid || referral.id}
                        href={`/profile/${referral.username || referral.uid || referral.id}`}
                        className="bg-[#1a1a1a] rounded-xl p-4 flex items-center gap-4 hover:bg-[#222] transition-colors group"
                      >
                        <Image
                          src={referral.avatarURL || "/default-avatar.svg"}
                          alt={referral.username}
                          width={48}
                          height={48}
                          className="rounded-full bg-[#2a2a2a]"
                          unoptimized
                        />
                        <div className="flex-1">
                          <p className="text-white font-medium group-hover:text-red-300 transition-colors">
                            {referral.username}
                          </p>
                          <p className="text-sm text-gray-400">
                            Joined {formatDate(referral.joinedAt)}
                          </p>
                        </div>
                        <div className="px-2 py-1 bg-green-900/30 text-green-400 text-xs rounded-full">
                          {referral.status || "Active"}
                        </div>
                      </Link>
                    ))}
                  </>
                ) : (
                  <div className="text-center py-12">
                    <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-[#1a1a1a] flex items-center justify-center">
                      <svg
                        className="w-8 h-8 text-gray-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
                        />
                      </svg>
                    </div>
                    <p className="text-gray-400 mb-2">
                      You haven't referred anyone yet
                    </p>
                    <p className="text-sm text-gray-500 mb-4">
                      Share your link and earn rewards when friends sign up
                    </p>
                    <button
                      onClick={copyReferralLink}
                      className="bg-red-500 text-white px-6 py-2 rounded-lg font-medium hover:bg-red-600 transition-colors"
                    >
                      Copy Referral Link
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {showFollowersModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setShowFollowersModal(false)}
        >
          <div
            className="bg-[#141414] rounded-2xl w-full max-w-md max-h-[70vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                Fans ({followers.length})
              </h3>
              <button
                onClick={() => setShowFollowersModal(false)}
                className="p-2 hover:bg-[#2a2a2a] rounded-full transition-colors"
              >
                <svg
                  className="w-5 h-5 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <div className="p-2 max-h-[60vh] overflow-y-auto">
              {followers.length > 0 ? (
                followers.map((user) => (
                  <UserCard
                    key={user.uid}
                    user={user}
                    onClose={() => setShowFollowersModal(false)}
                  />
                ))
              ) : (
                <p className="text-gray-400 text-center py-8">No fans yet</p>
              )}
            </div>
          </div>
        </div>
      )}

      {showFollowingModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setShowFollowingModal(false)}
        >
          <div
            className="bg-[#141414] rounded-2xl w-full max-w-md max-h-[70vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                Friends ({mutualFriends.length})
              </h3>
              <button
                onClick={() => setShowFollowingModal(false)}
                className="p-2 hover:bg-[#2a2a2a] rounded-full transition-colors"
              >
                <svg
                  className="w-5 h-5 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <div className="p-2 max-h-[60vh] overflow-y-auto">
              {mutualFriends.length > 0 ? (
                mutualFriends.map((user) => (
                  <UserCard
                    key={user.uid}
                    user={user}
                    onClose={() => setShowFollowingModal(false)}
                  />
                ))
              ) : (
                <p className="text-gray-400 text-center py-8">No friends yet</p>
              )}
            </div>
          </div>
        </div>
      )}

      {isEditing && (isOwner || canManageTargetProfile) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 sm:p-6"
          onClick={closeProfileEditor}
        >
          <div
            className="relative flex w-full max-w-2xl max-h-[85vh] flex-col overflow-hidden rounded-[28px] bg-[#1a1a1a] shadow-[0_40px_140px_rgba(0,0,0,0.65)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 bg-white/[0.04] px-4 py-4 sm:px-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.25em] text-red-300/70">
                    {isOwner ? "Profile editor" : "Admin editor"}
                  </p>
                  <h2 className="text-xl font-bold text-white">
                    {isOwner
                      ? "Edit Profile"
                      : `Manage ${targetProfile?.username || "Profile"}`}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeProfileEditor}
                  className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.09] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
              <div className="space-y-5">
                {canManageTargetProfile && !isOwner && (
                  <div className="rounded-[24px] bg-white/[0.04] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-red-100/70">
                      Staff controls
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {viewerPermissions.canAssignRoles && (
                        <label className="block space-y-2">
                          <span className="text-xs text-white/45">Role</span>
                          <select
                            value={managementRole}
                            onChange={(e) => setManagementRole(e.target.value)}
                            className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 transition focus:ring-red-400/30"
                          >
                            {getAssignableRoles(currentUser?.role).map(
                              (role) => (
                                <option key={role} value={role}>
                                  {ROLE_LABELS[role] || role}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      )}
                      {viewerPermissions.canEditAnyUser && (
                        <label className="block space-y-2">
                          <span className="text-xs text-white/45">Points</span>
                          <input
                            type="number"
                            value={managementTokens}
                            onChange={(e) =>
                              setManagementTokens(e.target.value)
                            }
                            className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 transition focus:ring-red-400/30"
                          />
                        </label>
                      )}
                      {viewerPermissions.canEditAnyUser && (
                        <label className="block space-y-2 sm:col-span-2">
                          <span className="text-xs text-white/45">Crew ID</span>
                          <input
                            type="text"
                            value={managementCrewId}
                            onChange={(e) =>
                              setManagementCrewId(e.target.value)
                            }
                            className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 transition focus:ring-red-400/30"
                            placeholder="crew_12345"
                          />
                        </label>
                      )}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {viewerPermissions.canEditAnyUser && (
                        <button
                          type="button"
                          onClick={() =>
                            setManagementVerified((value) => !value)
                          }
                          className={`rounded-full px-4 py-2 text-sm font-semibold ${
                            managementVerified
                              ? "bg-yellow-500/10 text-yellow-200"
                              : "bg-[#1f1f1f] text-white/70 hover:bg-[#242424]"
                          }`}
                        >
                          {managementVerified ? "Verified" : "Mark verified"}
                        </button>
                      )}
                      {viewerPermissions.canBanUsers && (
                        <button
                          type="button"
                          onClick={() => setManagementBanned((value) => !value)}
                          className={`rounded-full px-4 py-2 text-sm font-semibold ${
                            managementBanned
                              ? "bg-red-500/10 text-red-200"
                              : "bg-[#1f1f1f] text-white/70 hover:bg-[#242424]"
                          }`}
                        >
                          {managementBanned ? "Banned" : "Mark banned"}
                        </button>
                      )}
                      {viewerPermissions.canSuspendUsers && (
                        <button
                          type="button"
                          onClick={() =>
                            setManagementSuspended((value) => !value)
                          }
                          className={`rounded-full px-4 py-2 text-sm font-semibold ${
                            managementSuspended
                              ? "bg-orange-500/10 text-orange-200"
                              : "bg-[#1f1f1f] text-white/70 hover:bg-[#242424]"
                          }`}
                        >
                          {managementSuspended ? "Suspended" : "Mark suspended"}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-2 block text-sm text-white/70">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-white outline-none ring-2 ring-white/5 transition placeholder:text-white/30 focus:ring-red-400/30"
                    placeholder="e.g. Hello World"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">
                    Username
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={editUsername}
                      onChange={(e) =>
                        setEditUsername(
                          e.target.value.toLowerCase().replace(/\s+/g, "_"),
                        )
                      }
                      className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-white outline-none ring-2 ring-white/5 transition placeholder:text-white/30 focus:ring-red-400/30"
                      placeholder="hello_world"
                    />
                    {checkingUsername && (
                      <div className="absolute right-4 top-1/2 -translate-y-1/2">
                        <BrandSpinner size={16} />
                      </div>
                    )}
                  </div>
                  {editUsername !== targetProfile?.username &&
                    usernameAvailable !== null && (
                      <p
                        className={`text-[10px] mt-1 ml-1 ${usernameAvailable ? "text-green-400" : "text-red-400"}`}
                      >
                        {usernameAvailable
                          ? "Username is available"
                          : "Username is already taken"}
                      </p>
                    )}
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">
                    Bio
                  </label>
                  <textarea
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value.slice(0, 160))}
                    className="w-full resize-none rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-white outline-none ring-2 ring-white/5 transition placeholder:text-white/30 focus:ring-red-400/30"
                    placeholder="Tell something about yourself..."
                    rows={3}
                    maxLength={160}
                  />
                  <p className="mt-1 text-right text-xs text-white/40">
                    {editBio.length}/160
                  </p>
                </div>

                <div className="rounded-[28px] bg-[#171717] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.24)]">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-[#111111]">
                      <Image
                        src={
                          customAvatarURL ||
                          editAvatarURL ||
                          "/default-avatar.svg"
                        }
                        alt="Current avatar"
                        fill
                        className="object-cover"
                        unoptimized
                      />
                    </div>
                    <div className="flex-1 space-y-3">
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileUpload}
                        accept="image/*"
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingAvatar}
                        className="flex w-full items-center justify-center gap-2 rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#242424] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {uploadingAvatar ? (
                          <>
                            <BrandSpinner size={16} />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <svg
                              className="h-4 w-4"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                              />
                            </svg>
                            Upload Image
                          </>
                        )}
                      </button>
                      <p className="text-xs text-white/45">
                        Max 5MB, JPG or PNG
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.25em] text-white/45">
                          Avatar source
                        </p>
                        <p className="text-sm text-white/70">
                          Pick a default style or search an anime for character
                          avatars.
                        </p>
                      </div>
                      {selectedAvatarAnime && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAvatarAnime(null);
                            setAnimeAvatars([]);
                          }}
                          className="rounded-full bg-[#1f1f1f] px-3 py-1.5 text-xs font-medium text-white/75 transition-colors hover:bg-[#242424]"
                        >
                          Change anime
                        </button>
                      )}
                    </div>

                    <div
                      className="mt-3 flex gap-2 overflow-x-auto pb-1 no-scrollbar snap-x snap-mandatory"
                      style={{
                        WebkitOverflowScrolling: "touch",
                        overscrollBehaviorX: "contain",
                        touchAction: "pan-x",
                        contain: "layout paint",
                      }}
                    >
                      {Object.keys(AVATAR_CATEGORIES).map((category) => (
                        <button
                          key={category}
                          type="button"
                          onClick={() => setSelectedAvatarCategory(category)}
                          className={`snap-start whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors ${
                            selectedAvatarCategory === category
                              ? "bg-white text-black"
                              : "bg-[#1f1f1f] text-white/70 hover:bg-[#242424]"
                          }`}
                        >
                          {category.charAt(0).toUpperCase() + category.slice(1)}
                        </button>
                      ))}
                    </div>

                    {selectedAvatarCategory === "anime" ? (
                      <div className="mt-4 rounded-[24px] bg-[#171717] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.24)]">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                          <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                            <input
                              type="text"
                              value={avatarAnimeQuery}
                              onChange={(e) =>
                                setAvatarAnimeQuery(e.target.value)
                              }
                              onKeyDown={(e) =>
                                e.key === "Enter" && searchAvatarAnime()
                              }
                              className="w-full rounded-[18px] bg-[#1f1f1f] py-3 pl-11 pr-4 text-sm text-white outline-none ring-2 ring-white/5 transition placeholder:text-white/30 focus:ring-red-400/30"
                              placeholder="Search anime title"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={searchAvatarAnime}
                            disabled={searchingAvatarAnime}
                            className="inline-flex items-center justify-center gap-2 rounded-[18px] bg-red-500/10 px-4 py-3 text-sm font-medium text-red-100 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {searchingAvatarAnime ? (
                              <BrandSpinner size={16} />
                            ) : null}
                            Search anime
                          </button>
                        </div>

                        {!selectedAvatarAnime ? (
                          <>
                            {avatarAnimeResults.length > 0 ? (
                              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                {avatarAnimeResults.map((anime) => {
                                  const title =
                                    anime.title?.english ||
                                    anime.title?.romaji ||
                                    anime.title?.native ||
                                    "Anime";
                                  const artwork =
                                    anime.bannerImage ||
                                    anime.coverImage?.extraLarge ||
                                    anime.coverImage?.large ||
                                    "/placeholder.jpg";
                                  return (
                                    <button
                                      key={anime.id}
                                      type="button"
                                      onClick={() =>
                                        loadAvatarAnimeCharacters(anime)
                                      }
                                      className="group overflow-hidden rounded-[22px] bg-[#1f1f1f] text-left transition-all hover:-translate-y-0.5 hover:bg-[#242424]"
                                    >
                                      <div className="relative h-28">
                                        <Image
                                          src={artwork}
                                          alt={title}
                                          fill
                                          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                          unoptimized
                                        />
                                      </div>
                                      <div className="space-y-1 p-3">
                                        <p className="line-clamp-1 text-sm font-semibold text-white">
                                          {title}
                                        </p>
                                        <p className="text-xs text-white/45">
                                          Tap to load characters
                                        </p>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="mt-4 rounded-[22px] bg-[#1f1f1f] px-4 py-6 text-center text-sm text-white/45">
                                Search an anime title to reveal its available
                                characters.
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="mt-4 flex items-center gap-3 rounded-[22px] bg-[#1f1f1f] p-3">
                              <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-[#111111]">
                                <Image
                                  src={
                                    selectedAvatarAnime.bannerImage ||
                                    selectedAvatarAnime.coverImage
                                      ?.extraLarge ||
                                    selectedAvatarAnime.coverImage?.large ||
                                    "/placeholder.jpg"
                                  }
                                  alt={
                                    selectedAvatarAnime.title?.english ||
                                    selectedAvatarAnime.title?.romaji ||
                                    "Selected anime"
                                  }
                                  fill
                                  className="object-cover"
                                  unoptimized
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] uppercase tracking-[0.25em] text-white/40">
                                  Selected anime
                                </p>
                                <p className="truncate text-sm font-semibold text-white">
                                  {selectedAvatarAnime.title?.english ||
                                    selectedAvatarAnime.title?.romaji ||
                                    selectedAvatarAnime.title?.native ||
                                    "Selected anime"}
                                </p>
                              </div>
                            </div>

                            <div className="mt-4 flex items-center justify-between">
                              <p className="text-xs uppercase tracking-[0.25em] text-white/45">
                                Available characters
                              </p>
                              {loadingAvatarCharacters && (
                                <BrandSpinner size={16} />
                              )}
                            </div>

                            {animeAvatars.length > 0 ? (
                              <div className="mt-3 grid max-h-72 grid-cols-3 gap-3 overflow-y-auto pr-1 sm:grid-cols-4">
                                {animeAvatars.map((character) => {
                                  const isSelected =
                                    editAvatarURL === character.avatarURL &&
                                    !customAvatarURL;
                                  return (
                                    <button
                                      key={character.id}
                                      type="button"
                                      onClick={() => {
                                        setEditAvatarURL(character.avatarURL);
                                        setCustomAvatarURL("");
                                      }}
                                      className={`group relative aspect-square overflow-hidden rounded-2xl transition-all ${
                                        isSelected
                                          ? "ring-2 ring-red-400/30"
                                          : "bg-[#1f1f1f] hover:bg-[#242424]"
                                      }`}
                                    >
                                      <Image
                                        src={character.avatarURL}
                                        alt={character.name}
                                        fill
                                        className="object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                                        unoptimized
                                      />
                                      <div className="absolute inset-x-0 bottom-0 p-2 text-left">
                                        <p className="line-clamp-2 text-[11px] font-medium leading-tight text-white drop-shadow-lg">
                                          {character.name}
                                        </p>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : loadingAvatarCharacters ? (
                              <div className="mt-4 rounded-[22px] bg-[#1f1f1f] px-4 py-6 text-center text-sm text-white/45">
                                Loading characters...
                              </div>
                            ) : (
                              <div className="mt-4 rounded-[22px] bg-[#1f1f1f] px-4 py-6 text-center text-sm text-white/45">
                                No characters found for this anime.
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="mt-4 grid max-h-56 grid-cols-4 gap-2 overflow-y-auto pr-1">
                        {(selectedAvatarCategory === "default"
                          ? [
                              `https://api.dicebear.com/9.x/initials/svg?seed=${targetProfile?.username || "User"}&backgroundColor=00acc1,039be5,056f00,0e73cc,1e88e5,43a047,5e35b1,757575,7cb342,8e24aa,c0ca33,d81b60,e53935,f4511e,fb8c00,fdd835,ffb300,fbc02d`,
                              ...AVATAR_CATEGORIES.default,
                            ]
                          : AVATAR_CATEGORIES[selectedAvatarCategory]
                        ).map((avatar, index) => (
                          <button
                            key={`${selectedAvatarCategory}-${index}`}
                            type="button"
                            onClick={() => {
                              setEditAvatarURL(avatar);
                              setCustomAvatarURL("");
                            }}
                            className={`relative aspect-square overflow-hidden rounded-2xl transition-all ${
                              editAvatarURL === avatar && !customAvatarURL
                                ? "ring-2 ring-red-400/30"
                                : "bg-[#1f1f1f] hover:bg-[#242424]"
                            }`}
                          >
                            <Image
                              src={avatar}
                              alt={`Avatar ${index + 1}`}
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-4">
                    <p className="mb-2 text-xs text-white/45">
                      Or paste a custom image URL
                    </p>
                    <input
                      type="url"
                      value={customAvatarURL}
                      onChange={(e) => setCustomAvatarURL(e.target.value)}
                      className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 transition placeholder:text-white/30 focus:ring-red-400/30"
                      placeholder="https://example.com/avatar.jpg"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">
                    Profile Banner
                  </label>
                  {editBannerURL && (
                    <div className="relative mb-3 h-24 w-full overflow-hidden rounded-[22px] bg-[#111111]">
                      <Image
                        src={editBannerURL}
                        alt="Selected banner"
                        fill
                        className="object-cover"
                        unoptimized
                      />
                      <button
                        type="button"
                        onClick={() => setEditBannerURL("")}
                        className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white/80 transition-colors hover:bg-black/75 hover:text-white"
                      >
                        <svg
                          className="h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M6 18L18 6M6 6l12 12"
                          />
                        </svg>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowBannerSearch((value) => !value)}
                    className="flex w-full items-center justify-center gap-2 rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white transition-colors hover:bg-[#242424]"
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                      />
                    </svg>
                    Search Anime for Banner
                  </button>

                  {showBannerSearch && (
                    <div className="mt-3 rounded-[24px] bg-[#171717] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.24)]">
                      <p className="mb-3 text-xs text-white/45">
                        Search your favorite anime to use its banner
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={bannerSearchQuery}
                          onChange={(e) => setBannerSearchQuery(e.target.value)}
                          onKeyDown={(e) =>
                            e.key === "Enter" && searchAnimeBanners()
                          }
                          className="flex-1 rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 transition placeholder:text-white/30 focus:ring-red-400/30"
                          placeholder="e.g. Attack on Titan, Naruto..."
                        />
                        <button
                          type="button"
                          onClick={searchAnimeBanners}
                          disabled={searchingBanner}
                          className="rounded-[18px] bg-red-500/10 px-4 py-3 text-sm font-medium text-red-100 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {searchingBanner ? "..." : "Search"}
                        </button>
                      </div>

                      {bannerSearchResults.length > 0 && (
                        <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
                          {bannerSearchResults.map((anime) => (
                            <button
                              key={anime.id}
                              type="button"
                              onClick={() => {
                                setEditBannerURL(anime.bannerImage);
                                setShowBannerSearch(false);
                                setBannerSearchResults([]);
                                setBannerSearchQuery("");
                              }}
                              className="group w-full overflow-hidden rounded-[20px] bg-[#1f1f1f] text-left transition-colors hover:bg-[#242424]"
                            >
                              <div className="relative h-16">
                                <Image
                                  src={anime.bannerImage}
                                  alt={
                                    anime.title.english || anime.title.romaji
                                  }
                                  fill
                                  className="object-cover opacity-80 transition-opacity group-hover:opacity-100"
                                  unoptimized
                                />
                                <div className="absolute inset-0 flex items-center px-3">
                                  <span className="text-sm font-medium text-white drop-shadow-lg">
                                    {anime.title.english || anime.title.romaji}
                                  </span>
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0 bg-[#171717] px-5 py-4 sm:px-6">
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={closeProfileEditor}
                  className="flex-1 rounded-2xl bg-[#1f1f1f] py-3 font-medium text-white transition-colors hover:bg-[#242424]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="flex-1 rounded-2xl bg-white py-3 font-semibold text-black transition-colors hover:bg-red-100"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedAnime && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedAnime(null)}
        >
          <div
            className="rounded-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200 bg-white/[0.04] shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-40 sm:h-48">
              <Image
                src={selectedAnime.coverImage || "/placeholder.jpg"}
                alt={selectedAnime.title}
                fill
                className="object-cover"
                unoptimized
              />
              <div className="absolute inset-0 bg-black/60" />

              <button
                onClick={() => setSelectedAnime(null)}
                className="absolute top-3 right-3 bg-black/50 hover:bg-black/70 text-white p-2 rounded-full transition-colors"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>

              <div
                className={`absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-medium text-white ${getStatusColor(selectedAnime.status)}`}
              >
                {selectedAnime.status?.charAt(0).toUpperCase() +
                  selectedAnime.status?.slice(1)}
              </div>

              <div className="absolute bottom-4 left-4 right-4">
                <h3 className="text-xl font-bold text-white drop-shadow-lg line-clamp-2">
                  {selectedAnime.title}
                </h3>
              </div>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#1a1a1a] rounded-xl p-3 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <svg
                      className={`w-5 h-5 ${getScoreColor(selectedAnime.score || 0)}`}
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                    <span
                      className={`text-lg font-bold ${getScoreColor(selectedAnime.score || 0)}`}
                    >
                      {selectedAnime.score || "-"}
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-500 uppercase tracking-wide">
                    Score
                  </p>
                </div>

                <div className="bg-[#1a1a1a] rounded-xl p-3 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <svg
                      className="w-5 h-5 text-red-300"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span className="text-lg font-bold text-white">
                      {selectedAnime.progress || 0}
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-500 uppercase tracking-wide">
                    Episodes
                  </p>
                </div>

                <div className="bg-[#1a1a1a] rounded-xl p-3 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <svg
                      className="w-5 h-5 text-yellow-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    <span className="text-lg font-bold text-white">
                      {selectedAnime.repeat || 0}
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-500 uppercase tracking-wide">
                    Rewatches
                  </p>
                </div>
              </div>

              {(selectedAnime.startDate || selectedAnime.finishDate) && (
                <div className="flex items-center justify-between bg-[#1a1a1a] rounded-xl p-4">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
                      <svg
                        className="w-4 h-4 text-green-400"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                        />
                      </svg>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-500 uppercase">
                        Started
                      </p>
                      <p className="text-sm text-white">
                        {formatListDate(selectedAnime.startDate) || "Not set"}
                      </p>
                    </div>
                  </div>

                  <div className="h-1 w-8 rounded-full bg-white/12" />

                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-red-500/20 flex items-center justify-center">
                      <svg
                        className="w-4 h-4 text-red-300"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-500 uppercase">
                        Finished
                      </p>
                      <p className="text-sm text-white">
                        {formatListDate(selectedAnime.finishDate) || "Not set"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {selectedAnime.notes && (
                <div className="bg-[#1a1a1a] rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <svg
                      className="w-4 h-4 text-gray-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                    <p className="text-xs text-gray-400 uppercase tracking-wide">
                      Notes
                    </p>
                  </div>
                  <p className="text-sm text-gray-300 whitespace-pre-wrap leading-relaxed">
                    {selectedAnime.notes}
                  </p>
                </div>
              )}

              <Link
                href={`/anime/info/${selectedAnime.animeId || selectedAnime.id}`}
                className="block w-full bg-red-500 text-white text-center py-3 rounded-xl font-semibold hover:bg-red-600 transition-colors"
              >
                View Anime Details
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
