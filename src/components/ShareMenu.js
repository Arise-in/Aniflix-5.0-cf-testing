"use client";
import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Share2,
  Link2,
  Send,
  Users,
  X,
  MessageSquare,
  CheckCircle2,
  MonitorSmartphone,
  MessageCircle,
} from "lucide-react";
import { firestoreService } from "@/lib/firestoreService";
import { useAuth } from "@/components/providers/AuthContext";
import { toast } from "sonner";
import Image from "next/image";
import BrandSpinner from "@/components/BrandSpinner";

const ShareMenu = ({ isOpen, onClose, animeData, episodeData = null }) => {
  const { user, userProfile } = useAuth();
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const [sharing, setSharing] = useState({});
  const [activeTab, setActiveTab] = useState("in-app"); // 'in-app' or 'external'

  const fetchFriends = useCallback(async () => {
    setLoading(true);
    try {
      // Get following (Friends manually added), referrals (automatic friends), and fans (followers who might be friends)
      const [following, referrals, followers] = await Promise.all([
        firestoreService.getFollowing(user.uid),
        firestoreService.getUserReferrals(user.uid),
        firestoreService.getFollowers(user.uid),
      ]);

      // Merge all connections into a unique friends list
      // 1. People you follow (Friends)
      // 2. People you referred (Automatic Friends)
      // 3. People who follow you (Fans - we allow sharing with them too)

      const mergedList = [...following];

      // Add referrals if not already in list
      referrals.forEach((ref) => {
        if (!mergedList.find((f) => f.uid === (ref.uid || ref.id))) {
          mergedList.push({
            uid: ref.uid || ref.id,
            username: ref.username,
            avatarURL: ref.avatarURL,
          });
        }
      });

      // Add followers if not already in list (Fans are also friends you can share with)
      followers.forEach((fan) => {
        if (!mergedList.find((f) => f.uid === fan.uid)) {
          mergedList.push(fan);
        }
      });

      const friendsList = mergedList.filter((f) => f && f.uid !== user.uid);

      setFriends(friendsList);
    } catch (error) {
      console.error("Error fetching friends:", error);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (isOpen && user) {
      fetchFriends();
    }
  }, [isOpen, user, fetchFriends]);

  const handleInAppShare = async (friend) => {
    if (!user) {
      toast.error("Please login to share");
      return;
    }

    if (!animeData) {
      toast.error("Anime data is missing");
      return;
    }

    setSharing((prev) => ({ ...prev, [friend.uid]: true }));
    try {
      const isEpisode = !!episodeData;

      // Get host and type from URL if possible
      const urlParams = new URLSearchParams(window.location.search);
      const host = urlParams.get("host") || "zoro";
      const type = urlParams.get("type") || "sub";

      const shareData = {
        type: isEpisode ? "episode_recommendation" : "anime_recommendation",
        senderId: user.uid,
        senderName: userProfile?.username || user.displayName || "A friend",
        senderAvatar: userProfile?.avatarURL || user.photoURL || null,
        animeId: animeData.id,
        animeTitle:
          animeData.title?.english ||
          animeData.title?.romaji ||
          animeData.title?.native ||
          "Unknown Anime",
        animePoster:
          animeData.coverImage?.large || animeData.coverImage?.medium,
        animeDescription:
          animeData.description?.replace(/<[^>]*>/g, "")?.substring(0, 150) ||
          null,
        animeRating: animeData.rating || animeData.averageScore || null,
        animeGenres: animeData.genres?.slice(0, 3) || [],
        note: note.trim(),
        host: host,
        subdub: type,
        ...(isEpisode && {
          episodeNumber: episodeData.epNum || null,
          episodeId: episodeData.epId || null,
          episodeTitle:
            episodeData.title || `Episode ${episodeData.epNum}` || null,
          ...(episodeData.image && { episodeThumbnail: episodeData.image }),
          ...(episodeData.description && {
            episodeDescription: episodeData.description.substring(0, 100),
          }),
        }),
        link: window.location.href,
        timestamp: Date.now(),
      };

      const senderDisplayName =
        userProfile?.username || user.displayName || "A friend";

      await firestoreService.sendNotification(friend.uid, {
        title: `${senderDisplayName} shared an ${isEpisode ? "episode" : "anime"} with you!`,
        message: `${senderDisplayName} shared ${shareData.animeTitle}${isEpisode ? ` Episode ${episodeData.epNum}` : ""} with you`,
        data: shareData,
        type: "share",
      });

      toast.success(`Shared with ${friend.username}!`);
      setSharing((prev) => ({ ...prev, [friend.uid]: "done" }));
    } catch (error) {
      console.error("Error sharing:", error);
      toast.error("Failed to share");
      setSharing((prev) => ({ ...prev, [friend.uid]: false }));
    }
  };

  const handleExternalShare = () => {
    if (!animeData) {
      toast.error("Anime data is missing");
      return;
    }
    const isEpisode = !!episodeData;
    const animeTitle =
      animeData.title?.english ||
      animeData.title?.romaji ||
      animeData.title?.native ||
      "Anime";
    const shareText = `Check out ${animeTitle}${isEpisode ? ` Episode ${episodeData.epNum}` : ""} on Aniflix!\n${window.location.href}`;

    if (navigator.share) {
      navigator
        .share({
          title: "Aniflix Anime",
          text: shareText,
          url: window.location.href,
        })
        .catch(console.error);
    } else {
      navigator.clipboard.writeText(shareText);
      toast.success("Link copied to clipboard!");
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-md bg-black/40 backdrop-blur-2xl border border-white/10 rounded-[24px] shadow-[0_0_40px_rgba(0,0,0,0.5)] overflow-hidden"
          >
            {/* Header */}
            <div className="p-4 border-b border-white/5 flex justify-between items-center">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Share2 size={20} className="text-blue-400" />
                Share {episodeData ? "Episode" : "Anime"}
              </h3>
              <button
                onClick={onClose}
                className="text-white/50 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-white/5">
              <button
                onClick={() => setActiveTab("in-app")}
                className={`flex-1 py-3 text-sm font-medium transition-colors ${activeTab === "in-app" ? "text-blue-400 border-b-2 border-blue-400" : "text-white/40 hover:text-white/60"}`}
              >
                In-App Share
              </button>
              <button
                onClick={() => setActiveTab("external")}
                className={`flex-1 py-3 text-sm font-medium transition-colors ${activeTab === "external" ? "text-blue-400 border-b-2 border-blue-400" : "text-white/40 hover:text-white/60"}`}
              >
                External Share
              </button>
            </div>

            <div className="p-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
              {activeTab === "in-app" ? (
                <div className="space-y-4">
                  {/* Note Input */}
                  <div className="space-y-2">
                    <label className="text-xs text-white/40 uppercase font-bold tracking-wider">
                      Add a short note
                    </label>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Say something about this..."
                      className="w-full bg-white/5 border border-white/10 rounded-[18px] p-4 text-sm text-white placeholder-white/30 focus:outline-none focus:bg-white/10 transition-colors resize-none h-24 shadow-inner"
                    />
                  </div>

                  {/* Friends List */}
                  <div className="space-y-2">
                    <label className="text-xs text-white/40 uppercase font-bold tracking-wider">
                      Share with friends
                    </label>
                    {loading ? (
                      <div className="flex justify-center py-8">
                        <BrandSpinner size={24} />
                      </div>
                    ) : friends.length > 0 ? (
                      <div className="space-y-2">
                        {friends.map((friend) => (
                          <div
                            key={friend.uid}
                            className="flex items-center justify-between p-2 rounded-xl hover:bg-white/5 transition-colors border border-transparent hover:border-white/5 group"
                          >
                            <div className="flex items-center gap-3">
                              <div className="relative w-10 h-10 rounded-full overflow-hidden bg-white/5 border border-white/10">
                                <Image
                                  src={
                                    friend.avatarURL ||
                                    `https://api.dicebear.com/7.x/bottts/svg?seed=${friend.uid}`
                                  }
                                  alt={friend.username}
                                  fill
                                  className="object-cover"
                                  unoptimized
                                />
                              </div>
                              <span className="text-sm font-medium text-white/90">
                                {friend.username}
                              </span>
                            </div>

                            <button
                              onClick={() => handleInAppShare(friend)}
                              disabled={
                                sharing[friend.uid] === "done" ||
                                sharing[friend.uid] === true
                              }
                              className={`p-2 rounded-lg transition-all ${
                                sharing[friend.uid] === "done"
                                  ? "bg-green-500/20 text-green-400"
                                  : sharing[friend.uid] === true
                                    ? "bg-blue-400/20 text-blue-400"
                                    : "bg-white/5 text-white/70 hover:bg-blue-400 hover:text-white group-hover:scale-105"
                              }`}
                            >
                              {sharing[friend.uid] === "done" ? (
                                <CheckCircle2 size={18} />
                              ) : (
                                <Send size={18} />
                              )}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 space-y-2">
                        <Users size={32} className="mx-auto text-white/10" />
                        <p className="text-sm text-white/30">
                          No friends yet. Add some from their profile!
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-6 py-4">
                  <div className="bg-white/5 rounded-[20px] p-4 border border-white/10 flex items-center gap-4 shadow-inner backdrop-blur-md">
                    <div className="relative w-16 aspect-[2/3] rounded-lg overflow-hidden flex-shrink-0 shadow-lg">
                      <Image
                        src={
                          animeData.coverImage?.large ||
                          animeData.coverImage?.medium
                        }
                        alt={
                          animeData.title?.english || animeData.title?.romaji
                        }
                        fill
                        className="object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-bold text-white truncate">
                        {animeData.title?.english || animeData.title?.romaji}
                      </h4>
                      {episodeData && (
                        <p className="text-xs text-blue-400 font-medium">
                          Episode {episodeData.epNum}
                        </p>
                      )}
                      <p className="text-[10px] text-white/40 mt-1 truncate">
                        {window.location.href}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-3">
                    <button
                      onClick={handleExternalShare}
                      className="flex flex-col items-center justify-center gap-2 p-3 bg-white/5 hover:bg-white/10 rounded-[18px] border border-white/5 text-white transition-all active:scale-[0.98] hover:shadow-[0_0_15px_rgba(255,255,255,0.1)]"
                    >
                      <MonitorSmartphone size={24} className="text-blue-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                        System
                      </span>
                    </button>

                    <a
                      href={`https://twitter.com/intent/tweet?text=Check out ${animeData.title?.english || animeData.title?.romaji} on Aniflix!&url=${window.location.href}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center justify-center gap-2 p-3 bg-white/5 hover:bg-[#1DA1F2]/20 hover:border-[#1DA1F2]/50 rounded-[18px] border border-white/5 text-white transition-all active:scale-[0.98]"
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#1DA1F2]"><path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"/></svg>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                        Twitter
                      </span>
                    </a>

                    <a
                      href={`https://wa.me/?text=Check out ${animeData.title?.english || animeData.title?.romaji} on Aniflix! ${window.location.href}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center justify-center gap-2 p-3 bg-white/5 hover:bg-[#25D366]/20 hover:border-[#25D366]/50 rounded-[18px] border border-white/5 text-white transition-all active:scale-[0.98]"
                    >
                      <MessageCircle size={24} className="text-[#25D366]" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                        WhatsApp
                      </span>
                    </a>

                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${window.location.href}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center justify-center gap-2 p-3 bg-white/5 hover:bg-[#1877F2]/20 hover:border-[#1877F2]/50 rounded-[18px] border border-white/5 text-white transition-all active:scale-[0.98]"
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#1877F2]"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                        Facebook
                      </span>
                    </a>
                  </div>

                  <div className="mt-4">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(window.location.href);
                        toast.success("Link copied!");
                      }}
                      className="w-full py-4 bg-white/5 hover:bg-white/10 rounded-[20px] border border-white/10 flex items-center justify-center gap-3 text-white transition-all active:scale-[0.98] shadow-sm backdrop-blur-sm"
                    >
                      <Link2 size={20} className="text-white/80" />
                      <span className="font-semibold tracking-wide">
                        Copy Direct Link
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-white/[0.02] border-t border-white/5 text-center">
              <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">
                Powered by Aniflix Connect
              </p>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ShareMenu;
