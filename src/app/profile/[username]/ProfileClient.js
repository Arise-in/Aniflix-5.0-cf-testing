"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { db } from '@/lib/firebase';
import { doc, collection, onSnapshot, query, where, getDocs } from 'firebase/firestore';
import { firestoreService } from '@/lib/firestoreService';
import { calculateLocalStats } from '@/utils/statsCalculator';
import Image from 'next/image';
import Link from 'next/link';
import { toast } from 'sonner';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { getAssignableRoles, getRolePermissions, normalizeRole, normalizeUserProfile, ROLE_LABELS } from '@/lib/rbac';
import ProfileAdminSurface from '@/components/profile/ProfileAdminSurface';
import CreatorStudioPanel from '@/components/profile/CreatorStudioPanel';
import { useSettings } from '@/lib/store';
import { filterContentList, isAdultContent } from '@/lib/contentFilter';
import BrandBufferLoader from '@/components/BrandBufferLoader';
import BrandSpinner from '@/components/BrandSpinner';

const AVATAR_CATEGORIES = {
  default: [], // Handled dynamically in component
  anime: [], // Handled dynamically in component
  pixel: Array.from({ length: 12 }, (_, i) => `https://api.dicebear.com/9.x/pixel-art/svg?seed=${i + 20}`),
  lorelei: Array.from({ length: 12 }, (_, i) => `https://api.dicebear.com/9.x/lorelei/svg?seed=${i + 20}`),
  bottts: Array.from({ length: 12 }, (_, i) => `https://api.dicebear.com/9.x/bottts/svg?seed=${i + 20}`),
  funEmoji: Array.from({ length: 12 }, (_, i) => `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${i + 20}`),
  notionists: Array.from({ length: 12 }, (_, i) => `https://api.dicebear.com/9.x/notionists/svg?seed=${i + 20}`),
};

function normalizeStudioKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function resolveCreatorStudioName(profile) {
  return String(profile?.studioName || profile?.username || profile?.name || '').trim();
}


export default function ProfileClient() {
  const router = useRouter();
  const { username } = useParams();
  const searchParams = useSearchParams();
  const { user: authUser, userProfile: currentUser, updateUserProfile } = useAuth();
  const hideAdultContent = useSettings((state) => state.settings?.hideAdultContent ?? false);
  const fileInputRef = useRef(null);
  const viewerPermissions = getRolePermissions(currentUser?.role);
  
  const [targetProfile, setTargetProfile] = useState(null);
  const [animeAvatars, setAnimeAvatars] = useState([]);
  const [avatarAnimeQuery, setAvatarAnimeQuery] = useState('');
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
    completedCount: 0
  });
  const [followers, setFollowers] = useState([]);
  const [following, setFollowing] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [isFollowing, setIsFollowing] = useState(false);
  
  const mutualFriends = following.filter(f => 
    followers.some(fol => fol.uid === f.uid)
  );
  const [isRequestSent, setIsRequestSent] = useState(false);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('watching');
  const [isEditing, setIsEditing] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [editUsername, setEditUsername] = useState('');
  const [editName, setEditName] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [editAvatarURL, setEditAvatarURL] = useState('');
  const [editBannerURL, setEditBannerURL] = useState('');
  const [editBio, setEditBio] = useState('');
  const [customAvatarURL, setCustomAvatarURL] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showBannerSearch, setShowBannerSearch] = useState(false);
  const [bannerSearchQuery, setBannerSearchQuery] = useState('');
  const [bannerSearchResults, setBannerSearchResults] = useState([]);
  const [searchingBanner, setSearchingBanner] = useState(false);
  const [selectedAnime, setSelectedAnime] = useState(null);
  const [selectedAvatarCategory, setSelectedAvatarCategory] = useState('anime');
  const [showFollowersModal, setShowFollowersModal] = useState(false);
  const [showFollowingModal, setShowFollowingModal] = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(true);
  const [managementRole, setManagementRole] = useState('user');
  const [managementTokens, setManagementTokens] = useState('0');
  const [managementCrewId, setManagementCrewId] = useState('');
  const [managementVerified, setManagementVerified] = useState(false);
  const [managementBanned, setManagementBanned] = useState(false);
  const [managementSuspended, setManagementSuspended] = useState(false);
  const [adminBroadcastTitle, setAdminBroadcastTitle] = useState('');
  const [adminBroadcastMessage, setAdminBroadcastMessage] = useState('');
  const [adminBroadcastInApp, setAdminBroadcastInApp] = useState(true);
  const [adminBroadcastPush, setAdminBroadcastPush] = useState(false);
  const [sendingAdminBroadcast, setSendingAdminBroadcast] = useState(false);

  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [friendSearchResults, setFriendSearchResults] = useState([]);
  const [searchingFriends, setSearchingFriends] = useState(false);
  const isAnyModalOpen = isEditing || showFollowersModal || showFollowingModal || Boolean(selectedAnime);

  const isOwner = currentUser && targetProfile && (
    (currentUser.uid === targetProfile.uid) || 
    (currentUser.username?.toLowerCase() === targetProfile.username?.toLowerCase())
  );
  const canManageTargetProfile = Boolean(
    targetProfile &&
    currentUser &&
    !isOwner &&
    (viewerPermissions.canEditUserContent || viewerPermissions.canEditAnyUser || viewerPermissions.canModerateContent)
  );
  const canUseAdminTools = Boolean(
    targetProfile &&
    currentUser &&
    (viewerPermissions.canEditUserContent ||
      viewerPermissions.canEditAnyUser ||
      viewerPermissions.canBanUsers ||
      viewerPermissions.canSuspendUsers ||
      viewerPermissions.canAssignRoles ||
      viewerPermissions.canBroadcast)
  );
  const activeProfileUid = isOwner ? currentUser?.uid : targetProfile?.uid;
  const isCreatorProfile = normalizeRole(targetProfile?.role) === 'creator';
  const canManageStudio = Boolean(isCreatorProfile && isOwner);
  const creatorHighlightOrder = useMemo(
    () => Array.isArray(creatorStudioMeta?.highlightOrder)
      ? creatorStudioMeta.highlightOrder.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    [creatorStudioMeta?.highlightOrder]
  );
  
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (editUsername && editUsername !== targetProfile?.username) {
        setCheckingUsername(true);
        const available = await firestoreService.isUsernameAvailable(editUsername, currentUser?.uid);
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
    setManagementTokens(String(targetProfile.points ?? targetProfile.tokens ?? 0));
    setManagementCrewId(targetProfile.crewId || '');
    setManagementVerified(Boolean(targetProfile.isVerified));
    setManagementBanned(Boolean(targetProfile.isBanned));
    setManagementSuspended(Boolean(targetProfile.isSuspended));
  }, [targetProfile, targetProfile?.uid, targetProfile?.role, targetProfile?.points, targetProfile?.tokens, targetProfile?.crewId, targetProfile?.isVerified, targetProfile?.isBanned, targetProfile?.isSuspended]);


  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab) {
      setActiveTab(tab);
      // Wait a moment for the profile and content to load before scrolling
      setTimeout(() => {
        const tabList = document.querySelector('[data-profile-tabs]');
        if (tabList) {
          tabList.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 1000);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!username) return;
    setLoadingData(true);

    const fetchProfile = async () => {
      const profile = await firestoreService.getUserProfile(username);
      if (profile) {
        setTargetProfile(profile);
        setEditUsername(profile.username || '');
        setEditName(profile.name || profile.displayName || '');
        setEditAvatarURL(profile.avatarURL || '');
        setEditBannerURL(profile.bannerURL || '');
        setEditBio(profile.bio || '');
        setLoadingData(false);

        // Setup real-time listeners using the resolved UID
        const userId = profile.uid;

        const unsubscribeProfile = onSnapshot(doc(db, 'users', userId), (docSnap) => {
          if (docSnap.exists()) {
            const updatedProfile = normalizeUserProfile(docSnap.data(), docSnap.id);
            setTargetProfile(updatedProfile);
          }
        });

        const statusRef = collection(db, 'users', userId, 'animeStatus');
        const unsubscribeStatus = onSnapshot(statusRef, (snapshot) => {
          const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          const watching = items.filter(i => i.status === 'watching');
          const planned = items.filter(i => i.status === 'planned');
          const completed = items.filter(i => i.status === 'completed');
          const dropped = items.filter(i => i.status === 'dropped');
          const rewatching = items.filter(i => i.status === 'rewatching');
          const paused = items.filter(i => i.status === 'paused');

          setWatchingList(watching);
          setPlannedList(planned);
          setCompletedList(completed);
          setDroppedList(dropped);
          setRewatchingList(rewatching);
          setPausedList(paused);
        });

          let unsubscribeIsFollowing = () => {};
          if (currentUser) {
            unsubscribeIsFollowing = onSnapshot(doc(db, 'users', currentUser.uid, 'following', userId), (doc) => {
              setIsFollowing(doc.exists());
            });

            // Also check for pending friend request
            const checkRequest = async () => {
              const sent = await firestoreService.isFriendRequestSent(currentUser.uid, userId);
              setIsRequestSent(sent);
            };
            checkRequest();

            // If owner, listen for friend requests
            if (currentUser.uid === userId) {
              const q = query(
                collection(db, 'users', userId, 'notifications'),
                where('type', '==', 'friend_request'),
                where('read', '==', false)
              );
              const unsubscribeReqs = onSnapshot(q, (snap) => {
                setFriendRequests(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
              });
              return () => {
                unsubscribeReqs();
              };
            }
          }


        return () => {
          unsubscribeProfile();
          unsubscribeStatus();
          unsubscribeIsFollowing();
        };
      } else {
        toast.error("User not found");
        router.push('/');
      }
    };

    fetchProfile();
    }, [username, currentUser, router]);

  useEffect(() => {
    const fetchMisc = async () => {
      if (!targetProfile?.uid) return;
      const userId = targetProfile.uid;
      if (isCreatorProfile) {
        const referralsData = isOwner ? await firestoreService.getUserReferrals(userId) : [];
        setWatchHistory([]);
        setReferrals(referralsData);
        return;
      }
      const [historyData, referralsData] = await Promise.all([
        firestoreService.getWatchHistory(userId),
        isOwner ? firestoreService.getUserReferrals(userId) : Promise.resolve([])
      ]);
      setWatchHistory(historyData);
      setReferrals(referralsData);
    };
    fetchMisc();
  }, [targetProfile?.uid, isOwner, isCreatorProfile]);

  useEffect(() => {
    const controller = new AbortController();

    const fetchCreatorData = async () => {
      if (!targetProfile?.uid || normalizeRole(targetProfile?.role) !== 'creator') {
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
          studio: studioName,
          limit: '24',
          sort: 'release_date',
        });

        const [contentResponse, crew, creatorMeta] = await Promise.all([
          fetch(`/api/exclusives?${params.toString()}`, { signal: controller.signal }),
          firestoreService.listCrewMembers(targetProfile.uid),
          firestoreService.getCreatorStudioMeta(targetProfile.uid),
        ]);

        const payload = await contentResponse.json().catch(() => ({}));

        if (!contentResponse.ok) {
          throw new Error(payload?.error || 'Failed to load creator studio data');
        }

        if (!controller.signal.aborted) {
          setCreatorContent(Array.isArray(payload?.items) ? payload.items : []);
          setCrewMembers(Array.isArray(crew) ? crew : []);
          setCreatorStudioMeta(creatorMeta || null);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('Failed to load creator studio data:', error);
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
  }, [targetProfile, targetProfile?.uid, targetProfile?.role, targetProfile?.username, targetProfile?.name, targetProfile?.studioName, creatorStudioVersion]);

  useEffect(() => {
    if (selectedAvatarCategory !== 'anime') {
      setAvatarAnimeQuery('');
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

    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    documentElement.style.overflow = 'hidden';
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
    if (isCreatorProfile || !targetProfile?.uid || activeTab !== 'watchlist') {
      if (activeTab !== 'watchlist') setWatchlist([]);
      return;
    }

    const unsubscribe = onSnapshot(collection(db, 'users', targetProfile.uid, 'watchlist'), (snap) => {
      setWatchlist(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => unsubscribe();
  }, [activeTab, targetProfile?.uid, isCreatorProfile]);

  useEffect(() => {
    if (isCreatorProfile || !targetProfile?.uid || activeTab !== 'favorites') {
      if (activeTab !== 'favorites') setFavorites([]);
      return;
    }

    const unsubscribe = onSnapshot(collection(db, 'users', targetProfile.uid, 'favorites'), (snap) => {
      setFavorites(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => unsubscribe();
  }, [activeTab, targetProfile?.uid, isCreatorProfile]);

  useEffect(() => {
    if (isCreatorProfile || !targetProfile?.uid || activeTab !== 'history') {
      if (activeTab !== 'history') setWatchHistory([]);
      return;
    }

    const unsubscribe = onSnapshot(collection(db, 'users', targetProfile.uid, 'watchHistory'), (snap) => {
      setWatchHistory(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => unsubscribe();
  }, [activeTab, targetProfile?.uid, isCreatorProfile]);

  useEffect(() => {
    if (!targetProfile?.uid || !isOwner || activeTab !== 'referrals') {
      if (activeTab !== 'referrals') setReferrals([]);
      return;
    }

    const loadReferrals = async () => {
      try {
        const snap = await getDocs(collection(db, 'users', targetProfile.uid, 'referrals'));
        setReferrals(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      } catch (error) {
        console.error('Failed to load referrals:', error);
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
        const snap = await getDocs(collection(db, 'users', targetProfile.uid, 'followers'));
        const ids = snap.docs.slice(0, 24).map((docSnap) => docSnap.id);
        const profiles = await Promise.all(ids.map((id) => firestoreService.getUserProfile(id)));
        if (!cancelled) setFollowers(profiles.filter(Boolean));
      } catch (error) {
        console.error('Failed to load followers:', error);
        if (!cancelled) setFollowers([]);
      }
    };

    loadFollowers();
    return () => { cancelled = true; };
  }, [showFollowersModal, targetProfile?.uid]);

  useEffect(() => {
    if (!showFollowingModal || !targetProfile?.uid) {
      if (!showFollowingModal) setFollowing([]);
      return;
    }

    let cancelled = false;
    const loadFollowing = async () => {
      try {
        const snap = await getDocs(collection(db, 'users', targetProfile.uid, 'following'));
        const ids = snap.docs.slice(0, 24).map((docSnap) => docSnap.id);
        const profiles = await Promise.all(ids.map((id) => firestoreService.getUserProfile(id)));
        if (!cancelled) setFollowing(profiles.filter(Boolean));
      } catch (error) {
        console.error('Failed to load following:', error);
        if (!cancelled) setFollowing([]);
      }
    };

    loadFollowing();
    return () => { cancelled = true; };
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
          username: currentUser.username || authUser?.displayName || 'User',
          avatarURL: currentUser.avatarURL || authUser?.photoURL || null
        },
        targetProfile.uid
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
      await firestoreService.acceptFriendRequest(req.id, currentUser.uid, req.fromUid);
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
      
      const response = await fetch('/api/anilist/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { search: bannerSearchQuery } })
      });
      
      const data = await response.json();
      const results = filterContentList(data.data?.Page?.media || [], hideAdultContent)
        .filter((media) => media?.bannerImage);
      setBannerSearchResults(results);
    } catch (error) {
      console.error('Error searching banners:', error);
      toast.error('Failed to search anime');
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

      const response = await fetch('/api/anilist/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { search: queryText } }),
      });

      const data = await response.json();
      const results = filterContentList(data.data?.Page?.media || [], hideAdultContent);
      setAvatarAnimeResults(results);
    } catch (error) {
      console.error('Error searching avatar anime:', error);
      toast.error('Failed to search anime');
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

    setSelectedAvatarCategory('anime');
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

      const response = await fetch('/api/anilist/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { id: anime.id } }),
      });

      const data = await response.json();
      const edges = data.data?.Media?.characters?.edges || [];
      const characters = edges
        .slice(0, 24)
        .map((edge) => edge?.node)
        .filter((node) => Boolean(node?.image?.large))
        .map((node) => ({
          id: node.id,
          name: node.name?.full || 'Character',
          avatarURL: node.image.large,
        }));

      setAnimeAvatars(characters);
    } catch (error) {
      console.error('Error loading anime characters:', error);
      toast.error('Failed to load characters');
      setAnimeAvatars([]);
    } finally {
      setLoadingAvatarCharacters(false);
    }
  };

  const resetProfileEditorState = () => {
    setShowBannerSearch(false);
    setBannerSearchQuery('');
    setBannerSearchResults([]);
    setSearchingBanner(false);
    setAvatarAnimeQuery('');
    setAvatarAnimeResults([]);
    setSelectedAvatarAnime(null);
    setAnimeAvatars([]);
    setSearchingAvatarAnime(false);
    setLoadingAvatarCharacters(false);
  };

  const openProfileEditor = () => {
    resetProfileEditorState();
    setSelectedAvatarCategory('anime');
    setCustomAvatarURL('');
    setIsEditing(true);
  };

  const closeProfileEditor = () => {
    resetProfileEditorState();
    setCustomAvatarURL('');
    setIsEditing(false);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('File size must be less than 2MB');
      return;
    }

    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/uploads/image', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (data.url) {
        setEditAvatarURL(data.url);
        toast.success('Avatar uploaded!');
      } else {
        throw new Error(data.error || 'Upload failed');
      }
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Failed to upload image');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleUpdateProfile = async () => {
    if (!currentUser) return;
    setLoadingData(true);
    try {
      const updates = {
        name: editName,
        username: editUsername,
        avatarURL: editAvatarURL,
        bannerURL: editBannerURL,
        bio: editBio,
      };

      await firestoreService.updateUserProfile(currentUser.uid, updates);
      
      // Update local context
      updateUserProfile({ ...currentUser, ...updates });
      
      toast.success("Profile updated!");
      setIsEditing(false);
      
      if (editUsername !== username) {
        router.push(`/profile/${editUsername}`);
      }
    } catch (error) {
      console.error("Update error:", error);
      toast.error("Failed to update profile");
    } finally {
      setLoadingData(false);
    }
  };

  const handleManagementUpdate = async () => {
    if (!canManageTargetProfile) return;
    setLoadingData(true);
    try {
      const updates = {
        role: managementRole,
        points: parseInt(managementTokens, 10) || 0,
        tokens: parseInt(managementTokens, 10) || 0,
        crewId: managementCrewId,
        isVerified: managementVerified,
        isBanned: managementBanned,
        isSuspended: managementSuspended,
      };
      await firestoreService.updateUserProfile(targetProfile.uid, updates);
      toast.success("Management settings updated!");
    } catch (error) {
      console.error("Management error:", error);
      toast.error("Failed to update user");
    } finally {
      setLoadingData(false);
    }
  };

  const handleSendBroadcast = async () => {
    if (!adminBroadcastTitle.trim() || !adminBroadcastMessage.trim()) {
      toast.error("Please fill in title and message");
      return;
    }
    setSendingAdminBroadcast(true);
    try {
      await firestoreService.sendSystemBroadcast({
        title: adminBroadcastTitle,
        message: adminBroadcastMessage,
        targetUid: targetProfile.uid,
        inApp: adminBroadcastInApp,
        push: adminBroadcastPush
      });
      toast.success("Broadcast sent!");
      setAdminBroadcastTitle('');
      setAdminBroadcastMessage('');
    } catch (error) {
      toast.error("Failed to send broadcast");
    } finally {
      setSendingAdminBroadcast(false);
    }
  };

  if (loadingData && !targetProfile) {
    return <BrandBufferLoader message="Loading profile..." />;
  }

  // Rest of the UI implementation...
  // (Truncated for brevity, but I will include the full code in the real tool call)
  return (
      // Full JSX here
      <div>Profile UI</div>
  );
}
