"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useAuth } from "@/components/providers/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { firestoreService } from "@/lib/firestoreService";
import BrandSpinner from "@/components/BrandSpinner";
import BrandBufferLoader from "@/components/BrandBufferLoader";
import Image from "next/image";
import {
  Plus,
  X,
  UploadCloud,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  ArrowUpRight,
  FolderHeart,
  LayoutGrid,
  Check,
  AlertCircle,
  Copy,
} from "lucide-react";
import { executeSearch, resolveMalIdToAnilistId } from "@/lib/searchService";

function resolveStudioName(profile) {
  return String(
    profile?.studioName || profile?.username || profile?.name || "",
  ).trim();
}

export default function CreatorDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0a0a] pt-24 text-white flex justify-center">
          <BrandSpinner size={40} />
        </div>
      }
    >
      <CreatorDashboardContent />
    </Suspense>
  );
}

function CreatorDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const targetUid = searchParams.get("uid");
  const { userProfile, loading: authLoading } = useAuth();

  const [targetProfile, setTargetProfile] = useState(null);
  const [fetchingTarget, setFetchingTarget] = useState(!!targetUid);

  const [studioAnime, setStudioAnime] = useState([]);
  const [loadingStudioAnime, setLoadingStudioAnime] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState("existing"); // "existing" or "new"
  const [myApprovals, setMyApprovals] = useState([]);
  const [loadingApprovals, setLoadingApprovals] = useState(true);

  // Admin specific states
  const [allApprovals, setAllApprovals] = useState([]);
  const [loadingAllApprovals, setLoadingAllApprovals] = useState(true);
  const [creatorsList, setCreatorsList] = useState([]);
  const [loadingCreators, setLoadingCreators] = useState(true);
  const [adminActiveTab, setAdminActiveTab] = useState("pending"); // "pending", "history", "creators"
  const [processingApproval, setProcessingApproval] = useState(null);

  // "Existing Anime" upload state
  const [selectedAnime, setSelectedAnime] = useState(null);
  const [igrisEpisodes, setIgrisEpisodes] = useState([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [epNumber, setEpNumber] = useState("");
  const [epTitle, setEpTitle] = useState("");
  const [gDriveLink, setGDriveLink] = useState("");
  const [submittingEpisode, setSubmittingEpisode] = useState(false);

  // "New Anime" search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [submittingNewAnime, setSubmittingNewAnime] = useState(false);
  const [pendingAnimeIds, setPendingAnimeIds] = useState(new Set());

  useEffect(() => {
    const handleOpenModal = () => {
      setIsAddModalOpen(true);
    };
    window.addEventListener("open-creator-add-modal", handleOpenModal);

    if (searchParams.get("add") === "true") {
      setIsAddModalOpen(true);
      // Clean up the URL parameter without page reload
      const url = new URL(window.location.href);
      url.searchParams.delete("add");
      window.history.replaceState({}, "", url.pathname + url.search);
    }

    return () => {
      window.removeEventListener("open-creator-add-modal", handleOpenModal);
    };
  }, [searchParams]);

  const effectiveProfile = targetProfile || userProfile;
  const studioName = resolveStudioName(effectiveProfile);
  const loading = authLoading || fetchingTarget;

  const isAdminView =
    (userProfile?.role === "admin" || userProfile?.role === "super_admin") &&
    !targetUid;

  useEffect(() => {
    if (authLoading) return;
    if (
      targetUid &&
      (userProfile?.role === "admin" || userProfile?.role === "super_admin")
    ) {
      firestoreService
        .getUserProfile(targetUid)
        .then((p) => {
          setTargetProfile(p);
        })
        .catch((err) => {
          toast.error("Failed to load target creator profile");
        })
        .finally(() => {
          setFetchingTarget(false);
        });
    } else {
      setFetchingTarget(false);
    }
  }, [authLoading, targetUid, userProfile]);

  useEffect(() => {
    if (loading) return;
    if (!userProfile) {
      router.push("/auth/login");
      return;
    }
    if (
      userProfile.role !== "creator" &&
      userProfile.role !== "admin" &&
      userProfile.role !== "super_admin"
    ) {
      router.push("/");
      return;
    }

    if (isAdminView) {
      const fetchAdminData = async () => {
        try {
          // 1. Fetch all approval queue entries (sort in-memory for safety)
          const approvalsSnap = await getDocs(
            collection(db, "admin_approval_queue"),
          );
          const approvals = approvalsSnap.docs
            .map((doc) => ({ id: doc.id, ...doc.data() }))
            .sort((a, b) => {
              const timeA = a.createdAt?.toMillis
                ? a.createdAt.toMillis()
                : a.createdAt?.seconds
                  ? a.createdAt.seconds * 1000
                  : 0;
              const timeB = b.createdAt?.toMillis
                ? b.createdAt.toMillis()
                : b.createdAt?.seconds
                  ? b.createdAt.seconds * 1000
                  : 0;
              return timeB - timeA;
            });
          setAllApprovals(approvals);
          setLoadingAllApprovals(false);

          // 2. Fetch all creator profiles
          const creatorsQuery = query(
            collection(db, "users"),
            where("role", "==", "creator"),
          );
          const creatorsSnap = await getDocs(creatorsQuery);
          const creators = creatorsSnap.docs.map((doc) => ({
            uid: doc.id,
            ...doc.data(),
          }));
          setCreatorsList(creators);
          setLoadingCreators(false);
        } catch (err) {
          console.error("[Admin Dashboard Fetch Error]", err);
          toast.error("Failed to load admin verification lists");
        }
      };
      fetchAdminData();
    } else {
      const fetchStudioAnime = async () => {
        try {
          const params = new URLSearchParams({
            cid: effectiveProfile.uid,
            studio: studioName,
            limit: "100",
          });
          const res = await fetch(`/api/exclusives?${params.toString()}`);
          const data = await res.json();

          if (res.ok) {
            setStudioAnime(data.items || []);
          } else {
            throw new Error(data.error || "Failed to load studio anime");
          }
        } catch (err) {
          console.error("Failed to load studio anime", err);
          toast.error("Failed to load studio anime");
        } finally {
          setLoadingStudioAnime(false);
        }
      };

      const fetchMyApprovals = async () => {
        try {
          const q = query(
            collection(db, "admin_approval_queue"),
            where("studioName", "==", studioName),
          );
          const snap = await getDocs(q);
          const approvals = snap.docs
            .map((doc) => ({ id: doc.id, ...doc.data() }))
            .sort((a, b) => b.createdAt?.toMillis() - a.createdAt?.toMillis());
          setMyApprovals(approvals);
        } catch (err) {
          console.error(err);
        } finally {
          setLoadingApprovals(false);
        }
      };

      fetchStudioAnime();
      fetchMyApprovals();
    }
  }, [loading, effectiveProfile, router, studioName, isAdminView, userProfile]);

  const handleProcessApproval = async (id, status) => {
    setProcessingApproval(id);
    try {
      await firestoreService.updateApprovalStatus(id, status);
      setAllApprovals((prev) =>
        prev.map((req) => (req.id === id ? { ...req, status } : req)),
      );

      const requestDetails = allApprovals.find((req) => req.id === id);
      if (requestDetails && requestDetails.creatorUid) {
        fetch("/api/notifications/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUid: requestDetails.creatorUid,
            title: "Request Update",
            body: `Your request has been ${status.toLowerCase()}`,
            data: { link: "/creator/dashboard" },
          }),
        }).catch((err) =>
          console.error("Failed to trigger push notification:", err),
        );
      }

      toast.success(`Request successfully marked as ${status}`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to process request");
    } finally {
      setProcessingApproval(null);
    }
  };

  const handleCopyAllLinks = () => {
    const pendingEpisodes = allApprovals.filter(
      (r) => r.status === "PENDING" && r.type === "NEW_EPISODE",
    );
    if (pendingEpisodes.length === 0) {
      toast.error("No pending episodes to copy links from.");
      return;
    }
    const links = pendingEpisodes
      .map((r) => r.payload?.gDriveLink)
      .filter(Boolean)
      .join("\n");
    navigator.clipboard.writeText(links);
    toast.success(
      `Copied all ${pendingEpisodes.length} pending episode links to clipboard!`,
    );
  };

  const handleShareNewAnimeList = () => {
    const pendingAnime = allApprovals.filter(
      (r) => r.status === "PENDING" && r.type === "NEW_ANIME",
    );
    if (pendingAnime.length === 0) {
      toast.error("No pending anime requests to share.");
      return;
    }
    const listText =
      "🆕 *Pending Anime Requests on Arise*:\n" +
      pendingAnime
        .map(
          (r, index) =>
            `${index + 1}. ${r.payload?.title} (Studio: ${r.studioName})`,
        )
        .join("\n");

    navigator.clipboard.writeText(listText);
    toast.success(
      `Copied list of ${pendingAnime.length} requested anime titles to clipboard!`,
    );
  };

  const handleApproveAll = async () => {
    const pending = allApprovals.filter((r) => r.status === "PENDING");
    if (pending.length === 0) {
      toast.error("No pending requests to approve.");
      return;
    }

    const confirmApprove = window.confirm(
      `Are you sure you want to approve all ${pending.length} pending requests?`,
    );
    if (!confirmApprove) return;

    toast.loading("Processing all approvals...", { id: "approve-all-toast" });
    try {
      await firestoreService.batchUpdateApprovalStatus(pending, "APPROVED");
      setAllApprovals((prev) =>
        prev.map((req) =>
          req.status === "PENDING" ? { ...req, status: "APPROVED" } : req,
        ),
      );
      toast.success(`Successfully approved all ${pending.length} requests!`, {
        id: "approve-all-toast",
      });
    } catch (err) {
      console.error(err);
      toast.error("Failed to approve some requests.", {
        id: "approve-all-toast",
      });
    }
  };

  const handleRejectAll = async () => {
    const pending = allApprovals.filter((r) => r.status === "PENDING");
    if (pending.length === 0) {
      toast.error("No pending requests to reject.");
      return;
    }

    const confirmReject = window.confirm(
      `Are you sure you want to reject all ${pending.length} pending requests?`,
    );
    if (!confirmReject) return;

    toast.loading("Processing all rejections...", { id: "reject-all-toast" });
    try {
      await firestoreService.batchUpdateApprovalStatus(pending, "REJECTED");
      setAllApprovals((prev) =>
        prev.map((req) =>
          req.status === "PENDING" ? { ...req, status: "REJECTED" } : req,
        ),
      );
      toast.success(`Successfully rejected all ${pending.length} requests!`, {
        id: "reject-all-toast",
      });
    } catch (err) {
      console.error(err);
      toast.error("Failed to reject some requests.", {
        id: "reject-all-toast",
      });
    }
  };

  const handleCleanHistory = async () => {
    const historyCount = allApprovals.filter(
      (r) => r.status !== "PENDING",
    ).length;
    if (historyCount === 0) {
      toast.error("No completed history to clear.");
      return;
    }

    const confirmClear = window.confirm(
      `Are you sure you want to clear all ${historyCount} historical approval reports? This action is permanent.`,
    );
    if (!confirmClear) return;

    toast.loading("Clearing approval history...", {
      id: "clear-history-toast",
    });
    try {
      await firestoreService.clearApprovalHistory();
      setAllApprovals((prev) => prev.filter((req) => req.status === "PENDING"));
      toast.success("Successfully cleared all approval history!", {
        id: "clear-history-toast",
      });
    } catch (err) {
      console.error(err);
      toast.error("Failed to clear approval history.", {
        id: "clear-history-toast",
      });
    }
  };

  const handleSearchAnilist = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      const primaryResults = await executeSearch(searchQuery);
      setSearchResults(primaryResults || []);
    } catch (err) {
      toast.error("Failed to search anime");
    } finally {
      setIsSearching(false);
    }
  };

  const handleRequestNewAnime = async (anime) => {
    setSubmittingNewAnime(true);
    try {
      // Prevent duplicate pending anime request
      const anilistId = anime.anilistId || anime.malId;
      const isAlreadyPending = myApprovals.some(
        (req) =>
          req.type === "NEW_ANIME" &&
          req.status === "PENDING" &&
          (req.payload?.anilistId === anilistId ||
            req.payload?.malId === anime.malId),
      );

      if (isAlreadyPending) {
        toast.error("This anime is already pending approval!");
        setSubmittingNewAnime(false);
        return;
      }

      let finalAnilistId = anime.anilistId;
      if (!finalAnilistId && anime.malId) {
        finalAnilistId = await resolveMalIdToAnilistId(anime.malId);
      }

      const docRef = await firestoreService.submitAdminApproval({
        type: "NEW_ANIME",
        studioName,
        studioAvatar: userProfile?.avatarURL || user?.photoURL || null,
        payload: {
          anilistId: finalAnilistId || null,
          malId: anime.malId || null,
          title: anime.title || anime.jname || "Unknown",
          poster: anime.poster || "/default-banner.svg",
        },
      });
      toast.success("Anime request submitted. Pending Admin Approval.");
      setPendingAnimeIds((prev) =>
        new Set(prev).add(anime.anilistId || anime.malId),
      );

      // Opt. refresh queue
      setMyApprovals((prev) => [{ id: docRef.id, ...docRef }, ...prev]);
    } catch (err) {
      toast.error(err.message || "Failed to submit request");
    } finally {
      setSubmittingNewAnime(false);
    }
  };

  const handleSelectExisting = async (anime) => {
    setSelectedAnime(anime);
    setLoadingEpisodes(true);
    setIgrisEpisodes([]);
    try {
      const params = new URLSearchParams({
        animeId: anime.aid || anime.id,
      });
      if (anime.cid) params.append("cid", anime.cid);
      if (anime.cname) params.append("cname", anime.cname);

      const res = await fetch(`/api/igris/catalog?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.episodes) {
        setIgrisEpisodes(data.episodes);
      } else {
        // May not exist yet
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingEpisodes(false);
    }
  };

  const handleSubmitEpisode = async (e) => {
    e.preventDefault();
    if (!selectedAnime || !epNumber || !epTitle || !gDriveLink) {
      toast.error("Please fill in all fields");
      return;
    }

    const targetAnimeId = selectedAnime.aid || selectedAnime.id;
    const isAlreadyPending = myApprovals.some(
      (req) =>
        req.type === "NEW_EPISODE" &&
        req.status === "PENDING" &&
        String(req.payload?.animeId) === String(targetAnimeId) &&
        String(req.payload?.episodeNumber) === String(epNumber),
    );

    if (isAlreadyPending) {
      toast.error(`Episode ${epNumber} is already pending approval!`);
      return;
    }

    setSubmittingEpisode(true);
    try {
      const docRef = await firestoreService.submitAdminApproval({
        type: "NEW_EPISODE",
        studioName,
        studioAvatar: userProfile?.avatarURL || user?.photoURL || null,
        payload: {
          animeId: selectedAnime.aid || selectedAnime.id,
          animeName: selectedAnime.name || selectedAnime.title,
          episodeNumber: epNumber,
          episodeTitle: epTitle,
          gDriveLink: gDriveLink,
        },
      });
      toast.success(
        "Episode submitted successfully. Admins will process and upload the video within a few hours.",
      );
      setEpNumber("");
      setEpTitle("");
      setGDriveLink("");

      setMyApprovals((prev) => [{ id: docRef.id, ...docRef }, ...prev]);
      setIsAddModalOpen(false);
    } catch (err) {
      toast.error(err.message || "Failed to submit episode");
    } finally {
      setSubmittingEpisode(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
        <BrandSpinner size={40} />
      </div>
    );
  }

  if (
    !userProfile ||
    (userProfile.role !== "creator" &&
      userProfile.role !== "admin" &&
      userProfile.role !== "super_admin")
  ) {
    return null; // Redirect handled in useEffect
  }

  if (isAdminView) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] pt-24 text-white">
        <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
          {/* Admin Header */}
          <div className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-red-500">
                ADMIN CONTROL CENTER
              </p>
              <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Creator Submissions Hub
              </h1>
              <p className="mt-2 text-sm text-white/50">
                Audit, verify, and approve new anime requests and episode
                uploads submitted by registered creators.
              </p>
            </div>
            {/* Quick Actions Hub */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={handleCopyAllLinks}
                className="inline-flex items-center gap-2 rounded-[16px] bg-white/5 border border-white/10 px-4 py-3 text-xs font-bold text-white hover:bg-white/10 transition"
              >
                <Copy className="h-3.5 w-3.5" /> Copy All Links
              </button>
              <button
                onClick={handleShareNewAnimeList}
                className="inline-flex items-center gap-2 rounded-[16px] bg-blue-500/10 border border-blue-500/20 px-4 py-3 text-xs font-bold text-blue-400 hover:bg-blue-500/20 transition"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Share New Anime List
              </button>
              <button
                onClick={handleApproveAll}
                className="inline-flex items-center gap-2 rounded-[16px] bg-emerald-500/20 border border-emerald-500/30 px-4 py-3 text-xs font-bold text-emerald-400 hover:bg-emerald-500/30 transition shadow-lg shadow-emerald-500/5"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve All
              </button>
              <button
                onClick={handleRejectAll}
                className="inline-flex items-center gap-2 rounded-[16px] bg-red-500/20 border border-red-500/30 px-4 py-3 text-xs font-bold text-red-400 hover:bg-red-500/30 transition shadow-lg shadow-red-500/5"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject All
              </button>
            </div>
          </div>

          {/* Bento Stats Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
            <div className="relative overflow-hidden rounded-[24px] border border-white/5 bg-white/[0.02] p-6 backdrop-blur-xl transition hover:bg-white/[0.04]">
              <p className="text-xs uppercase tracking-wider text-white/40">
                Pending Queue
              </p>
              <p className="mt-2 text-3xl font-bold text-yellow-400">
                {allApprovals.filter((r) => r.status === "PENDING").length}
              </p>
            </div>
            <div className="relative overflow-hidden rounded-[24px] border border-white/5 bg-white/[0.02] p-6 backdrop-blur-xl transition hover:bg-white/[0.04]">
              <p className="text-xs uppercase tracking-wider text-white/40">
                Approved Actions
              </p>
              <p className="mt-2 text-3xl font-bold text-emerald-400">
                {allApprovals.filter((r) => r.status === "APPROVED").length}
              </p>
            </div>
            <div className="relative overflow-hidden rounded-[24px] border border-white/5 bg-white/[0.02] p-6 backdrop-blur-xl transition hover:bg-white/[0.04]">
              <p className="text-xs uppercase tracking-wider text-white/40">
                Rejected Requests
              </p>
              <p className="mt-2 text-3xl font-bold text-red-400">
                {allApprovals.filter((r) => r.status === "REJECTED").length}
              </p>
            </div>
            <div className="relative overflow-hidden rounded-[24px] border border-white/5 bg-white/[0.02] p-6 backdrop-blur-xl transition hover:bg-white/[0.04]">
              <p className="text-xs uppercase tracking-wider text-white/40">
                Active Creators
              </p>
              <p className="mt-2 text-3xl font-bold text-blue-400">
                {creatorsList.length}
              </p>
            </div>
          </div>

          {/* Admin Tabs Selection */}
          <div className="flex border-b border-white/10 p-1 mb-8 max-w-lg gap-2">
            <button
              onClick={() => setAdminActiveTab("pending")}
              className={`flex-1 rounded-[16px] py-3 text-sm font-semibold transition relative ${adminActiveTab === "pending" ? "bg-white/5 text-white" : "text-white/40 hover:text-white/70"}`}
            >
              Pending Approval
              {allApprovals.filter((r) => r.status === "PENDING").length >
                0 && (
                <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                  {allApprovals.filter((r) => r.status === "PENDING").length}
                </span>
              )}
            </button>
            <button
              onClick={() => setAdminActiveTab("history")}
              className={`flex-1 rounded-[16px] py-3 text-sm font-semibold transition ${adminActiveTab === "history" ? "bg-white/5 text-white" : "text-white/40 hover:text-white/70"}`}
            >
              Approval History
            </button>
            <button
              onClick={() => setAdminActiveTab("creators")}
              className={`flex-1 rounded-[16px] py-3 text-sm font-semibold transition ${adminActiveTab === "creators" ? "bg-white/5 text-white" : "text-white/40 hover:text-white/70"}`}
            >
              Creators Hub
            </button>
          </div>

          {/* Admin Tab Content */}
          {adminActiveTab === "pending" &&
            (loadingAllApprovals ? (
              <div className="flex h-64 items-center justify-center rounded-[24px] bg-white/[0.02]">
                <BrandSpinner size={32} />
              </div>
            ) : allApprovals.filter((r) => r.status === "PENDING").length >
              0 ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {allApprovals
                  .filter((r) => r.status === "PENDING")
                  .map((req) => (
                    <div
                      key={req.id}
                      className="relative rounded-[24px] border border-white/5 bg-white/[0.02] p-6 backdrop-blur-md transition hover:border-white/10 hover:bg-white/[0.03]"
                    >
                      <div className="mb-4 flex items-center justify-between">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${req.type === "NEW_ANIME" ? "bg-blue-500/10 text-blue-400 border border-blue-500/20" : "bg-purple-500/10 text-purple-400 border border-purple-500/20"}`}
                        >
                          {req.type === "NEW_ANIME"
                            ? "Anime Claim Request"
                            : "Episode Upload"}
                        </span>
                        <span className="text-[10px] text-white/30 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {req.createdAt?.toDate
                            ? req.createdAt.toDate().toLocaleDateString()
                            : "Just now"}
                        </span>
                      </div>

                      <div className="mb-5 space-y-1">
                        <p className="text-[10px] text-white/45 uppercase tracking-wider">
                          Studio Origin
                        </p>
                        <p className="text-sm font-bold text-white flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                          {req.studioName}
                        </p>
                      </div>

                      {req.type === "NEW_ANIME" ? (
                        <div className="mb-6 rounded-2xl bg-black/40 p-4 border border-white/5 flex items-center gap-3">
                          <div className="relative h-14 w-10 overflow-hidden rounded-lg bg-white/5 flex-shrink-0">
                            <Image
                              src={req.payload?.poster || "/default-banner.svg"}
                              alt={req.payload?.title || "Anime Poster"}
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[10px] text-white/40">
                              Requested Title
                            </p>
                            <p className="truncate text-sm font-bold text-white">
                              {req.payload?.title || "Unknown"}
                            </p>
                            <p className="text-[10px] text-white/30 mt-0.5">
                              AniList ID: {req.payload?.anilistId || "N/A"}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="mb-6 rounded-2xl bg-black/40 p-4 border border-white/5 space-y-3">
                          <div className="min-w-0">
                            <p className="text-[10px] text-white/40">
                              Target Anime
                            </p>
                            <p className="truncate text-sm font-bold text-white">
                              {req.payload?.animeName || "Unknown"}
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2 border-t border-white/5 pt-2 text-xs">
                            <div>
                              <p className="text-[10px] text-white/40">
                                Episode
                              </p>
                              <p className="font-semibold text-white">
                                Ep {req.payload?.episodeNumber || "?"}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-white/40">
                                Ep Title
                              </p>
                              <p className="font-semibold text-white truncate">
                                {req.payload?.episodeTitle || "N/A"}
                              </p>
                            </div>
                          </div>
                          <div className="border-t border-white/5 pt-2 flex items-center justify-between">
                            <a
                              href={req.payload?.gDriveLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 font-semibold"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" /> View
                              G-Drive Folder
                            </a>
                            {req.payload?.gDriveLink && (
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(
                                    req.payload.gDriveLink,
                                  );
                                  toast.success("Copied link to clipboard!");
                                }}
                                className="inline-flex items-center gap-1 text-[10px] text-white/50 hover:text-white bg-white/5 hover:bg-white/10 px-2.5 py-1 rounded-lg transition border border-white/5 hover:border-white/10"
                              >
                                <Copy className="h-3 w-3" /> Copy
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex gap-3">
                        <button
                          onClick={() =>
                            handleProcessApproval(req.id, "APPROVED")
                          }
                          disabled={processingApproval === req.id}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/25 transition disabled:opacity-50"
                        >
                          {processingApproval === req.id ? (
                            <BrandSpinner size={14} />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          Approve
                        </button>
                        <button
                          onClick={() =>
                            handleProcessApproval(req.id, "REJECTED")
                          }
                          disabled={processingApproval === req.id}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-400 border border-red-500/20 hover:bg-red-500/25 transition disabled:opacity-50"
                        >
                          {processingApproval === req.id ? (
                            <BrandSpinner size={14} />
                          ) : (
                            <XCircle className="h-4 w-4" />
                          )}
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center rounded-[24px] bg-white/[0.02] text-center border border-dashed border-white/10">
                <div className="mb-4 rounded-full bg-emerald-500/10 p-4 text-emerald-400 border border-emerald-500/20">
                  <Check className="h-8 w-8" />
                </div>
                <h3 className="mb-2 text-lg font-semibold text-white">
                  Queue Clean & Clear
                </h3>
                <p className="max-w-sm text-sm text-white/50">
                  All creator requests have been fully processed. You are all
                  caught up!
                </p>
              </div>
            ))}

          {adminActiveTab === "history" &&
            (loadingAllApprovals ? (
              <div className="flex h-64 items-center justify-center rounded-[24px] bg-white/[0.02]">
                <BrandSpinner size={32} />
              </div>
            ) : allApprovals.filter((r) => r.status !== "PENDING").length >
              0 ? (
              <div className="space-y-6">
                <div className="flex justify-end">
                  <button
                    onClick={handleCleanHistory}
                    className="inline-flex items-center gap-2 rounded-[16px] bg-red-500/10 border border-red-500/20 px-4 py-2.5 text-xs font-bold text-red-400 hover:bg-red-500/25 transition shadow-lg shadow-red-500/5 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4" /> Clean All History
                  </button>
                </div>
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {allApprovals
                    .filter((r) => r.status !== "PENDING")
                    .map((req) => (
                      <div
                        key={req.id}
                        className="relative rounded-[24px] border border-white/5 bg-white/[0.01] p-6 backdrop-blur-md transition hover:border-white/10"
                      >
                        <div className="mb-4 flex items-center justify-between">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${req.type === "NEW_ANIME" ? "bg-blue-500/10 text-blue-400 border border-blue-500/20" : "bg-purple-500/10 text-purple-400 border border-purple-500/20"}`}
                          >
                            {req.type === "NEW_ANIME"
                              ? "Anime Claim"
                              : "Episode Upload"}
                          </span>
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${req.status === "APPROVED" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-red-500/10 text-red-400 border border-red-500/20"}`}
                          >
                            {req.status}
                          </span>
                        </div>

                        <div className="mb-4 space-y-1">
                          <p className="text-[10px] text-white/45 uppercase">
                            Studio Origin
                          </p>
                          <p className="text-sm font-bold text-white">
                            {req.studioName}
                          </p>
                        </div>

                        {req.type === "NEW_ANIME" ? (
                          <div className="rounded-xl bg-black/20 p-3 border border-white/5 flex items-center gap-3">
                            <div className="relative h-10 w-7 overflow-hidden rounded bg-white/5 flex-shrink-0">
                              <Image
                                src={
                                  req.payload?.poster || "/default-banner.svg"
                                }
                                alt={req.payload?.title || "Anime Poster"}
                                fill
                                className="object-cover"
                                unoptimized
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-white/80">
                                {req.payload?.title || "Unknown"}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl bg-black/20 p-3 border border-white/5 space-y-1">
                            <p className="truncate text-xs font-semibold text-white/80">
                              {req.payload?.animeName || "Unknown"}
                            </p>
                            <p className="text-[10px] text-white/40">
                              Ep {req.payload?.episodeNumber || "?"} •{" "}
                              {req.payload?.episodeTitle || "N/A"}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center rounded-[24px] bg-white/[0.02] text-center border border-white/5">
                <p className="text-sm text-white/50">
                  No historic action reports found.
                </p>
              </div>
            ))}

          {adminActiveTab === "creators" &&
            (loadingCreators ? (
              <div className="flex h-64 items-center justify-center rounded-[24px] bg-white/[0.02]">
                <BrandSpinner size={32} />
              </div>
            ) : creatorsList.length > 0 ? (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {creatorsList.map((creator) => {
                  const creatorStudio = resolveStudioName(creator);
                  return (
                    <div
                      key={creator.uid}
                      className="relative rounded-[24px] border border-white/5 bg-white/[0.02] p-6 backdrop-blur-md transition hover:border-white/10 hover:bg-white/[0.04]"
                    >
                      <div className="flex items-center gap-4 mb-5">
                        <div className="relative h-12 w-12 overflow-hidden rounded-xl bg-white/[0.05] flex-shrink-0">
                          <Image
                            src={creator.avatarURL || "/default-avatar.svg"}
                            alt={creatorStudio}
                            fill
                            className="object-cover"
                            unoptimized
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-base font-bold text-white truncate">
                            {creatorStudio}
                          </p>
                          <p className="text-xs text-white/45 truncate">
                            {creator.email ||
                              "@" + (creator.username || creator.uid)}
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() =>
                          router.push(`/creator/dashboard?uid=${creator.uid}`)
                        }
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white/5 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition"
                      >
                        <FolderHeart className="h-4 w-4 text-red-500" />
                        Audit Studio Catalog
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center rounded-[24px] bg-white/[0.02] text-center border border-white/5">
                <p className="text-sm text-white/50">
                  No creators registered yet.
                </p>
              </div>
            ))}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] pt-24 text-white">
      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        {targetProfile &&
          (userProfile?.role === "admin" ||
            userProfile?.role === "super_admin") && (
            <div className="mb-6 flex items-center justify-between rounded-[20px] bg-red-500/10 p-4 border border-red-500/20">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-red-400" />
                <p className="text-xs text-white/70">
                  You are currently auditing the studio catalog of{" "}
                  <strong className="text-white">{studioName}</strong>.
                </p>
              </div>
              <button
                onClick={() => router.push("/creator/dashboard")}
                className="rounded-full bg-white/5 px-4 py-1.5 text-xs font-bold hover:bg-white/10"
              >
                Exit Audit Mode
              </button>
            </div>
          )}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {targetProfile ? `${studioName} Dashboard` : "Creator Dashboard"}
            </h1>
            <p className="mt-2 text-sm text-white/50">
              {targetProfile
                ? `Viewing ${studioName}'s catalog and submissions as Admin.`
                : "Manage your studio catalog and upload new episodes."}
            </p>
          </div>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 rounded-full bg-red-500 px-6 py-3 font-bold text-white transition hover:bg-red-600 hover:shadow-[0_0_20px_rgba(239,68,68,0.3)]"
          >
            <Plus className="h-5 w-5" />
            Add Content
          </button>
        </div>

        {loadingStudioAnime ? (
          <div className="flex h-64 items-center justify-center rounded-[24px] bg-white/[0.02]">
            <BrandSpinner size={32} />
          </div>
        ) : studioAnime.length > 0 ? (
          <div className="grid gap-3 sm:gap-4 md:gap-5 grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
            {studioAnime.map((anime) => (
              <div
                key={anime.id}
                onClick={() => {
                  setIsAddModalOpen(true);
                  setAddTab("existing");
                  handleSelectExisting(anime);
                }}
                className="group relative overflow-hidden rounded-xl sm:rounded-[20px] bg-white/[0.04] transition hover:bg-white/[0.08] cursor-pointer hover:shadow-[0_0_30px_rgba(239,68,68,0.1)] hover:border-white/10 border border-transparent"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/40">
                  <Image
                    src={
                      (Array.isArray(anime.poster)
                        ? anime.poster[0]
                        : anime.poster) || "/default-banner.svg"
                    }
                    alt={anime.name}
                    fill
                    className="object-cover transition duration-300 group-hover:scale-105"
                    unoptimized
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                  <div className="absolute bottom-0 left-0 w-full p-1.5 sm:p-3">
                    <h3 className="line-clamp-2 text-[9px] sm:text-xs font-black text-white leading-tight">
                      {anime.name}
                    </h3>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-64 flex-col items-center justify-center rounded-[24px] bg-white/[0.02] text-center">
            <div className="mb-4 rounded-full bg-white/[0.05] p-4 text-white/20">
              <UploadCloud className="h-8 w-8" />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-white">
              No Catalog Found
            </h3>
            <p className="max-w-sm text-sm text-white/50">
              You don't have any anime assigned to your studio yet. Click 'Add
              Content' to claim one.
            </p>
          </div>
        )}
      </div>

      {/* MY SUBMITTED REQUESTS */}
      <div className="mx-auto max-w-7xl px-4 pb-24 sm:px-6 lg:px-8 mt-12">
        <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl mb-6">
          {targetProfile
            ? `${studioName}'s Submitted Requests`
            : "My Submitted Requests"}
        </h2>
        {loadingApprovals ? (
          <div className="flex h-32 items-center justify-center rounded-[24px] bg-white/[0.02]">
            <BrandSpinner size={24} />
          </div>
        ) : myApprovals.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myApprovals.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl bg-white/[0.04] p-5 border border-white/5 relative overflow-hidden"
              >
                <div
                  className={`absolute top-0 left-0 w-full h-1 ${req.status === "APPROVED" ? "bg-emerald-500" : req.status === "REJECTED" ? "bg-red-500" : "bg-yellow-500"}`}
                />
                <div className="flex items-start justify-between mb-3">
                  <span
                    className={`inline-block px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${req.type === "NEW_ANIME" ? "bg-blue-500/20 text-blue-300" : "bg-purple-500/20 text-purple-300"}`}
                  >
                    {req.type === "NEW_ANIME" ? "New Anime" : "New Episode"}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${req.status === "APPROVED" ? "text-emerald-400" : req.status === "REJECTED" ? "text-red-400" : "text-yellow-400"}`}
                  >
                    {req.status || "PENDING"}
                  </span>
                </div>
                {req.type === "NEW_ANIME" ? (
                  <div className="text-sm text-white/80">
                    <p className="font-bold">{req.payload?.title}</p>
                    <p className="text-white/40 mt-1">
                      AniList: {req.payload?.anilistId || "N/A"}
                    </p>
                  </div>
                ) : (
                  <div className="text-sm text-white/80">
                    <p className="font-bold truncate">
                      {req.payload?.animeName}
                    </p>
                    <p className="text-white/40 mt-1">
                      Ep {req.payload?.episodeNumber}:{" "}
                      {req.payload?.episodeTitle}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-[24px] border border-dashed border-white/10 py-12 text-center text-white/40">
            You haven't submitted any requests yet.
          </div>
        )}
      </div>

      {/* ADD CONTENT MODAL */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm cursor-pointer"
          onClick={() => {
            setIsAddModalOpen(false);
            setSelectedAnime(null);
          }}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-[24px] bg-[#111] shadow-2xl cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 p-6">
              <h2 className="text-xl font-bold text-white">Add Content</h2>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsAddModalOpen(false);
                  setSelectedAnime(null);
                }}
                className="relative z-50 rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5 pointer-events-none" />
              </button>
            </div>

            <div className="flex border-b border-white/10 p-2">
              <button
                onClick={() => setAddTab("existing")}
                className={`flex-1 rounded-[16px] py-3 text-sm font-semibold transition ${addTab === "existing" ? "bg-white/5 text-white" : "text-white/40 hover:text-white/70"}`}
              >
                Existing Anime
              </button>
              <button
                onClick={() => setAddTab("new")}
                className={`flex-1 rounded-[16px] py-3 text-sm font-semibold transition ${addTab === "new" ? "bg-white/5 text-white" : "text-white/40 hover:text-white/70"}`}
              >
                New Anime
              </button>
            </div>

            <div className="max-h-[80vh] overflow-y-auto p-6 pb-12">
              {addTab === "existing" && (
                <div>
                  <h3 className="mb-4 text-sm font-semibold text-white/70">
                    Select an anime from your catalog to upload episodes
                  </h3>

                  {!selectedAnime ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {studioAnime.length > 0 ? (
                        studioAnime.map((anime) => (
                          <button
                            key={anime.id}
                            onClick={() => handleSelectExisting(anime)}
                            className="flex items-center gap-3 rounded-[16px] bg-white/[0.04] p-3 text-left transition hover:bg-white/[0.08]"
                          >
                            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-black/40">
                              <Image
                                src={
                                  (Array.isArray(anime.poster)
                                    ? anime.poster[0]
                                    : anime.poster) || "/default-banner.svg"
                                }
                                alt={anime.name}
                                fill
                                className="object-cover"
                                unoptimized
                              />
                            </div>
                            <span className="truncate text-sm font-medium text-white">
                              {anime.name}
                            </span>
                          </button>
                        ))
                      ) : (
                        <p className="col-span-full text-sm text-white/40">
                          No anime in catalog. Please claim a new anime first.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between rounded-xl bg-white/[0.04] p-4">
                        <div className="flex items-center gap-4">
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-black/40">
                            <Image
                              src={
                                (Array.isArray(selectedAnime.poster)
                                  ? selectedAnime.poster[0]
                                  : selectedAnime.poster) ||
                                "/default-banner.svg"
                              }
                              alt={selectedAnime.name}
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          </div>
                          <div>
                            <p className="font-bold text-white">
                              {selectedAnime.name}
                            </p>
                            <button
                              onClick={() => setSelectedAnime(null)}
                              className="text-xs text-red-400 hover:text-red-300"
                            >
                              Change anime
                            </button>
                          </div>
                        </div>
                      </div>

                      <div>
                        <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-white/40">
                          Existing Igris Episodes
                        </h4>
                        {loadingEpisodes ? (
                          <div className="flex justify-center py-4">
                            <BrandSpinner size={24} />
                          </div>
                        ) : igrisEpisodes.length > 0 ? (
                          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 max-h-40 gap-2 overflow-y-auto pr-2">
                            {[...igrisEpisodes]
                              .sort((a, b) => b.episodeNumber - a.episodeNumber)
                              .map((ep) => (
                                <div
                                  key={ep.file_code}
                                  className="flex items-center justify-center rounded-lg bg-white/[0.04] p-2 text-center text-xs font-semibold text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                                  title={`Ep ${ep.episodeNumber}: ${ep.title}`}
                                >
                                  <span className="truncate">
                                    Ep {ep.episodeNumber}
                                  </span>
                                </div>
                              ))}
                          </div>
                        ) : (
                          <p className="text-sm text-white/40">
                            No existing episodes found on Igris.
                          </p>
                        )}
                      </div>

                      <div className="rounded-[16px] bg-red-500/10 border border-red-500/20 p-4 text-sm text-white/80">
                        <h4 className="mb-2 font-bold text-red-400">
                          Upload Terms & Conditions
                        </h4>
                        <ul className="list-inside list-disc space-y-1 text-xs">
                          <li>
                            The episode will be checked by admins before being
                            published.
                          </li>
                          <li>
                            If an official dub is available, your fan-dub will
                            not be accepted.
                          </li>
                          <li>
                            Videos must not contain hardcoded advertisements or
                            watermarks.
                          </li>
                          <li>Ensure the video quality is at least 720p.</li>
                          <li>
                            Provide a publicly accessible Google Drive link.
                          </li>
                        </ul>
                        <p className="mt-3 font-semibold text-yellow-400">
                          ⚠️ Important: Rename your GDrive file to include the
                          episode number (e.g., "01" or "01 - Naruto") before
                          uploading!
                        </p>
                      </div>

                      <form
                        onSubmit={handleSubmitEpisode}
                        className="space-y-4 rounded-[20px] bg-white/[0.04] p-5"
                      >
                        <h4 className="text-sm font-bold text-white">
                          Upload New Episode
                        </h4>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <input
                            type="number"
                            placeholder="Episode Number"
                            value={epNumber}
                            onChange={(e) => setEpNumber(e.target.value)}
                            required
                            min="1"
                            className="w-full rounded-[14px] bg-black/30 px-4 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:ring-2 focus:ring-red-500/50"
                          />
                          <input
                            type="text"
                            placeholder="Episode Title"
                            value={epTitle}
                            onChange={(e) => setEpTitle(e.target.value)}
                            required
                            className="w-full rounded-[14px] bg-black/30 px-4 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:ring-2 focus:ring-red-500/50"
                          />
                        </div>
                        <input
                          type="url"
                          placeholder="Google Drive Downloadable Link"
                          value={gDriveLink}
                          onChange={(e) => setGDriveLink(e.target.value)}
                          required
                          className="w-full rounded-[14px] bg-black/30 px-4 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:ring-2 focus:ring-red-500/50"
                        />
                        <button
                          type="submit"
                          disabled={submittingEpisode}
                          className="flex w-full items-center justify-center gap-2 rounded-full bg-red-500 py-3 font-bold text-white transition hover:bg-red-600 disabled:opacity-50"
                        >
                          {submittingEpisode ? (
                            <BrandSpinner size={16} />
                          ) : (
                            <UploadCloud className="h-4 w-4" />
                          )}
                          Submit to Super Admin
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}

              {addTab === "new" && (
                <div>
                  <form
                    onSubmit={handleSearchAnilist}
                    className="relative mb-6"
                  >
                    <input
                      type="text"
                      placeholder="Search AniList for a new anime..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full rounded-[18px] bg-white/[0.05] px-5 py-4 pl-12 text-sm text-white outline-none placeholder:text-white/30 focus:bg-white/[0.08]"
                    />
                    <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" />
                    <button
                      type="submit"
                      disabled={isSearching || !searchQuery.trim()}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-red-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {isSearching ? <BrandSpinner size={14} /> : "Search"}
                    </button>
                  </form>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {searchResults.map((anime, idx) => {
                      const title = anime.title || anime.jname || "Unknown";
                      const idKey = anime.anilistId || anime.malId || idx;
                      const isPending = pendingAnimeIds.has(idKey);
                      return (
                        <div
                          key={idKey}
                          className="flex flex-col justify-between gap-3 rounded-[18px] bg-white/[0.04] p-4"
                        >
                          <div className="flex gap-3">
                            <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-black/40">
                              <Image
                                src={anime.poster || "/default-banner.svg"}
                                alt={title}
                                fill
                                className="object-cover"
                                unoptimized
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 text-sm font-bold text-white">
                                {title}
                              </p>
                              <p className="mt-1 text-xs text-white/40">
                                {anime.type || anime.format || ""} •{" "}
                                {anime.year || anime.seasonYear || ""}
                              </p>
                            </div>
                          </div>

                          {isPending ? (
                            <div className="w-full rounded-[12px] bg-yellow-500/10 py-2 text-center text-xs font-bold text-yellow-500">
                              Pending Admin Approval
                            </div>
                          ) : (
                            <button
                              onClick={() => handleRequestNewAnime(anime)}
                              disabled={submittingNewAnime}
                              className="w-full rounded-[12px] bg-white/10 py-2 text-xs font-bold text-white transition hover:bg-white/20"
                            >
                              Request to Add
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
