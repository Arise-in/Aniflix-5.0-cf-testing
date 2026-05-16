"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/components/providers/AuthContext";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { firestoreService } from "@/lib/firestoreService";
import BrandSpinner from "@/components/BrandSpinner";
import Image from "next/image";
import { Plus, X, UploadCloud, Search } from "lucide-react";
import { AdvancedSearchAnilist } from "@/lib/Anilistfunctions";

function resolveStudioName(profile) {
  return String(
    profile?.studioName || profile?.username || profile?.name || "",
  ).trim();
}

export default function CreatorDashboardPage() {
  const router = useRouter();
  const { userProfile, loading } = useAuth();

  const [studioAnime, setStudioAnime] = useState([]);
  const [loadingStudioAnime, setLoadingStudioAnime] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState("existing"); // "existing" or "new"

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

  const studioName = resolveStudioName(userProfile);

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

    const fetchStudioAnime = async () => {
      try {
        const q = query(
          collection(db, "anime"),
          where("studio", "==", studioName),
        );
        const snapshot = await getDocs(q);
        const animeList = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        setStudioAnime(animeList);
      } catch (err) {
        console.error("Failed to load studio anime", err);
        toast.error("Failed to load studio anime");
      } finally {
        setLoadingStudioAnime(false);
      }
    };

    fetchStudioAnime();
  }, [loading, userProfile, router, studioName]);

  const handleSearchAnilist = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      const res = await AdvancedSearchAnilist(
        searchQuery,
        null,
        null,
        null,
        null,
        null,
        1,
      );
      setSearchResults(res.media || []);
    } catch (err) {
      toast.error("Failed to search AniList");
    } finally {
      setIsSearching(false);
    }
  };

  const handleRequestNewAnime = async (anime) => {
    setSubmittingNewAnime(true);
    try {
      await firestoreService.submitAdminApproval({
        type: "NEW_ANIME",
        studioName,
        payload: {
          anilistId: anime.id,
          title:
            anime.title?.english || anime.title?.romaji || anime.title?.native,
          poster: anime.coverImage?.large || anime.coverImage?.medium,
        },
      });
      toast.success("Anime request submitted. Pending Admin Approval.");
      setPendingAnimeIds((prev) => new Set(prev).add(anime.id));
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
      const res = await fetch(
        `/api/igris/catalog?animeId=${anime.aid || anime.id}`,
      );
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

    setSubmittingEpisode(true);
    try {
      await firestoreService.submitAdminApproval({
        type: "NEW_EPISODE",
        studioName,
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

  return (
    <div className="min-h-screen bg-[#0a0a0a] pt-24 text-white">
      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Creator Dashboard
            </h1>
            <p className="mt-2 text-sm text-white/50">
              Manage your studio catalog and upload new episodes.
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
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {studioAnime.map((anime) => (
              <div
                key={anime.id}
                className="group relative overflow-hidden rounded-[20px] bg-white/[0.04] transition hover:bg-white/[0.08]"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-black/40">
                  <Image
                    src={
                      anime.poster?.[0] || anime.poster || "/default-banner.svg"
                    }
                    alt={anime.name}
                    fill
                    className="object-cover transition duration-300 group-hover:scale-105"
                    unoptimized
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 w-full p-4">
                    <h3 className="line-clamp-2 text-sm font-bold text-white">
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

      {/* ADD CONTENT MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl overflow-hidden rounded-[24px] bg-[#111] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 p-6">
              <h2 className="text-xl font-bold text-white">Add Content</h2>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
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

            <div className="max-h-[60vh] overflow-y-auto p-6">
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
                                  anime.poster?.[0] ||
                                  anime.poster ||
                                  "/default-banner.svg"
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
                                selectedAnime.poster?.[0] ||
                                selectedAnime.poster ||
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
                          <div className="grid max-h-32 gap-2 overflow-y-auto pr-2">
                            {igrisEpisodes.map((ep) => (
                              <div
                                key={ep.file_code}
                                className="flex items-center justify-between rounded-lg bg-white/[0.02] p-2 px-3 text-sm text-white/70"
                              >
                                <span>
                                  Ep {ep.episodeNumber}: {ep.title}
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
                    {searchResults.map((anime) => {
                      const title =
                        anime.title?.english ||
                        anime.title?.romaji ||
                        anime.title?.native ||
                        "Unknown";
                      const isPending = pendingAnimeIds.has(anime.id);
                      return (
                        <div
                          key={anime.id}
                          className="flex flex-col justify-between gap-3 rounded-[18px] bg-white/[0.04] p-4"
                        >
                          <div className="flex gap-3">
                            <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-black/40">
                              <Image
                                src={
                                  anime.coverImage?.large ||
                                  "/default-banner.svg"
                                }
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
                                {anime.format} • {anime.seasonYear || ""}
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
