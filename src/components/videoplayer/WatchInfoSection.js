"use client";
import React, {
  memo,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Captions } from "lucide-react";
import { toast } from "sonner";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useServerConfig,
  useTitle,
  useServerAvailability,
  useNowPlaying,
  useWatchRoute,
  useSubtype,
  useEpisodeBundleStore,
  useDataInfo,
} from "@/lib/store";
import { useAuth } from "@/components/providers/AuthContext";
import { useAuthModal } from "@/components/AuthModal";
import { firestoreService } from "@/lib/firestoreService";
import { fetchAnimeStats } from "@/lib/animeStatsEdge";
import { useEconomyStore } from "@/lib/store";
import { EconomyWatchBanner } from "@/components/economy/EconomyWidgets";
import {
  ECONOMY_RULES,
  classifyWatchSource,
  consumeWatchMinute,
  endWatchSession,
  getClientFingerprint,
  isUnlimitedActive,
  startWatchSession,
  readGuestWallet,
} from "@/lib/economyService";
import { getServers } from "@/utils/serverConfig";
import {
  getBundleEpisode,
  buildServerAvailability,
} from "@/lib/episodeBundleClient";
import {
  buildWatchUrl,
  isHindiServerName,
  isIgrisServerName,
  normalizeServerName,
} from "@/utils/watchUrl";
import { useClientRouter } from "@/lib/clientRouter";
import { fetchDirectAnimeInfoById } from "@/lib/browserAnilist";
import DOMPurify from 'isomorphic-dompurify';
import ShareButton from "@/components/ShareButton";
import Addtolist from "@/components/details/Addtolist";
import { Modal, ModalContent, ModalBody, Button } from "@nextui-org/react";
import NumberTicker from "@/components/ui/NumberTicker";

const CommentsSection = dynamic(
  () =>
    import("@/components/comments/CommentsSection").then(
      (mod) => mod.CommentsSection,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-[280px] rounded-2xl border border-white/[0.05] bg-[#0a0a0d] skel sm:h-[420px]" />
    ),
  },
);

const PlayerEpisodeList = dynamic(() => import("./PlayerEpisodeList"), {
  ssr: false,
  loading: () => (
    <div className="h-[320px] rounded-2xl border border-white/[0.05] bg-[#0a0a0d] skel sm:h-[520px]" />
  ),
});

// ── Download Modal ─────────────────────────────────────────────────────────────
function DownloadModal({ isOpen, onClose, nowPlaying, animeTitle, epNum }) {
  if (!isOpen) return null;

  const isAnimePahe = !!nowPlaying?.isAnimePahe;
  const isHindi = nowPlaying?.subtype === "hindi" || !!nowPlaying?.isAniflix;
  const downloads = nowPlaying?.downloads || [];
  const fallbackUrl = nowPlaying?.download || null;

  // Group downloads: sub (isDub=false) and eng (isDub=true)
  const subDownloads = downloads.filter((d) => !d.isDub);
  const dubDownloads = downloads.filter((d) => d.isDub);
  const directDownloads = downloads.filter(
    (d) => d?.download || d?.directDownload || d?.link,
  );

  // Byse Hindi dub page: derive from animeTitle
  const byseSearchQuery = animeTitle ? encodeURIComponent(animeTitle) : "";
  const byseUrl = `https://byse.sx/search?q=${byseSearchQuery}`;

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      backdrop="blur"
      hideCloseButton
      placement="center"
      classNames={{
        wrapper: "z-[100000]",
        backdrop: "z-[99999] bg-black/60",
        base: "bg-transparent shadow-none mx-auto p-0",
      }}
    >
      <ModalContent className="w-full flex items-center justify-center max-sm:mb-0 max-sm:pb-0 max-sm:mt-auto">
        <div
          className="relative w-full max-w-[min(92vw,26rem)] rounded-t-[28px] overflow-hidden sm:rounded-2xl"
          style={{
            background: "rgba(12,12,18,0.98)",
            border: "1px solid rgba(255,255,255,0.10)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.8)",
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
            <div>
              <p className="text-[15px] font-bold text-white sm:text-[16px]">
                Download Episode {epNum}
              </p>
              <p className="mt-0.5 text-[11px] text-white/40 sm:text-[12px]">
                {animeTitle}
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="w-4 h-4"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="max-h-[64vh] space-y-3 overflow-y-auto px-4 pb-4 sm:max-h-[70vh] sm:px-5 sm:pb-5">
            {/* Current Player Stream URL */}
            {nowPlaying?.src && !nowPlaying.src.includes(".m3u8") && (
              <div>
                <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2">
                  Current Stream
                </p>
                <a
                  href={nowPlaying.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="flex items-center justify-between w-full px-4 py-3 rounded-xl transition-colors group"
                  style={{
                    background: "rgba(34,197,94,0.08)",
                    border: "1px solid rgba(34,197,94,0.25)",
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{
                        background: "rgba(34,197,94,0.18)",
                        border: "1px solid rgba(34,197,94,0.35)",
                      }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="w-3.5 h-3.5 text-green-400"
                      >
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-green-400 leading-tight">
                        Download Current Video
                      </p>
                      <p className="text-[11px] text-white/40">
                        Raw direct stream URL
                      </p>
                    </div>
                  </div>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="w-4 h-4 text-green-400/50 group-hover:text-green-400 transition-colors"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            )}

            {/* AnimePahe: show sub + dub quality options */}
            {isAnimePahe && downloads.length > 0 && (
              <>
                {subDownloads.length > 0 && (
                  <div>
                    <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2">
                      Sub · Japanese
                    </p>
                    <div className="space-y-1.5">
                      {subDownloads.map((d, i) => (
                        <a
                          key={i}
                          href={d.mp4 || d.download}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-white/8 transition-colors group"
                          style={{
                            background: "rgba(255,255,255,0.04)",
                            border: "1px solid rgba(255,255,255,0.07)",
                          }}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center"
                              style={{
                                background: "rgba(168,85,247,0.15)",
                                border: "1px solid rgba(168,85,247,0.3)",
                              }}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className="w-3.5 h-3.5 text-red-400"
                              >
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                <polyline points="7 10 12 15 17 10" />
                                <line x1="12" y1="15" x2="12" y2="3" />
                              </svg>
                            </div>
                            <div>
                              <p className="text-[13px] font-semibold text-white leading-tight">
                                {d.resolution}p
                              </p>
                              <p className="text-[11px] text-white/40">
                                {d.fansub} · {d.filesize}
                              </p>
                            </div>
                          </div>
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="w-4 h-4 text-white/30 group-hover:text-white/70 transition-colors"
                          >
                            <path d="M5 12h14M12 5l7 7-7 7" />
                          </svg>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {dubDownloads.length > 0 && (
                  <div>
                    <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2 mt-1">
                      Eng Dub
                    </p>
                    <div className="space-y-1.5">
                      {dubDownloads.map((d, i) => (
                        <a
                          key={i}
                          href={d.mp4 || d.download}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-white/8 transition-colors group"
                          style={{
                            background: "rgba(255,255,255,0.04)",
                            border: "1px solid rgba(255,255,255,0.07)",
                          }}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center"
                              style={{
                                background: "rgba(234,179,8,0.12)",
                                border: "1px solid rgba(234,179,8,0.3)",
                              }}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className="w-3.5 h-3.5 text-yellow-400"
                              >
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                <polyline points="7 10 12 15 17 10" />
                                <line x1="12" y1="15" x2="12" y2="3" />
                              </svg>
                            </div>
                            <div>
                              <p className="text-[13px] font-semibold text-white leading-tight">
                                {d.resolution}p · Eng Dub
                              </p>
                              <p className="text-[11px] text-white/40">
                                {d.fansub} · {d.filesize}
                              </p>
                            </div>
                          </div>
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="w-4 h-4 text-white/30 group-hover:text-white/70 transition-colors"
                          >
                            <path d="M5 12h14M12 5l7 7-7 7" />
                          </svg>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Hindi Dub (aniflix/cloudio) → redirect to byse */}
            {isHindi && (
              <div>
                <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2">
                  Hindi Dub
                </p>
                <a
                  href={byseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between w-full px-4 py-3 rounded-xl transition-colors group"
                  style={{
                    background: "rgba(168,85,247,0.08)",
                    border: "1px solid rgba(168,85,247,0.25)",
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{
                        background: "rgba(168,85,247,0.18)",
                        border: "1px solid rgba(168,85,247,0.35)",
                      }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="w-3.5 h-3.5 text-red-400"
                      >
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        <polyline points="15 3 21 3 21 9" />
                        <line x1="10" y1="14" x2="21" y2="3" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-red-300 leading-tight">
                        Download Hindi Dub
                      </p>
                      <p className="text-[11px] text-white/40">
                        Opens byse.sx search
                      </p>
                    </div>
                  </div>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="w-4 h-4 text-red-400/50 group-hover:text-red-400 transition-colors"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            )}

            {!isAnimePahe && !isHindi && directDownloads.length > 0 && (
              <div>
                <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2">
                  Download
                </p>
                <div className="space-y-1.5">
                  {directDownloads.map((entry, index) => {
                    const directUrl =
                      entry?.directDownload ||
                      entry?.download ||
                      entry?.link ||
                      null;
                    if (!directUrl) return null;
                    return (
                      <a
                        key={`${directUrl}-${index}`}
                        href={directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between w-full px-4 py-3 rounded-xl transition-colors group"
                        style={{
                          background: "rgba(255,255,255,0.04)",
                          border: "1px solid rgba(255,255,255,0.08)",
                        }}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center"
                            style={{
                              background: "rgba(255,255,255,0.08)",
                              border: "1px solid rgba(255,255,255,0.15)",
                            }}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="w-3.5 h-3.5 text-white/70"
                            >
                              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                              <polyline points="7 10 12 15 17 10" />
                              <line x1="12" y1="15" x2="12" y2="3" />
                            </svg>
                          </div>
                          <div>
                            <p className="text-[13px] font-semibold text-white leading-tight">
                              {entry?.resolution
                                ? `${entry.resolution}p`
                                : entry?.name || "Direct Download"}
                            </p>
                            <p className="text-[11px] text-white/40">
                              {entry?.isDub ? "English Dub" : "Sub"} · Direct
                              link
                            </p>
                          </div>
                        </div>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="w-4 h-4 text-white/30 group-hover:text-white/70 transition-colors"
                        >
                          <path d="M5 12h14M12 5l7 7-7 7" />
                        </svg>
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Zoro/generic fallback */}
            {!isAnimePahe &&
              !isHindi &&
              directDownloads.length === 0 &&
              fallbackUrl && (
                <div>
                  <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2">
                    Download
                  </p>
                  <a
                    href={fallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between w-full px-4 py-3 rounded-xl transition-colors group"
                    style={{
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.08)",
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center"
                        style={{
                          background: "rgba(255,255,255,0.08)",
                          border: "1px solid rgba(255,255,255,0.15)",
                        }}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="w-3.5 h-3.5 text-white/70"
                        >
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                      </div>
                      <div>
                        <p className="text-[13px] font-semibold text-white leading-tight">
                          Download Episode
                        </p>
                        <p className="text-[11px] text-white/40">
                          Best available quality
                        </p>
                      </div>
                    </div>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-4 h-4 text-white/30 group-hover:text-white/70 transition-colors"
                    >
                      <path d="M5 12h14M12 5l7 7-7 7" />
                    </svg>
                  </a>
                </div>
              )}

            {/* Nothing available */}
            {!isAnimePahe && !isHindi && !fallbackUrl && (
              <p className="text-[13px] text-white/40 text-center py-4">
                No download available for this episode
              </p>
            )}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}

// ── Icons ──────────────────────────────────────────────────────────────────────
const ThumbUp = ({ filled }) => (
  <svg
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[15px] h-[15px]"
  >
    <path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
  </svg>
);
const ThumbDown = ({ filled }) => (
  <svg
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[15px] h-[15px]"
  >
    <path d="M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
  </svg>
);
const MicIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[15px] h-[15px]"
  >
    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="23" />
    <line x1="8" y1="23" x2="16" y2="23" />
  </svg>
);
const SubCCIcon = () => <Captions className="w-[15px] h-[15px]" />;
const MonitorIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[15px] h-[15px]"
  >
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <line x1="8" y1="21" x2="16" y2="21" />
    <line x1="12" y1="17" x2="12" y2="21" />
  </svg>
);
const FlagIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[15px] h-[15px]"
  >
    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
    <line x1="4" y1="22" x2="4" y2="15" />
  </svg>
);
const DownloadIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[15px] h-[15px]"
  >
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

// ── Helpers ────────────────────────────────────────────────────────────────────
const formatCount = (n) => {
  if (n === null || n === undefined) return "0";
  const num = Number(n);
  if (num >= 1000000)
    return (num / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(num);
};
const formatDate = (dateObj) => {
  if (!dateObj?.year) return null;
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const m = dateObj.month ? months[dateObj.month - 1] + " " : "";
  const d = dateObj.day ? dateObj.day + ", " : "";
  return `${m}${d}${dateObj.year}`;
};

// ── Add to List Shortcut Dropdown ─────────────────────────────────────────────
const ATLPlayIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[14px] h-[14px] flex-shrink-0"
  >
    <polygon points="5 3 19 12 5 21 5 3" />
  </svg>
);
const ATLCheckIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[14px] h-[14px] flex-shrink-0"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);
const ATLEditIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="#22c55e"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[14px] h-[14px] flex-shrink-0"
  >
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

function AddToListDropdown({
  list,
  onOpenEditor,
  onQuickStatus,
  size = "md",
  collapsed = false,
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("touchstart", h);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("touchstart", h);
    };
  }, []);
  const isWatching = list?.status === "watching";
  const isFinished = list?.status === "completed";
  const sz = size === "sm" ? "h-8 px-4 text-[12px]" : "h-9 px-5 text-[13px]";
  return (
    <div className="relative flex-shrink-0" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`${sz} rounded-full bg-white text-black font-bold hover:bg-white/90 transition-all shadow-sm flex items-center gap-1.5 overflow-hidden justify-center`}
      >
        <span
          className={`overflow-hidden transition-all duration-300 ease-in-out whitespace-nowrap ${collapsed && !open ? "max-w-0 opacity-0 ml-0" : "max-w-[80px] opacity-100"}`}
        >
          {list?.status === "watching"
            ? "Watching"
            : list?.status === "completed"
              ? "Finished"
              : "Add to List"}
        </span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="w-[12px] h-[12px] opacity-60 flex-shrink-0"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-[300] bg-[#111111] border border-white/10 rounded-xl shadow-[0_8px_30px_rgba(0,0,0,0.7)] py-1.5 min-w-[170px] overflow-hidden">
          <button
            onClick={() => {
              onQuickStatus("watching");
              setOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/5 transition-colors ${isWatching ? "bg-white/5" : ""}`}
          >
            <ATLPlayIcon />
            <span className="text-[13px] font-semibold text-white/90 leading-none">
              {isWatching ? "✓ Watching" : "Watching"}
            </span>
          </button>
          <button
            onClick={() => {
              onQuickStatus("completed");
              setOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/5 transition-colors ${isFinished ? "bg-white/5" : ""}`}
          >
            <ATLCheckIcon />
            <span className="text-[13px] font-semibold text-white/90 leading-none">
              {isFinished ? "✓ Finished" : "Finished"}
            </span>
          </button>
          <div className="my-1.5 border-t border-white/[0.06]" />
          <button
            onClick={() => {
              onOpenEditor();
              setOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/5 transition-colors"
          >
            <ATLEditIcon />
            <span className="text-[13px] font-semibold text-[#22c55e] leading-none">
              Open editor
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

// ── Server icon renderer ───────────────────────────────────────────────────────
function ServerIcon({ icon, size = 28 }) {
  if (!icon) return null;
  // Robust replacement for width and height in SVG strings
  const updatedIcon = icon
    .replace(/(width=["'])(?:[^"']*)(["'])/i, `$1${size}$2`)
    .replace(/(height=["'])(?:[^"']*)(["'])/i, `$1${size}$2`);

  return (
    <span
      className="flex-shrink-0 rounded-full overflow-hidden inline-flex items-center justify-center"
      style={{ width: size, height: size, minWidth: size }}
      dangerouslySetInnerHTML={{
        __html: DOMPurify.sanitize(updatedIcon, {
          USE_PROFILES: { svg: true, svgFilters: true },
          ADD_TAGS: ["iframe", "embed", "object"],
          ADD_ATTR: ["allowfullscreen", "frameborder", "sandbox", "scrolling"],
        }),
      }}
    />
  );
}

// ── Desktop Server Dropdown ────────────────────────────────────────────────────
function ServerDropdown({ servers, activeServer, activeLanguage, onSelect }) {
  const { user } = useAuth();
  const { watchSession, wallet } = useEconomyStore();
  const router = useRouter();
  const hasPoints = watchSession?.pointsRemaining > 0 || wallet?.points > 0;
  const hasUnlimited =
    isUnlimitedActive(watchSession?.unlimitedUntil) ||
    isUnlimitedActive(wallet?.unlimitedUntil);
  const lockPremium = !hasPoints && !hasUnlimited;
  const isPremiumServer = (s) => {
    if (isIgrisServerName(s?.alias) || isIgrisServerName(s?.name)) return false;
    const paidServers = new Set([
      "AnimePahe",
      "Reanime",
      "Vmoly",
      "Mirror",

      "Kamish",
      "Jima",
      "Cloudio",
      "Anikoto",
    ]);
    const normalized = normalizeServerName(s?.alias || s?.name);
    if (!normalized) return false;
    return paidServers.has(normalized);
  };

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(() => {
    const activeObj = servers.find((s) => s.name === activeServer);
    if (activeObj?.language === "hindi") return "hindi";
    if (activeLanguage === "sub") return "sub";
    return "eng";
  });
  useEffect(() => {
    const activeObj = servers.find((s) => s.name === activeServer);
    const nextCategory =
      activeObj?.language === "hindi"
        ? "hindi"
        : activeLanguage === "sub"
          ? "sub"
          : "eng";
    setCategory((current) =>
      current === nextCategory ? current : nextCategory,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLanguage, activeServer]);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const allServers = useMemo(
    () => [
      ...servers.filter((s) => s.type === "aniflix"),
      ...servers.filter((s) => s.type === "animepahe"),
      ...servers.filter((s) => s.type === "zoro"),
      ...servers.filter((s) => s.type === "miruro"),
    ].sort((a, b) => (a.priority || 99) - (b.priority || 99)),
    [servers],
  );
  const grouped = useMemo(() => {
    const out = { hindi: [], eng: [], sub: [] };
    const seenEng = new Set();
    const seenSub = new Set();
    const seenHindi = new Set();
    for (const s of allServers) {
      const serverKey = s.alias || s.name;
      if (s.language === "hindi") {
        if (!seenHindi.has(serverKey)) {
          seenHindi.add(serverKey);
          out.hindi.push(s);
        }
      } else if (s.type === "zoro" || s.type === "animepahe") {
        if (!seenEng.has(serverKey)) {
          seenEng.add(serverKey);
          out.eng.push(s);
        }
        if (!seenSub.has(serverKey)) {
          seenSub.add(serverKey);
          out.sub.push(s);
        }
      } else if (s.language === "english" || s.language === "eng") {
        if (!seenEng.has(serverKey)) {
          seenEng.add(serverKey);
          out.eng.push(s);
        }
      } else if (s.language === "sub") {
        if (!seenSub.has(serverKey)) {
          seenSub.add(serverKey);
          out.sub.push(s);
        }
      }
    }
    return out;
  }, [allServers]);
  const visible = grouped[category] || [];
  const descs = {
    Filemoon: "Hindi · Fast CDN",
    RpmShare: "Hindi · Multi quality",
    Cloudio: "Hindi · HLS stream",
    Reanime: "Bellion · English dub / sub",
    Anikai: "Bellion · English dub / sub",
    AnimePahe: "English · High speed",
    Anikoto: "English · Multi quality",
    Tank: "Hindi · Fast Server",
    Tusk: "Hindi · Backup Server",
    Vmoly: "Hindi · Icy Cyan",
    Mirror: "Hindi · Shadow Purple",

    Kamish: "Hindi · Dragon Red",
    Jima: "Hindi · Venom Teal",
  };

  const tabs = useMemo(() => {
    const t = [];
    if (grouped.hindi.length > 0) t.push({ key: "hindi", label: "HIN" });
    if (grouped.eng.length > 0) t.push({ key: "eng", label: "ENG" });
    if (grouped.sub.length > 0) t.push({ key: "sub", label: "JAP" });
    return t;
  }, [grouped]);

  // Find the active server object for the button label
  const activeObj = allServers.find((s) => s.name === activeServer);
  const activeAlias = activeObj?.alias || activeObj?.name || "Server";

  return (
    <div className="relative hidden sm:block" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 h-9 px-4 rounded-full transition-all text-[13px] font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/5"
      >
        {activeObj?.icon ? (
          <ServerIcon icon={activeObj.icon} size={18} />
        ) : (
          <MonitorIcon />
        )}
        <span>{activeAlias}</span>
      </button>
      {open && (
        <div
          className="absolute left-0 bottom-[calc(100%+12px)] z-[1000] min-w-[280px] rounded-[24px] p-2 backdrop-blur-2xl"
          style={{
            background: "rgba(10, 10, 12, 0.65)",
            boxShadow: "0 20px 50px rgba(0,0,0,0.6)",
          }}
        >
          <div className="flex items-center gap-1 rounded-[16px] bg-white/[0.05] p-1 mb-2">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setCategory(tab.key)}
                className={`flex-1 h-10 rounded-[14px] text-[13px] font-semibold tracking-[0.08em] transition-all ${category === tab.key ? "bg-white text-black shadow-[0_6px_18px_rgba(255,255,255,0.08)]" : "text-white/55 hover:text-white"}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <p className="w-full pb-1 text-center text-[11px] font-bold uppercase tracking-[0.18em] text-white/36">
            Shadow Army
          </p>
          {visible.length === 0 && (
            <div className="px-3 py-2 text-[12px] text-white/40">
              No servers available
            </div>
          )}
          {visible.map((s) => {
            const active = activeServer === s.name;
            const isLocked = lockPremium && isPremiumServer(s);
            return (
              <button
                key={s.name}
                onClick={() => {
                  if (isLocked) {
                    if (!user)
                      toast.error(
                        "Free watch time exhausted. Please sign in to continue watching.",
                      );
                    else
                      toast.error(
                        "You are out of points. Complete tasks to watch more.",
                      );
                    router.push("/economy");
                    return;
                  }
                  onSelect(s);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-3.5 rounded-[18px] px-3 py-2.5 text-left transition-all relative group ${active ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}
              >
                <div
                  className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl overflow-hidden border transition-all ${active ? "border-white/20 bg-white/10" : "border-white/5 bg-white/5 group-hover:border-white/10"}`}
                >
                  {s.icon ? (
                    <ServerIcon icon={s.icon} size={24} />
                  ) : (
                    <div className="text-white/40 group-hover:text-white/60">
                      <MonitorIcon />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-[14px] font-bold leading-tight ${active ? "text-white" : "text-white/80"}`}
                  >
                    {s.alias || s.name}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-white/30 truncate">
                    {descs[s.name] || "Multi quality"}
                  </p>
                </div>
                <div className="flex-shrink-0 flex items-center gap-2">
                  {isLocked && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-3.5 h-3.5 text-yellow-500/80"
                    >
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                  )}
                  {active && (
                    <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="black"
                        strokeWidth="4"
                        className="w-3 h-3"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Mobile Server Glass Toast ──────────────────────────────────────────────────
function MobileServerToast({
  servers,
  activeServer,
  activeLanguage,
  onSelect,
  onClose,
}) {
  const { user } = useAuth();
  const { watchSession, wallet } = useEconomyStore();
  const router = useRouter();

  const hasPoints = watchSession?.pointsRemaining > 0 || wallet?.points > 0;
  const hasUnlimited =
    isUnlimitedActive(watchSession?.unlimitedUntil) ||
    isUnlimitedActive(wallet?.unlimitedUntil);
  const lockPremium = !hasPoints && !hasUnlimited;

  const isPremiumServer = (s) => {
    if (isIgrisServerName(s?.alias) || isIgrisServerName(s?.name)) return false;
    const paidServers = new Set([
      "AnimePahe",
      "Reanime",
      "Vmoly",
      "Mirror",

      "Kamish",
      "Jima",
      "Cloudio",
      "Anikoto",
    ]);
    const normalized = normalizeServerName(s?.alias || s?.name);
    if (!normalized) return false;
    return paidServers.has(normalized);
  };

  const [category, setCategory] = useState(() => {
    const activeObj = servers.find((s) => s.name === activeServer);
    if (activeObj?.language === "hindi") return "hindi";
    if (activeLanguage === "sub") return "sub";
    return "eng";
  });

  useEffect(() => {
    const activeObj = servers.find((s) => s.name === activeServer);
    const nextCategory =
      activeObj?.language === "hindi"
        ? "hindi"
        : activeLanguage === "sub"
          ? "sub"
          : "eng";
    setCategory((current) =>
      current === nextCategory ? current : nextCategory,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLanguage, activeServer]);

  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    setTimeout(() => document.addEventListener("touchstart", h), 50);
    return () => document.removeEventListener("touchstart", h);
  }, [onClose]);

  const allServers = [
    ...servers.filter((s) => s.type === "aniflix"),
    ...servers.filter((s) => s.type === "animepahe"),
    ...servers.filter((s) => s.type === "zoro"),
    ...servers.filter((s) => s.type === "miruro"),
  ].sort((a, b) => (a.priority || 99) - (b.priority || 99));
  const grouped = { hindi: [], eng: [], sub: [] };
  const seenEng = new Set();
  const seenSub = new Set();
  const seenHindi = new Set();
  for (const s of allServers) {
    const serverKey = s.alias || s.name;
    if (s.language === "hindi") {
      if (!seenHindi.has(serverKey)) {
        seenHindi.add(serverKey);
        grouped.hindi.push(s);
      }
    } else if (s.type === "zoro" || s.type === "animepahe") {
      if (!seenEng.has(serverKey)) {
        seenEng.add(serverKey);
        grouped.eng.push(s);
      }
      if (!seenSub.has(serverKey)) {
        seenSub.add(serverKey);
        grouped.sub.push(s);
      }
    } else if (s.language === "english" || s.language === "eng") {
      if (!seenEng.has(serverKey)) {
        seenEng.add(serverKey);
        grouped.eng.push(s);
      }
    } else if (s.language === "sub") {
      if (!seenSub.has(serverKey)) {
        seenSub.add(serverKey);
        grouped.sub.push(s);
      }
    }
  }
  const visible = grouped[category] || [];
  const descs = {
    Filemoon: "Hindi · Fast CDN",
    RpmShare: "Hindi · Multi quality",
    Cloudio: "Hindi · HLS stream",
    Reanime: "Bellion · English dub / sub",
    Anikai: "Bellion · English dub / sub",
    AnimePahe: "English · High speed",
    Anikoto: "English · Multi quality",
    Tank: "Hindi · Fast Server",
    Tusk: "Hindi · Backup Server",
    Vmoly: "Hindi · Icy Cyan",
    Mirror: "Hindi · Shadow Purple",

    Kamish: "Hindi · Dragon Red",
    Jima: "Hindi · Venom Teal",
  };

  const tabs = [];
  if (grouped.hindi.length > 0) tabs.push({ key: "hindi", label: "HIN" });
  if (grouped.eng.length > 0) tabs.push({ key: "eng", label: "ENG" });
  if (grouped.sub.length > 0) tabs.push({ key: "sub", label: "JAP" });

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center px-4 pb-[84px] sm:hidden animate-in fade-in slide-in-from-bottom-5 duration-300">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        ref={ref}
        className="relative w-full max-w-[min(92vw,26rem)] max-h-[60vh] overflow-hidden rounded-[24px] backdrop-blur-xl"
        style={{
          background: "rgba(10, 10, 14, 0.6)",
          boxShadow:
            "0 10px 40px rgba(0,0,0,0.6)",
        }}
      >
        <div className="flex justify-center pt-2 pb-0.5">
          <div className="w-10 h-1 rounded-full bg-white/10" />
        </div>
        <div className="max-h-[min(62vh,34rem)] overflow-y-auto px-4 pb-4">
          <div className="flex items-center gap-1 rounded-[14px] bg-white/[0.04] p-1 border border-white/[0.05] mx-2 backdrop-blur-md">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setCategory(tab.key)}
                className={`flex-1 h-9 rounded-[10px] text-[12px] font-bold tracking-[0.05em] transition-all duration-300 backdrop-blur-md ${category === tab.key ? "bg-white text-black shadow-lg" : "text-white/40 hover:text-white hover:bg-white/5"}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <p className="w-full pb-1 mt-3 text-[10px] font-bold uppercase tracking-[0.25em] text-white/20 text-center">
            Servers
          </p>
          <div className="pb-4">
            {visible.length === 0 && (
              <div className="px-5 py-2 text-[12px] text-white/40">
                No servers available
              </div>
            )}
            {visible.map((s) => {
              const active = activeServer === s.name;
              const isLocked = lockPremium && isPremiumServer(s);
              return (
                <button
                  key={s.name}
                  onClick={() => {
                    if (isLocked) {
                      if (!user)
                        toast.error(
                          "Free watch time exhausted. Please sign in to continue watching.",
                        );
                      else
                        toast.error(
                          "You are out of points. Complete tasks to watch more.",
                        );
                      router.push("/economy");
                      return;
                    }
                    onSelect(s);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3.5 rounded-[20px] px-4 py-3 text-left transition-all backdrop-blur-sm ${isLocked ? "opacity-60 cursor-not-allowed" : ""}`}
                  style={
                    active && !isLocked
                      ? {
                          background: `linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0)), ${s.accentBg}`,
                          boxShadow: `inset 0 0 0 1px ${s.accentBorder}, 0 8px 24px rgba(0,0,0,0.3)`,
                        }
                      : {}
                  }
                >
                  <div
                    className="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl border transition-all"
                    style={{
                      background: active
                        ? "rgba(255,255,255,0.08)"
                        : "rgba(255,255,255,0.05)",
                      borderColor: active ? s.accentBorder : "rgba(255,255,255,0.08)",
                      boxShadow: active ? `0 0 0 3px ${s.accentBg}` : "none",
                    }}
                  >
                    {s.icon ? (
                      <ServerIcon icon={s.icon} size={28} />
                    ) : (
                      <div className="text-white/40">
                        <MonitorIcon />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className="text-[15px] font-bold leading-tight"
                      style={{
                        color: active ? s.accentText : "rgba(255,255,255,0.9)",
                      }}
                    >
                      {s.alias || s.name}
                    </p>
                    <p
                      className="mt-1 text-[12px] leading-snug"
                      style={{ color: "rgba(255,255,255,0.42)" }}
                    >
                      {category === "hindi"
                        ? "Hindi Dub"
                        : category === "eng"
                          ? "English Dub"
                          : "Japanese Sub"}
                      {" \u00B7 "}
                      {descs[s.name] || "Multi quality"}
                    </p>
                  </div>
                  {active && !isLocked && (
                    <div
                      className="w-6 h-6 rounded-full flex items-center justify-center"
                      style={{ background: s.accentText }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="rgba(0,0,0,0.8)"
                        strokeWidth="3.5"
                        className="w-3.5 h-3.5"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                  )}
                  {isLocked && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-4 h-4 flex-shrink-0 text-white/40"
                    >
                      <rect
                        x="3"
                        y="11"
                        width="18"
                        height="11"
                        rx="2"
                        ry="2"
                      ></rect>
                      <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── Dub Language Picker — Desktop dropdown ─────────────────────────────────────
function DubDropdown({ activeLanguage, onSelect, onClose, hindiAvailable }) {
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    // slight delay so the right-click that opened this doesn't immediately close it
    const t = setTimeout(() => document.addEventListener("mousedown", h), 80);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", h);
    };
  }, [onClose]);

  const allLangs = [
    { value: "hindi", label: "Hindi Dub", desc: "Cloudio / Filemoon" },
    {
      value: "english",
      label: "English Dub",
      desc: "Bellion · English dubbed",
    },
    { value: "sub", label: "Sub", desc: "Bellion · Japanese with subs" },
  ];
  const langs = hindiAvailable
    ? allLangs
    : allLangs.filter((l) => l.value !== "hindi");

  return (
    <div
      ref={ref}
      className="absolute left-0 bottom-[calc(100%+12px)] z-[1000] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.6)] py-2 min-w-[210px] backdrop-blur-2xl"
      style={{
        background: "rgba(10, 10, 12, 0.65)",
      }}
    >
      <p className="text-[11px] font-semibold text-white/35 uppercase tracking-wider px-4 pb-2 pt-1">
        Select Language
      </p>
      {langs.map((l) => {
        const active = activeLanguage === l.value;
        return (
          <button
            key={l.value}
            onClick={() => {
              onSelect(l.value);
              onClose();
            }}
            className={`w-full flex items-center gap-3.5 px-4 py-3 text-left transition-all relative group ${active ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}
          >
            <div
              className={`w-6 h-6 rounded-full border-[1.5px] flex-shrink-0 flex items-center justify-center transition-all ${active ? "border-white bg-white/10" : "border-white/20 group-hover:border-white/40"}`}
            >
              {active && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  className="w-3.5 h-3.5 text-white"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </div>
            <div>
              <p className={`text-[14px] font-bold leading-tight ${active ? "text-white" : "text-white/80"}`}>
                {l.label}
              </p>
              <p className="text-[11px] text-white/30 mt-0.5">{l.desc}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ── Dub Language Picker — Mobile bottom sheet toast ────────────────────────────
function DubMobileToast({ activeLanguage, onSelect, onClose, hindiAvailable }) {
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const t = setTimeout(() => document.addEventListener("touchstart", h), 80);
    return () => {
      clearTimeout(t);
      document.removeEventListener("touchstart", h);
    };
  }, [onClose]);

  const allLangs = [
    { value: "hindi", label: "Hindi Dub", desc: "Cloudio / Filemoon" },
    {
      value: "english",
      label: "English Dub",
      desc: "Bellion · English dubbed",
    },
    { value: "sub", label: "Sub", desc: "Bellion · Japanese with subs" },
  ];
  const langs = hindiAvailable
    ? allLangs
    : allLangs.filter((l) => l.value !== "hindi");

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center px-4 pb-[84px] sm:hidden animate-in fade-in slide-in-from-bottom-5 duration-300">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        ref={ref}
        className="relative w-full max-w-[min(92vw,24rem)] max-h-[60vh] overflow-hidden rounded-[24px] border border-white/10 backdrop-blur-xl"
        style={{
          background: "rgba(10,10,14,0.75)",
          boxShadow:
            "0 10px 40px rgba(0,0,0,0.6), inset 0 1px 1px rgba(255,255,255,0.05)",
        }}
      >
        <div className="flex justify-center pt-2 pb-0.5">
          <div className="w-10 h-1 rounded-full bg-white/10" />
        </div>
        <p className="w-full pb-2 text-center text-[11px] font-bold text-white/30 uppercase tracking-[0.25em] px-4">
          Language Select
        </p>
        <div className="max-h-[min(58vh,32rem)] overflow-y-auto pb-4">
          {langs.map((l) => {
            const active = activeLanguage === l.value;
            return (
              <button
                key={l.value}
                onClick={() => {
                  onSelect(l.value);
                  onClose();
                }}
                className="w-full flex items-center gap-3 px-5 py-3.5 text-left active:bg-white/5 transition-colors backdrop-blur-sm"
              >
                <div
                  className={`w-5 h-5 rounded-full border-[1.5px] flex-shrink-0 flex items-center justify-center ${active ? "border-red-500 bg-red-500/20" : "border-white/25"}`}
                >
                  {active && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      className="w-3 h-3 text-red-100"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
                <div>
                  <p
                    className={`text-[15px] font-semibold leading-tight ${active ? "text-white" : "text-white/75"}`}
                  >
                    {l.label}
                  </p>
                  <p className="text-[12px] text-white/35 mt-0.5">{l.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── Main ───────────────────────────────────────────────────────────────────────
const WatchOverviewCard = memo(function WatchOverviewCard({
  cardExpanded,
  onToggle,
  onCollapse,
  cardBg,
  infoHref,
  viewsLabel,
  startDate,
  endDate,
  epDescription,
  description,
  coverImage,
  title,
  studioName,
  status,
  totalEpisodes,
  genres,
  dominantColor,
  source,
}) {
  const dc = dominantColor;

  return (
    <div className="rounded-xl mx-4 mt-3 overflow-hidden" style={cardBg}>
      <button
        onClick={onToggle}
        className="w-full text-left px-4 pt-4 pb-3 group"
      >
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[13px] font-bold text-white">
                {viewsLabel}
              </span>
              {startDate && (
                <span className="text-[13px] text-white/55">{startDate}</span>
              )}
            </div>
            {epDescription && (
              <p
                className={`text-[13px] text-white/80 leading-relaxed ${cardExpanded ? "" : "line-clamp-2"}`}
              >
                {epDescription}
              </p>
            )}
            {!epDescription && description && !cardExpanded && (
              <p className="text-[13px] text-white/80 leading-relaxed line-clamp-2">
                {description}
              </p>
            )}
          </div>
          <div
            className={`flex-shrink-0 mt-0.5 text-white/50 group-hover:text-white/80 transition-all duration-200 ${cardExpanded ? "rotate-180" : ""}`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </div>
      </button>

      {cardExpanded && (
        <div className="px-4 pb-4">
          <div className="border-t border-white/[0.10] pt-4 flex gap-4">
            {coverImage && (
              <Link href={infoHref} className="flex-shrink-0">
                <div className="w-[72px] sm:w-[88px] aspect-[2/3] relative rounded-lg overflow-hidden border border-white/15 shadow-lg">
                  <Image
                    src={coverImage}
                    alt={title || ""}
                    fill
                    className="object-cover"
                  />
                </div>
              </Link>
            )}
            <div className="flex-1 min-w-0">
              <Link href={infoHref}>
                <h3 className="text-[16px] sm:text-[18px] font-bold text-white leading-snug hover:underline mb-3">
                  {title}
                </h3>
              </Link>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5">
                {studioName && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                      Studio
                    </p>
                    <p className="text-[12px] font-bold text-white leading-snug">
                      {studioName}
                    </p>
                  </div>
                )}
                {status && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                      Status
                    </p>
                    <p className="text-[12px] font-bold text-white">{status}</p>
                  </div>
                )}
                {totalEpisodes && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                      Episodes
                    </p>
                    <p className="text-[12px] font-bold text-white">
                      {totalEpisodes}
                    </p>
                  </div>
                )}
                {(startDate || endDate) && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                      Aired
                    </p>
                    <p className="text-[12px] font-bold text-white leading-snug">
                      {startDate}
                      {endDate && endDate !== startDate ? ` - ${endDate}` : ""}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {description && (
            <div className="mt-4 pt-4 border-t border-white/[0.10]">
              <p className="text-[13px] text-white/75 leading-relaxed">
                {description}
              </p>
              {source && (
                <p className="text-[11px] text-white/35 mt-1.5 italic">
                  (Source: {source})
                </p>
              )}
            </div>
          )}

          {genres.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {genres.map((genre) => (
                <span
                  key={genre}
                  className="px-3 py-1 rounded-full text-[12px] font-semibold text-white"
                  style={
                    dc
                      ? {
                          background: `hsl(${dc.h.toFixed(1)}, ${Math.min(100, Math.max(80, dc.s * 1.4)).toFixed(1)}%, 50%)`,
                          boxShadow: `0 6px 20px hsl(${dc.h.toFixed(1)}, ${dc.s.toFixed(1)}%, 15%, 0.5)`,
                        }
                      : { background: "rgba(255,255,255,0.20)" }
                  }
                >
                  {genre}
                </span>
              ))}
            </div>
          )}

          <button
            onClick={onCollapse}
            className="mt-4 text-[13px] font-semibold text-white/50 hover:text-white/80 transition-colors flex items-center gap-1 ml-auto"
          >
            Show less
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-3.5 h-3.5 rotate-180"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
});

const WatchCommentsBlock = memo(function WatchCommentsBlock({
  commentsExpanded,
  onToggle,
  commentsCount,
  animeId,
  animeTitle,
  animePoster,
  currentEpNum,
  isDesktop,
  onCountChange,
}) {
  return (
    <div className="mt-2 px-4">
      <button
        onClick={onToggle}
        className="sm:hidden w-full flex items-center justify-between py-3 border-b border-white/[0.07]"
      >
        <div className="flex items-center gap-2">
          {commentsCount !== null && (
            <span className="text-[15px] font-bold text-white">
              {commentsCount}
            </span>
          )}
          <span className="text-[15px] font-bold text-white">Comments</span>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-[17px] h-[17px] text-white/60"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </div>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`w-4 h-4 text-white/50 transition-transform duration-200 ${commentsExpanded ? "rotate-180" : ""}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div className={`${commentsExpanded ? "block" : "hidden"} sm:block`}>
        <CommentsSection
          animeId={animeId}
          animeTitle={animeTitle}
          animePoster={animePoster}
          epNum={currentEpNum}
          enabled={isDesktop || commentsExpanded}
          onCountChange={onCountChange}
        />
      </div>
    </div>
  );
});

const WatchMobileEpisodeRail = memo(function WatchMobileEpisodeRail({
  isDesktop,
  animeId,
  data,
  setEpisodeList,
  provider,
  currentEpNum,
  initialAnizipEpisodes,
}) {
  if (isDesktop) return null;

  return (
    <div className="mt-4 w-[98%] mx-auto lg:hidden">
      <PlayerEpisodeList
        id={animeId}
        data={data}
        setwatchepdata={setEpisodeList}
        onprovider={provider}
        epnum={currentEpNum}
        initialAnizipEpisodes={initialAnizipEpisodes}
      />
    </div>
  );
});

const WatchEconomyBannerBlock = memo(function WatchEconomyBannerBlock({
  isGuest,
  isControlled,
  sourceLabel,
  sourceType,
}) {
  const blocked = useEconomyStore((state) =>
    Boolean(state.watchSession?.blocked && state.watchSession?.controlled),
  );
  const blockReason = useEconomyStore(
    (state) => state.watchSession?.blockedReason || null,
  );

  return (
    <div className="px-4">
      <EconomyWatchBanner
        compact
        className="mt-1"
        isGuest={isGuest}
        isControlled={isControlled}
        blocked={blocked}
        blockReason={blockReason}
        sourceLabel={sourceLabel}
        sourceType={sourceType}
      />
    </div>
  );
});

export default function WatchInfoSection({
  data: initialData,
  epNum,
  session,
  animeId,
  provider,
  initialEpTitle,
  initialEpDesc,
  initialAnizipEpisodes,
}) {
  const [data, setData] = useState(initialData);
  const { navigate } = useClientRouter();
  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [animeStats, setAnimeStats] = useState({
    views: 0,
    likes: 0,
    collections: 0,
  });
  const [episodeViews, setEpisodeViews] = useState(0);
  const [episodeViewsLoaded, setEpisodeViewsLoaded] = useState(false);
  const animeStatsRef = useRef(animeStats);
  const episodeViewsRef = useRef(0);
  const [openlist, setOpenlist] = useState(false);
  const [list, setList] = useState(null);
  const [showMobileServers, setShowMobileServers] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);

  // Dub button state
  const [showDubDropdown, setShowDubDropdown] = useState(false);
  const [isDubHovered, setIsDubHovered] = useState(false);
  const [showDubMobileToast, setShowDubMobileToast] = useState(false); // mobile sheet
  const [activeDubLang, setActiveDubLang] = useState("sub"); // tracks last chosen lang
  const dubBtnRef = useRef(null);
  const longPressTimer = useRef(null);
  const [dominantColor, setDominantColor] = useState(null);
  const [episodeList, setEpisodeList] = useState(null);
  const [cardExpanded, setCardExpanded] = useState(false);
  const [commentsExpanded, setCommentsExpanded] = useState(false);
  const [commentsCount, setCommentsCount] = useState(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const { user, userProfile } = useAuth();
  const setWallet = useEconomyStore((state) => state.setWallet);
  const setWatchSession = useEconomyStore((state) => state.setWatchSession);
  const resetWatchSession = useEconomyStore((state) => state.resetWatchSession);

  // Initialize guest wallet if not logged in
  useEffect(() => {
    if (
      !user &&
      typeof window !== "undefined" &&
      !useEconomyStore.getState().wallet
    ) {
      setWallet(readGuestWallet());
    }
  }, [user, setWallet]);

  const setDataInfo = useDataInfo((state) => state.setDataInfo);
  const userProfileRef = useRef(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setIsDesktop(mq.matches);
    const h = (e) => setIsDesktop(e.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);

  useEffect(() => {
    animeStatsRef.current = animeStats;
  }, [animeStats]);
  useEffect(() => {
    episodeViewsRef.current = episodeViews;
  }, [episodeViews]);
  useEffect(() => {
    userProfileRef.current = userProfile || null;
  }, [userProfile]);
  const viewTrackedRef = useRef(false);
  const playerClickedRef = useRef(false);
  const viewTimerRef = useRef(null);
  const economySessionRef = useRef(null);
  const economySecondsRef = useRef(0);
  const economyActiveRef = useRef(false);
  const economyIntervalRef = useRef(null);
  const economySourceRef = useRef(null);
  const economySessionKeyRef = useRef("");
  const isVisibleRef = useRef(true);
  const { openAuthModal } = useAuthModal();
  const animetitle = useTitle((s) => s.animetitle) ?? "english";
  const serverScopeAnimeId = useServerConfig((s) => s.currentAnimeId);
  const rawSelectedServer = useServerConfig((s) => s.selectedServer) ?? null;
  const rawSelectedServers = useServerConfig((s) => s.selectedServers) ?? { eng: null, sub: null, hindi: null };
  const setSelectedServerStore = useServerConfig((s) => s.setSelectedServer);
  const setDubLanguageStore = useServerConfig((s) => s.setDubLanguage);
  const rawManualHindiServer = useServerConfig((s) => s.manualHindiServer);
  const setManualHindiServerStore = useServerConfig(
    (s) => s.setManualHindiServer,
  );
  const setSubtypeStore = useSubtype((s) => s.setSubType);
  const servers = useMemo(() => getServers(), []);
  const bundle = useEpisodeBundleStore((s) => s.bundle);
  const setAvailability = useServerAvailability((s) => s.setAvailability);
  const storeAvailability = useServerAvailability((s) => s.availability);
  const storePrefetchDone = useServerAvailability((s) => s.prefetchDone);
  const nowPlayingDownload = useNowPlaying(
    (s) => s.nowPlaying?.download ?? null,
  );
  const nowPlayingDownloads = useNowPlaying(
    (s) => s.nowPlaying?.downloads ?? [],
  );
  const nowPlayingSubtype = useNowPlaying((s) => s.nowPlaying?.subtype ?? null);
  const nowPlayingProvider = useNowPlaying(
    (s) => s.nowPlaying?.provider ?? null,
  );
  const nowPlayingIsAnimePahe = useNowPlaying(
    (s) => s.nowPlaying?.isAnimePahe === true,
  );
  const nowPlayingIsAniflix = useNowPlaying(
    (s) => s.nowPlaying?.isAniflix === true,
  );
  const nowPlayingSrc = useNowPlaying((s) => s.nowPlaying?.src ?? null);
  const watchAnimeId = useWatchRoute((s) => s.animeId);
  const watchEpNum = useWatchRoute((s) => s.epNum);
  const watchRouteType = useWatchRoute((s) => s.type);

  useEffect(() => {
    setData(initialData);
    if (initialData) {
      setDataInfo(initialData);
    }
  }, [initialData, setDataInfo]);

  useEffect(() => {
    if (!initialData?._fallback) return undefined;

    let cancelled = false;

    async function recoverAnimeInfo() {
      try {
        const response = await fetch(
          `/api/anime/info?id=${encodeURIComponent(String(animeId || initialData?.id || ""))}`,
          {
            cache: "no-store",
          },
        );

        let json = null;
        try {
          json = await response.json();
        } catch {
          json = null;
        }

        let nextData = json?.data || null;
        const resolvedId =
          json?.resolvedId ||
          (Number.isFinite(Number(initialData?.id))
            ? String(initialData.id)
            : null);

        if (!nextData && resolvedId) {
          nextData = await fetchDirectAnimeInfoById(resolvedId);
        }

        if (!cancelled && nextData) {
          setData(nextData);
          setDataInfo(nextData);
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to recover watch page anime info:", error);
        }
      }
    }

    recoverAnimeInfo();
    return () => {
      cancelled = true;
    };
  }, [animeId, initialData, setDataInfo]);
  const watchRouteServer = useWatchRoute((s) => s.server);
  const setWatchRoute = useWatchRoute((s) => s.setRoute);
  const infoHref = useMemo(
    () => (data?.id ? `/anime/info/${data.id}` : "#"),
    [data?.id],
  );
  const nowPlayingSnapshot = useMemo(
    () => ({
      download: nowPlayingDownload,
      downloads: nowPlayingDownloads,
      subtype: nowPlayingSubtype,
      provider: nowPlayingProvider,
      isAnimePahe: nowPlayingIsAnimePahe,
      isAniflix: nowPlayingIsAniflix,
      src: nowPlayingSrc,
    }),
    [
      nowPlayingDownload,
      nowPlayingDownloads,
      nowPlayingSubtype,
      nowPlayingProvider,
      nowPlayingIsAnimePahe,
      nowPlayingIsAniflix,
      nowPlayingSrc,
    ],
  );
  const isRouteForCurrentAnime =
    watchAnimeId && String(watchAnimeId) === String(animeId);
  const isScopedToCurrentAnime =
    serverScopeAnimeId && String(serverScopeAnimeId) === String(animeId);

  const currentEpNum =
    isRouteForCurrentAnime && watchEpNum ? watchEpNum : epNum;

  const bundleEpisode = useMemo(
    () => getBundleEpisode(bundle, currentEpNum),
    [bundle, currentEpNum],
  );
  const bundleAvailability = useMemo(
    () => buildServerAvailability(bundleEpisode),
    [bundleEpisode],
  );
  const serverAvailability = bundleEpisode
    ? bundleAvailability
    : storeAvailability;
  const prefetchDone = bundleEpisode ? true : storePrefetchDone;

  useEffect(() => {
    if (bundleEpisode) {
      setAvailability(bundleAvailability);
    }
  }, [bundleEpisode, bundleAvailability, setAvailability]);

  useEffect(() => {
    if (bundle?.anime?.episodes?.length) {
      setEpisodeList(bundle.anime.episodes);
    }
  }, [bundle]);

  const visibleServers = useMemo(
    () => {
      if (bundleEpisode?.servers) {
        const localHexToRgb = (hex) => {
          const normalized = String(hex || "#ef4444").replace("#", "");
          const parsed = parseInt(
            normalized.length === 3
              ? normalized.split("").map((char) => char + char).join("")
              : normalized,
            16,
          );
          return `${(parsed >> 16) & 255},${(parsed >> 8) & 255},${parsed & 255}`;
        };

        const result = [];
        const colors = ["#4CC9F0", "#8B5CF6", "#EF4444", "#14B8A6", "#3b82f6", "#a855f7", "#22c55e", "#ffc107", "#e91e63"];
        let colorIndex = 0;
        
        const processGroup = (groupName, language, typeDefault) => {
          const list = bundleEpisode.servers[groupName] || [];
          for (const s of list) {
            const name = s.server_name || s.server_alias;
            const streamProvider = s.stream_provider || "";
            
            let type = typeDefault;
            if (streamProvider === "miruro") {
              type = "miruro";
            } else if (streamProvider === "desidub") {
              type = "aniflix";
            } else if (streamProvider === "animepahe") {
              type = "animepahe";
            }
            
            const theme = colors[colorIndex % colors.length];
            colorIndex++;
            const rgb = localHexToRgb(theme);

            result.push({
              name,
              alias: s.server_alias || name,
              type,
              stream_provider: streamProvider,
              language,
              priority: s.desidub_server_index ?? (streamProvider === "miruro" ? 2 + colorIndex * 0.1 : 10),
              icon: s.icon || null,
              theme,
              accentBg: `rgba(${rgb},0.18)`,
              accentBorder: `rgba(${rgb},0.45)`,
              accentText: theme,
              mode: s.is_embed ? "iframe" : "direct",
              raw_link: s.raw_link || s.link,
              did: s.did,
            });
          }
        };

        processGroup("hindi", "hindi", "aniflix");
        processGroup("eng", "english", "miruro");
        processGroup("jap", "sub", "miruro");

        return result.sort((a, b) => (a.priority || 99) - (b.priority || 99));
      }

      return servers.filter((s) => {
        if (!bundleEpisode) {
          if (s.type === "zoro" || s.type === "animepahe") return true;
          if (s.type === "aniflix") {
            if (!prefetchDone) return true;
            return (
              isIgrisServerName(s.name) ||
              isIgrisServerName(s.alias) ||
              serverAvailability[s.name] === true
            );
          }
          return false;
        }

        if (s.type === "zoro" || s.type === "reanime") {
          return (
            serverAvailability.Reanime === true ||
            serverAvailability.Zoro === true ||
            serverAvailability.Anikai === true ||
            serverAvailability.Bellion === true
          );
        }
        if (s.type === "animepahe")
          return serverAvailability.AnimePahe === true;
        if (s.type === "aniflix")
          return (
            isIgrisServerName(s.name) ||
            isIgrisServerName(s.alias) ||
            serverAvailability[s.name] === true
          );
        return false;
      });
    },
    [servers, bundleEpisode, prefetchDone, serverAvailability],
  );

  // Show Hindi option if any aniflix server is visible AND it's a Hindi server
  const hindiAvailable = useMemo(
    () =>
      visibleServers.some(
        (s) => s.type === "aniflix" && isHindiServerName(s.name),
      ),
    [visibleServers],
  );

  const isHindiSelected = activeDubLang === "hindi" && hindiAvailable;
  const activeLanguage = isHindiSelected
    ? "hindi"
    : activeDubLang === "english"
      ? "english"
      : "sub";

  const mappedLangKey = activeLanguage === "english" ? "eng" : activeLanguage === "sub" ? "sub" : "hindi";
  const selectedServer = isScopedToCurrentAnime ? rawSelectedServers[mappedLangKey] : null;
  const manualHindiServer = isScopedToCurrentAnime
    ? rawManualHindiServer
    : null;

  const preferredHindiServer = useMemo(() => {
    const availableHindi = visibleServers
      .filter((s) => s.type === "aniflix" && isHindiServerName(s.name))
      .map((s) => s.name);
    const availableSet = new Set(availableHindi);
    const pick = (candidate) => {
      if (!candidate) return null;
      const canonical = normalizeServerName(candidate) || candidate;
      if (availableSet.size === 0) return canonical;
      return availableSet.has(canonical) ? canonical : null;
    };
    return (
      pick(manualHindiServer) ||
      pick(watchRouteServer) ||
      pick(selectedServer?.name) ||
      (availableHindi.length ? availableHindi[0] : null)
    );
  }, [visibleServers, manualHindiServer, watchRouteServer, selectedServer]);
  const visibleServerNames = useMemo(
    () => new Set(visibleServers.map((server) => server.name)),
    [visibleServers],
  );
  const preferredEnglishServerName = useMemo(() => {
    const zoroServer =
      visibleServers.find((server) => server.type === "zoro") || null;
    if (zoroServer) return zoroServer.name;
    const animePaheServer =
      visibleServers.find((server) => server.type === "animepahe") || null;
    if (animePaheServer) return animePaheServer.name;
    return zoroServer?.name || null;
  }, [visibleServers]);

  const economySource = useMemo(
    () =>
      classifyWatchSource({
        provider: nowPlayingProvider || provider || null,
        selectedServer,
        nowPlaying: {
          provider: nowPlayingProvider || null,
          isAnimePahe: nowPlayingIsAnimePahe,
          isAniflix: nowPlayingIsAniflix,
        },
        watchRouteServer,
      }),
    [
      nowPlayingProvider,
      provider,
      selectedServer,
      nowPlayingIsAnimePahe,
      nowPlayingIsAniflix,
      watchRouteServer,
    ],
  );

  const setSelectedServer = useCallback(
    (nextServer) => {
      const currentMappedLangKey = activeLanguage === "english" ? "eng" : activeLanguage === "sub" ? "sub" : "hindi";
      setSelectedServerStore(nextServer, animeId, currentMappedLangKey);
    },
    [animeId, activeLanguage, setSelectedServerStore],
  );
  const setDubLanguage = useCallback(
    (nextLanguage) => {
      setDubLanguageStore(nextLanguage, animeId);
    },
    [animeId, setDubLanguageStore],
  );
  const setManualHindiServer = useCallback(
    (nextServerName) => {
      setManualHindiServerStore(nextServerName, animeId);
    },
    [animeId, setManualHindiServerStore],
  );
  const setSubtype = useCallback(
    (nextSubtype) => {
      setSubtypeStore(nextSubtype, animeId);
    },
    [animeId, setSubtypeStore],
  );

  useEffect(() => {
    if (!isRouteForCurrentAnime) return;
    if (watchRouteType === "hindi") {
      setActiveDubLang((curr) => curr === "hindi" ? curr : "hindi");
      return;
    }
    if (watchRouteType === "dub") {
      setActiveDubLang((curr) => curr === "english" ? curr : "english");
      return;
    }
    if (watchRouteType === "sub") {
      setActiveDubLang((curr) => curr === "sub" ? curr : "sub");
      return;
    }
    if (
      selectedServer?.type === "aniflix" &&
      isHindiServerName(selectedServer.name)
    ) {
      setActiveDubLang((curr) => curr === "hindi" ? curr : "hindi");
    } else if (selectedServer?.type === "aniflix") {
      // For non-hindi aniflix servers (like Anikoto), default to sub if not already set to dub
      setActiveDubLang((curr) => curr === "hindi" ? "sub" : curr);
    }
  }, [isRouteForCurrentAnime, selectedServer, watchRouteType]);

  useEffect(() => {
    if (selectedServer?.type !== "aniflix" || !selectedServer?.name) return;
    const normalizedName = normalizeServerName(selectedServer.name) || selectedServer.name;
    if (
      isHindiServerName(normalizedName) &&
      manualHindiServer !== normalizedName
    ) {
      setManualHindiServer(normalizedName);
    }
  }, [manualHindiServer, selectedServer, setManualHindiServer]);

  const [currentEpTitle, setCurrentEpTitle] = useState(initialEpTitle);
  const [currentEpDesc, setCurrentEpDesc] = useState(initialEpDesc);

  useEffect(() => {
    if (!isRouteForCurrentAnime || !data?.id) return;

    // When episode changes, update local metadata
    const findMeta = () => {
      if (bundleEpisode) {
        setCurrentEpTitle(bundleEpisode.ep_title || `Episode ${currentEpNum}`);
        setCurrentEpDesc(bundleEpisode.synopsis || null);
        return;
      }

      const episodes = Array.isArray(data?.episodes)
        ? data.episodes
        : Array.isArray(episodeList)
          ? episodeList
          : [];
      const ep = episodes.find(
        (e) => Number(e.number || e.ep_no) === Number(currentEpNum),
      );
      if (ep) {
        const title =
          ep.title?.en ||
          ep.title?.["x-jat"] ||
          ep.title ||
          ep.ep_title ||
          `Episode ${currentEpNum}`;
        const desc =
          ep.overview || ep.description || ep.summary || ep.synopsis || null;
        setCurrentEpTitle(title);
        setCurrentEpDesc(desc);
      }
    };
    findMeta();
  }, [currentEpNum, isRouteForCurrentAnime, data, episodeList, bundleEpisode]);

  const routeServerCanonical =
    normalizeServerName(watchRouteServer) || watchRouteServer || null;
  const routeServerVisible =
    routeServerCanonical && visibleServerNames.has(routeServerCanonical)
      ? routeServerCanonical
      : null;

  const safeSelectedServer = selectedServer;

  const selectedAnimePaheName =
    safeSelectedServer?.type === "animepahe" && safeSelectedServer?.name && visibleServerNames.has(safeSelectedServer.name)
      ? safeSelectedServer.name
      : null;

  const selectedHindiName =
    safeSelectedServer?.type === "aniflix" && safeSelectedServer?.name && isHindiServerName(safeSelectedServer.name) && visibleServerNames.has(safeSelectedServer.name)
      ? normalizeServerName(safeSelectedServer.name) || safeSelectedServer.name
      : null;

  const activeServerName =
    safeSelectedServer?.name && visibleServerNames.has(safeSelectedServer.name)
      ? safeSelectedServer.name
      : selectedAnimePaheName
        ? selectedAnimePaheName
        : isHindiSelected
          ? selectedHindiName || preferredHindiServer || routeServerVisible || preferredEnglishServerName || null
          : routeServerVisible || preferredEnglishServerName || null;

  useEffect(() => {
    if (!prefetchDone) return;
    if (selectedServer?.type === "aniflix" && isHindiServerName(selectedServer.name) && !hindiAvailable) {
      setSelectedServer(null);
      setActiveDubLang("sub");
      setDubLanguage("sub");
    }
    if (
      selectedServer?.type === "animepahe" &&
      !visibleServers.some((server) => server.type === "animepahe")
    ) {
      setSelectedServer(null);
      setActiveDubLang("sub");
      setDubLanguage("sub");
    }
    if (
      selectedServer?.type === "zoro" &&
      !visibleServers.some((server) => server.type === "zoro")
    ) {
      setSelectedServer(null);
      setActiveDubLang("sub");
      setDubLanguage("sub");
    }
  }, [
    prefetchDone,
    selectedServer,
    hindiAvailable,
    visibleServers,
    setSelectedServer,
    setDubLanguage,
  ]);

  const handleQuickStatus = useCallback(
    async (statusValue) => {
      if (!user) {
        openAuthModal();
        return;
      }
      const { firestoreService: fs } = await import("@/lib/firestoreService");
      const { toast } = await import("sonner");
      try {
        const entry = {
          progress: list?.progress || 0,
          status: statusValue,
          score: list?.score || 0,
          startDate:
            statusValue === "watching" && !list?.startDate
              ? new Date().toISOString().split("T")[0]
              : list?.startDate || null,
          finishDate:
            statusValue === "completed"
              ? new Date().toISOString().split("T")[0]
              : list?.finishDate || null,
          repeat: list?.repeat || 0,
          notes: list?.notes || null,
          title: data?.title?.english || data?.title?.romaji || null,
          coverImage:
            data?.coverImage?.extraLarge || data?.coverImage?.large || null,
          genres: data?.genres || [],
          isAdult: Boolean(data?.isAdult || data?._aniflixData?.isAdult),
        };
        await fs.markAnimeStatus(user.uid, data?.id, statusValue, entry);
        setList({ id: data?.id, ...entry });
        toast.success(
          statusValue === "watching"
            ? "Added to Watching"
            : "Marked as Finished",
        );
      } catch {
        toast.error("Something went wrong");
      }
    },
    [user, list, data, openAuthModal],
  );

  // Realtime stats subscription
  useEffect(() => {
    if (!data?.id) return;
    const unsub = firestoreService.subscribeToAnimeStats(
      data.id,
      (nextStats) => {
        setAnimeStats((prev) => ({
          ...prev,
          views: Number.isFinite(Number(nextStats?.views))
            ? Number(nextStats.views)
            : prev?.views || 0,
          likes: Number.isFinite(Number(nextStats?.likes))
            ? Number(nextStats.likes)
            : prev?.likes || 0,
          collections: Number.isFinite(Number(nextStats?.collections))
            ? Number(nextStats.collections)
            : prev?.collections || 0,
        }));
      },
    );
    return () => unsub();
  }, [data?.id]);

  useEffect(() => {
    if (!data?.id || !currentEpNum) {
      setEpisodeViews(0);
      setEpisodeViewsLoaded(false);
      return undefined;
    }

    let cancelled = false;
    setEpisodeViewsLoaded(false);

    Promise.resolve(
      fetchAnimeStats(data.id, {
        epNum: currentEpNum,
        uid: user?.uid || null,
        fallbackViews: animeStatsRef.current.views || 0,
        fallbackLikes: animeStatsRef.current.likes || 0,
        fallbackCollections: animeStatsRef.current.collections || 0,
        fallbackEpisodeViews: 0,
      }),
    )
      .then((result) => {
        if (cancelled || !result) return;
        const nextEpisodeViews = Number.isFinite(Number(result.episodeViews))
          ? Math.max(0, Number(result.episodeViews))
          : 0;
        setEpisodeViews(nextEpisodeViews);
        setEpisodeViewsLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setEpisodeViewsLoaded(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentEpNum, data?.id, user?.uid]);

  // Track view: only after user clicks the player AND stays 60 seconds
  useEffect(() => {
    if (!data?.id || !currentEpNum) return;

    let cancelled = false;
    const viewQualificationMs = 5 * 1000;

    // Reset state when episode changes
    viewTrackedRef.current = false;
    playerClickedRef.current = false;
    if (viewTimerRef.current) {
      clearTimeout(viewTimerRef.current);
      viewTimerRef.current = null;
    }

    const startTimer = () => {
      if (viewTrackedRef.current || viewTimerRef.current) return;
      viewTimerRef.current = setTimeout(() => {
        if (viewTrackedRef.current) return;
        viewTrackedRef.current = true;
        Promise.resolve(
          firestoreService.trackEpisodeView(
            data.id,
            currentEpNum,
            user?.uid || null,
            animeStatsRef.current.views || 0,
            episodeViewsRef.current || 0,
          ),
        ).then((result) => {
          if (cancelled || !result) return;
          const nextViews = Number.isFinite(Number(result.views))
            ? Number(result.views)
            : 0;
          const nextEpisodeViews = Number.isFinite(Number(result.episodeViews))
            ? Math.max(0, Number(result.episodeViews))
            : 0;
          if (nextViews > 0) {
            setAnimeStats((prev) =>
              nextViews > (prev?.views || 0)
                ? { ...prev, views: nextViews }
                : prev,
            );
          }
          setEpisodeViews(nextEpisodeViews);
          setEpisodeViewsLoaded(true);
        });
      }, viewQualificationMs);
    };

    const clearTimer = () => {
      if (viewTimerRef.current) {
        clearTimeout(viewTimerRef.current);
        viewTimerRef.current = null;
      }
    };

    const handlePlaybackState = (event) => {
      const detail = event?.detail || {};
      if (detail.paused === false) {
        playerClickedRef.current = true;
        startTimer();
        return;
      }

      if (detail.paused === true) {
        clearTimer();
      }
    };

    // Listen for playback state, with click fallback for older surfaces.
    const playerContainer = document.getElementById("player-container");
    const handlePlayerClick = () => {
      playerClickedRef.current = true;
      startTimer();
      // Remove listener after first click
      playerContainer?.removeEventListener("click", handlePlayerClick);
      playerContainer?.removeEventListener("touchstart", handlePlayerClick);
    };

    window.addEventListener("arise-player-state", handlePlaybackState);

    if (playerContainer) {
      playerContainer.addEventListener("click", handlePlayerClick);
      playerContainer.addEventListener("touchstart", handlePlayerClick);
    }

    return () => {
      cancelled = true;
      clearTimer();
      window.removeEventListener("arise-player-state", handlePlaybackState);
      playerContainer?.removeEventListener("click", handlePlayerClick);
      playerContainer?.removeEventListener("touchstart", handlePlayerClick);
    };
  }, [data?.id, currentEpNum, user?.uid]);

  useEffect(() => {
    if (!data?.id || !currentEpNum) return undefined;

    const classification = economySource;
    const sessionKey = `${user?.uid || "guest"}:${animeId}:${currentEpNum}:${classification.sourceType || "unknown"}:${classification.sourceName || "unknown"}`;
    economySourceRef.current = classification;

    if (economySessionKeyRef.current !== sessionKey) {
      economySecondsRef.current = 0;
      economySessionRef.current = null;
      economyActiveRef.current = false;
      economySessionKeyRef.current = sessionKey;
    }

    if (!classification.isControlled) {
      economyActiveRef.current = false;
      economySecondsRef.current = 0;
      economySessionRef.current = null;
      economySessionKeyRef.current = "";
      resetWatchSession();
      return undefined;
    }

    let cancelled = false;
    let consumeInFlight = false;

    const getProfile = () => userProfileRef.current || null;
    const getCurrentPoints = () => {
      const profile = getProfile();
      if (!user) {
        const guestWallet = useEconomyStore.getState().wallet;
        return Number(guestWallet?.points ?? ECONOMY_RULES.guestHiddenBalance);
      }
      return Number(
        profile?.points ??
          profile?.wallet?.points ??
          profile?.stats?.points ??
          0,
      );
    };
    const getUnlimitedUntil = () => {
      const profile = getProfile();
      if (!user) {
        return useEconomyStore.getState().wallet?.unlimitedUntil || null;
      }
      return profile?.unlimitedUntil || profile?.wallet?.unlimitedUntil || null;
    };
    const syncWatchSession = (patch) => {
      if (cancelled) return;
      setWatchSession((prev) => ({
        ...prev,
        ...patch,
      }));
    };
    const clearTimer = () => {
      if (economyIntervalRef.current) {
        clearInterval(economyIntervalRef.current);
        economyIntervalRef.current = null;
      }
    };
    const releaseSession = async ({
      reason = "paused",
      blocked = false,
      blockReason = null,
      message = null,
    } = {}) => {
      const session = economySessionRef.current;
      economySessionRef.current = null;
      economyActiveRef.current = false;
      clearTimer();
      syncWatchSession({
        active: false,
        blocked,
        blockedReason: blocked ? blockReason : null,
        controlled: classification.isControlled,
        sourceName: classification.sourceName,
        sourceType: classification.sourceType,
        pointsRemaining: getCurrentPoints(),
        secondsToNextPoint: null,
        unlimitedUntil: getUnlimitedUntil(),
        sessionId: null,
        startedAt: null,
        lastTickAt: Date.now(),
        showBanner: true,
        message: blocked ? message : null,
      });

      if (session?.sessionId) {
        try {
          await endWatchSession({
            uid: user?.uid || null,
            sessionId: session.sessionId,
            reason,
            guest: !user,
          });
        } catch (error) {
          if (!cancelled) {
            console.warn("Failed to end economy watch session:", error);
          }
        }
      }
    };
    const startSession = async () => {
      if (cancelled || economyActiveRef.current) return;
      if (!isVisibleRef.current || document.hidden) return;

      const profile = getProfile();
      const unlimitedUntil =
        profile?.unlimitedUntil || profile?.wallet?.unlimitedUntil || null;

      try {
        const started = await startWatchSession({
          uid: user?.uid || null,
          source: {
            provider: nowPlayingProvider || provider || null,
            selectedServer,
            nowPlaying: {
              provider: nowPlayingProvider || null,
              isAnimePahe: nowPlayingIsAnimePahe,
              isAniflix: nowPlayingIsAniflix,
            },
            watchRouteServer,
          },
          episode: {
            animeId,
            episodeNumber: Number(currentEpNum) || null,
          },
          fingerprint: getClientFingerprint(),
          guest: !user,
        });

        if (cancelled || !started?.controlled) return;

        economySessionRef.current = {
          sessionId: started.sessionId,
          controlled: started.controlled,
          sourceName: started.sourceName,
          sourceType: started.sourceType,
        };
        economyActiveRef.current = true;

        syncWatchSession({
          active: true,
          blocked: false,
          blockedReason: null,
          controlled: true,
          sourceName: started.sourceName,
          sourceType: started.sourceType,
          pointsRemaining: getCurrentPoints(),
          secondsToNextPoint: isUnlimitedActive(unlimitedUntil)
            ? null
            : economySecondsRef.current > 0
              ? 60 - economySecondsRef.current
              : 60,
          unlimitedUntil,
          sessionId: started.sessionId,
          startedAt: Date.now(),
          lastTickAt: Date.now(),
          showBanner: true,
          message: null,
        });

        if (!economyIntervalRef.current) {
          economyIntervalRef.current = window.setInterval(() => {
            if (
              cancelled ||
              !economyActiveRef.current ||
              !economySessionRef.current?.sessionId
            )
              return;
            if (!isVisibleRef.current || document.hidden) return;

            const profileNow = getProfile();
            const unlimitedNow =
              profileNow?.unlimitedUntil ||
              profileNow?.wallet?.unlimitedUntil ||
              null;
            if (isUnlimitedActive(unlimitedNow)) {
              syncWatchSession({
                active: true,
                blocked: false,
                blockedReason: null,
                controlled: true,
                sourceName: classification.sourceName,
                sourceType: classification.sourceType,
                pointsRemaining: getCurrentPoints(),
                secondsToNextPoint: null,
                unlimitedUntil: unlimitedNow,
                sessionId: economySessionRef.current?.sessionId || null,
                lastTickAt: Date.now(),
                showBanner: true,
                message: null,
              });
              return;
            }

            economySecondsRef.current += 1;
            const secondsToNextPoint =
              economySecondsRef.current % 60 === 0
                ? 0
                : 60 - (economySecondsRef.current % 60);
            syncWatchSession({
              active: true,
              blocked: false,
              blockedReason: null,
              controlled: true,
              sourceName: classification.sourceName,
              sourceType: classification.sourceType,
              pointsRemaining: getCurrentPoints(),
              secondsToNextPoint,
              unlimitedUntil: unlimitedNow,
              sessionId: economySessionRef.current?.sessionId || null,
              lastTickAt: Date.now(),
              showBanner: true,
              message: null,
            });

            if (economySecondsRef.current < 60 || consumeInFlight) return;

            consumeInFlight = true;
            economySecondsRef.current = economySecondsRef.current % 60;

            consumeWatchMinute({
              uid: user?.uid || null,
              sessionId: economySessionRef.current?.sessionId || null,
              source: {
                provider: nowPlayingProvider || provider || null,
                selectedServer,
                nowPlaying: {
                  provider: nowPlayingProvider || null,
                  isAnimePahe: nowPlayingIsAnimePahe,
                  isAniflix: nowPlayingIsAniflix,
                },
                watchRouteServer,
              },
              episode: {
                animeId,
                episodeNumber: Number(currentEpNum) || null,
              },
              fingerprint: getClientFingerprint(),
              guest: !user,
            })
              .then(async (result) => {
                if (cancelled) return;

                const nextPoints = Number.isFinite(
                  Number(result?.pointsRemaining),
                )
                  ? Number(result.pointsRemaining)
                  : getCurrentPoints();

                syncWatchSession({
                  active: !result?.blocked,
                  blocked: Boolean(result?.blocked),
                  blockedReason: result?.blocked ? "points_exhausted" : null,
                  controlled: true,
                  sourceName: result?.sourceName || classification.sourceName,
                  sourceType: result?.sourceType || classification.sourceType,
                  pointsRemaining: nextPoints,
                  secondsToNextPoint: result?.blocked
                    ? 0
                    : economySecondsRef.current === 0
                      ? 60
                      : 60 - economySecondsRef.current,
                  unlimitedUntil: unlimitedNow,
                  sessionId: economySessionRef.current?.sessionId || null,
                  lastTickAt: Date.now(),
                  showBanner: true,
                  message: result?.blocked
                    ? "Your points are exhausted. Complete tasks or bypass to continue watching."
                    : null,
                });

                if (result?.blocked) {
                  const sessionId =
                    economySessionRef.current?.sessionId || null;
                  economyActiveRef.current = false;
                  economySessionRef.current = null;
                  clearTimer();
                  if (sessionId) {
                    try {
                      await endWatchSession({
                        uid: user?.uid || null,
                        sessionId,
                        reason: "points_exhausted",
                        guest: !user,
                      });
                    } catch (error) {
                      if (!cancelled) {
                        console.warn(
                          "Failed to end blocked economy session:",
                          error,
                        );
                      }
                    }
                  }
                }
              })
              .catch((error) => {
                if (!cancelled) {
                  console.warn("Failed to consume watch minute:", error);
                }
              })
              .finally(() => {
                consumeInFlight = false;
              });
          }, 1000);
        }
      } catch (error) {
        if (!cancelled) {
          console.warn("Failed to start economy watch session:", error);
        }
      }
    };
    const handlePlaybackState = (event) => {
      const detail = event?.detail || {};
      if (!classification.isControlled) {
        resetWatchSession();
        return;
      }

      if (detail.paused === true) {
        void releaseSession({ reason: "paused" });
        return;
      }

      if (detail.paused === false) {
        void startSession();
      }
    };
    const handleVisibilityChange = () => {
      isVisibleRef.current = !document.hidden;
    };

    handleVisibilityChange();
    window.addEventListener("arise-player-state", handlePlaybackState);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      window.removeEventListener("arise-player-state", handlePlaybackState);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearTimer();
      void releaseSession({ reason: "unmounted" });
    };
  }, [
    animeId,
    currentEpNum,
    data?.id,
    economySource,
    nowPlayingIsAnimePahe,
    nowPlayingIsAniflix,
    nowPlayingProvider,
    provider,
    resetWatchSession,
    setWatchSession,
    selectedServer,
    user,
    watchRouteServer,
  ]);

  useEffect(() => {
    return () => {
      if (economyIntervalRef.current) {
        clearInterval(economyIntervalRef.current);
        economyIntervalRef.current = null;
      }
      economyActiveRef.current = false;
      economySecondsRef.current = 0;
      economySessionRef.current = null;
      economySessionKeyRef.current = "";
      resetWatchSession();
    };
  }, [resetWatchSession]);

  // Load user's like state
  useEffect(() => {
    if (!data?.id) return;
    firestoreService.getUserAnimeLiked(data.id, user?.uid).then(setLiked);
  }, [user, data?.id]);

  useEffect(() => {
    if (user && data?.id)
      firestoreService.getAnimeStatus(user.uid, data.id).then(setList);
  }, [user, data?.id]);

  const coverImage =
    data?.coverImage?.extraLarge ||
    data?.coverImage?.large ||
    data?.coverImage?.medium;

  // Top character: prefer MAIN role, fallback to first character
  const topCharacter =
    data?.characters?.edges?.find((e) => e?.role === "MAIN") ||
    data?.characters?.edges?.[0];
  const topCharacterImage = topCharacter?.node?.image?.large || null;

  // ── Dominant color extraction ─────────────────────────────────────────────
  // Sample poster at low res, bucket pixels by hue, pick most saturated bucket,
  // clamp to dark-safe range (low brightness, controlled saturation).
  useEffect(() => {
    if (!coverImage || typeof window === "undefined") return;
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.src = `/api/imgproxy?url=${encodeURIComponent(coverImage)}`;
    img.onload = () => {
      try {
        const W = 32,
          H = 48;
        const canvas = document.createElement("canvas");
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;

        // Collect RGB samples, skip very dark / very light / near-grey pixels
        const samples = [];
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i],
            g = px[i + 1],
            b = px[i + 2];
          const mx = Math.max(r, g, b),
            mn = Math.min(r, g, b);
          const sat = mx === 0 ? 0 : (mx - mn) / mx;
          const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
          if (sat > 0.25 && lum > 0.08 && lum < 0.92) samples.push([r, g, b]);
        }

        // If no saturated pixels, fall back to full average
        const pool = samples.length > 20 ? samples : [];
        if (pool.length === 0) {
          let r = 0,
            g = 0,
            b = 0,
            n = 0;
          for (let i = 0; i < px.length; i += 4) {
            r += px[i];
            g += px[i + 1];
            b += px[i + 2];
            n++;
          }
          pool.push([Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
        }

        // Average the saturated pool → dominant hue
        let tr = 0,
          tg = 0,
          tb = 0;
        for (const [r, g, b] of pool) {
          tr += r;
          tg += g;
          tb += b;
        }
        let dr = Math.round(tr / pool.length),
          dg = Math.round(tg / pool.length),
          db = Math.round(tb / pool.length);

        // Convert dominant RGB → HSL, store raw hue for use in card bg + accents
        const toHSL = (r, g, b) => {
          r /= 255;
          g /= 255;
          b /= 255;
          const mx = Math.max(r, g, b),
            mn = Math.min(r, g, b);
          let h,
            s,
            l = (mx + mn) / 2;
          if (mx === mn) {
            h = s = 0;
          } else {
            const d = mx - mn;
            s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
            switch (mx) {
              case r:
                h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
                break;
              case g:
                h = ((b - r) / d + 2) / 6;
                break;
              default:
                h = ((r - g) / d + 4) / 6;
            }
          }
          return [h * 360, s * 100, l * 100];
        };
        const [h, s, l] = toHSL(dr, dg, db);
        // Store raw HSL — cardBg and accents will clamp independently
        setDominantColor({ h, s, l });
      } catch {}
    };
  }, [coverImage]);

  const handleServerSelect = useCallback(
    (server) => {
      if (!server?.type) return;

      if (server.type === "zoro") {
        // Bellion should default to English dub and only fall back to sub if the player needs it.
        setActiveDubLang("english");
        setSubtype("dub");
        setSelectedServer(null);
        setDubLanguage("english");
        setWatchRoute({
          animeId,
          epNum: String(currentEpNum || 1),
          epId: null,
          type: "dub",
          server: server.alias || server.name || "Bellion",
        });
        const targetUrl = buildWatchUrl({
          animeId,
          episodeNumber: currentEpNum,
          type: "dub",
          server: server.alias || server.name || "Bellion",
        });
        navigate(targetUrl, { shallow: true });
        return;
      }

      if (server.type === "animepahe") {
        const nextLang = activeDubLang === "sub" ? "sub" : "english";
        const nextType = nextLang === "english" ? "dub" : "sub";
        setActiveDubLang(nextLang);
        setSubtype(nextType);
        setSelectedServer({ name: server.name, type: server.type });
        setDubLanguage(nextLang === "english" ? "english" : "sub");
        setWatchRoute({
          animeId,
          epNum: String(currentEpNum || 1),
          epId: null,
          type: nextType,
          server: server.alias || server.name || "Beru",
        });
        const targetUrl = buildWatchUrl({
          animeId,
          episodeNumber: currentEpNum,
          type: nextType,
          server: server.alias || server.name || "Beru",
        });
        navigate(targetUrl, { shallow: true });
        return;
      }

      if (server.type === "miruro") {
        const nextLang = server.language === "english" ? "english" : "sub";
        const nextRouteType = nextLang === "english" ? "dub" : "sub";
        setActiveDubLang(nextLang);
        setSubtype(nextRouteType);
        setSelectedServer({ name: server.name, type: server.type, stream_provider: "miruro" });
        setDubLanguage(nextLang);
        setWatchRoute({
          animeId,
          epNum: String(currentEpNum || 1),
          epId: null,
          type: nextRouteType,
          server: server.alias || server.name,
        });
        const targetUrl = buildWatchUrl({
          animeId,
          episodeNumber: currentEpNum,
          type: nextRouteType,
          server: server.alias || server.name,
        });
        navigate(targetUrl, { shallow: true });
        return;
      }

      // Aniflix server logic: check for Hindi vs non-Hindi (like Iron/Anikoto)
      const isHindi = isHindiServerName(server.name);
      const nextLang = isHindi
        ? "hindi"
        : activeDubLang === "hindi"
          ? "sub"
          : activeDubLang;
      const nextRouteType =
        nextLang === "hindi" ? "hindi" : nextLang === "english" ? "dub" : "sub";

      setActiveDubLang(nextLang);
      setDubLanguage(nextLang);
      setSubtype(nextRouteType === "sub" ? "sub" : "dub");
      setSelectedServer({ name: server.name, type: server.type });

      if (isHindi) {
        setManualHindiServer(server.name);
      }

      setWatchRoute({
        animeId,
        epNum: String(currentEpNum || 1),
        epId: null,
        type: nextRouteType,
        server: server.alias || server.name,
      });
      const targetUrl = buildWatchUrl({
        animeId,
        episodeNumber: currentEpNum,
        type: nextRouteType,
        server: server.alias || server.name,
      });
      navigate(targetUrl, { shallow: true });
    },
    [
      activeDubLang,
      animeId,
      currentEpNum,
      setDubLanguage,
      setSelectedServer,
      setSubtype,
      setWatchRoute,
      setManualHindiServer,
      navigate,
    ],
  );

  // Handle language selection from the Dub picker
  const handleDubSelect = useCallback(
    (lang) => {
      // Guard: if Hindi is requested but no aniflix server is available, fall through to English
      if (lang === "hindi" && !hindiAvailable) lang = "english";
      setActiveDubLang(lang);
      if (lang === "hindi") {
        const hindiServer =
          visibleServers.find(
            (s) => s.type === "aniflix" && s.name === preferredHindiServer,
          ) ||
          visibleServers.find(
            (s) => s.type === "aniflix" && isHindiServerName(s.name),
          );
        if (hindiServer) {
          setSelectedServer({ name: hindiServer.name, type: "aniflix" });
          setManualHindiServer(hindiServer.name);
          setDubLanguage("hindi");
          setWatchRoute({
            animeId,
            epNum: String(currentEpNum || 1),
            epId: null,
            type: "hindi",
            server: hindiServer.alias || hindiServer.name,
          });
          const targetUrl = buildWatchUrl({
            animeId,
            episodeNumber: currentEpNum,
            type: "hindi",
            server: hindiServer.alias || hindiServer.name,
          });
          navigate(targetUrl, { shallow: true });
        }
      } else {
        const englishServer =
          visibleServers.find((server) => server.type === "zoro") ||
          visibleServers.find((server) => server.type === "animepahe") ||
          (preferredEnglishServerName
            ? {
                name: preferredEnglishServerName,
                alias: preferredEnglishServerName,
              }
            : null);
        if (!englishServer) return;
        const keepAnimePahe =
          selectedServer?.type === "animepahe" &&
          visibleServers.some((server) => server.type === "animepahe");
        const nextType = lang === "english" ? "dub" : "sub";
        if (!keepAnimePahe) {
          setSelectedServer(null);
        }
        setDubLanguage(lang); // 'english' or 'sub'
        setWatchRoute({
          animeId,
          epNum: String(currentEpNum || 1),
          epId: null,
          type: nextType,
          server:
            englishServer.alias ||
            englishServer.name ||
            preferredEnglishServerName,
        });
        const targetUrl = buildWatchUrl({
          animeId,
          episodeNumber: currentEpNum,
          type: nextType,
          server:
            englishServer.alias ||
            englishServer.name ||
            preferredEnglishServerName,
        });
        navigate(targetUrl, { shallow: true });
      }
    },
    [
      animeId,
      currentEpNum,
      hindiAvailable,
      selectedServer,
      visibleServers,
      setDubLanguage,
      setSelectedServer,
      setWatchRoute,
      preferredHindiServer,
      preferredEnglishServerName,
      setManualHindiServer,
      navigate,
    ],
  );

  // Single left-click: cycle Hindi → English → Sub → Hindi …
  // Skip Hindi entirely if no aniflix server is available
  const handleDubClick = useCallback(() => {
    const cycle = hindiAvailable
      ? ["hindi", "english", "sub"]
      : ["english", "sub"];
    const current = isHindiSelected ? "hindi" : activeDubLang;
    const idx = cycle.indexOf(current);
    const nextLang = cycle[(idx === -1 ? 0 : idx + 1) % cycle.length];
    handleDubSelect(nextLang);
  }, [hindiAvailable, isHindiSelected, activeDubLang, handleDubSelect]);

  // Right-click (desktop): open language picker dropdown
  const handleDubRightClick = useCallback((e) => {
    e.preventDefault();
    setShowDubDropdown((d) => !d);
  }, []);

  // Long press (mobile): open bottom sheet
  const handleDubTouchStart = useCallback(() => {
    longPressTimer.current = setTimeout(() => {
      setShowDubMobileToast(true);
    }, 500);
  }, []);
  const handleDubTouchEnd = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const handleLike = useCallback(async () => {
    const prev = liked;
    const nextLiked = !prev;
    const optimisticDelta = nextLiked ? 1 : -1;
    setLiked(nextLiked);
    if (disliked) setDisliked(false);
    setAnimeStats((current) => ({
      ...current,
      likes: Math.max(0, Number(current?.likes || 0) + optimisticDelta),
    }));

    const result = await firestoreService.toggleAnimeLike(data.id, user?.uid);
    if (result?.ok === false) {
      setLiked(prev);
      setAnimeStats((current) => ({
        ...current,
        likes: Math.max(0, Number(current?.likes || 0) - optimisticDelta),
      }));
      return;
    }

    if (result.liked !== nextLiked) {
      setLiked(result.liked === true);
    }

    if (Number.isFinite(Number(result?.likes))) {
      setAnimeStats((current) => ({
        ...current,
        likes: Math.max(0, Number(result.likes)),
      }));
      return;
    }

    if (result.liked !== nextLiked) {
      setAnimeStats((current) => ({
        ...current,
        likes: Math.max(0, Number(current?.likes || 0) - optimisticDelta),
      }));
    }
  }, [user, liked, disliked, data?.id]);

  // ── Color Utilities ──────────────────────────────────────────────────────────
  const hexToHSL = (hex) => {
    if (!hex) return null;
    let r = 0,
      g = 0,
      b = 0;
    if (hex.length === 4) {
      r = parseInt(hex[1] + hex[1], 16);
      g = parseInt(hex[2] + hex[2], 16);
      b = parseInt(hex[3] + hex[3], 16);
    } else if (hex.length === 7) {
      r = parseInt(hex.substring(1, 3), 16);
      g = parseInt(hex.substring(3, 5), 16);
      b = parseInt(hex.substring(5, 7), 16);
    }
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    let h,
      s,
      l = (max + min) / 2;
    if (max === min) {
      h = s = 0;
    } else {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r:
          h = (g - b) / d + (g < b ? 6 : 0);
          break;
        case g:
          h = (b - r) / d + 2;
          break;
        case b:
          h = (r - g) / d + 4;
          break;
      }
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  };

  // Use states for metadata to allow shallow updates
  const validEpList = bundle?.anime?.episodes
    ? bundle.anime.episodes
    : Array.isArray(data?.episodes)
      ? data.episodes
      : Array.isArray(episodeList)
        ? episodeList
        : [];
  const currentEpisode = validEpList.find(
    (e) => String(e.number ?? e.ep_no) === String(currentEpNum),
  );
  const epTitle = (currentEpTitle || `Episode ${currentEpNum}`).trim();
  const epDescription = currentEpDesc || null;

  const title =
    data?.title?.[animetitle] ||
    data?.title?.english ||
    data?.title?.romaji ||
    data?.title?.native;
  const startDate = formatDate(data?.startDate);
  const endDate = formatDate(data?.endDate);

  const anilistColor = useMemo(
    () => hexToHSL(data?.coverImage?.color),
    [data?.coverImage?.color],
  );
  const dc = dominantColor || anilistColor;

  // Cinematic solid card background:
  const cardBg = dc
    ? {
        background: `hsl(${dc.h.toFixed(1)}, ${Math.max(55, dc.s).toFixed(1)}%, 11.5%)`,
        transition: "all 0.8s cubic-bezier(0.4, 0, 0.2, 1)",
      }
    : {
        background: "hsl(225, 20%, 10%)",
      };

  const description = data?.description?.replace(/<[^>]*>?/gm, "") || "";
  const genres = data?.genres || [];
  const totalEpisodes =
    bundle?.anime?.episode_count ||
    data?.episodes ||
    data?.nextAiringEpisode?.episode - 1 ||
    null;
  const nowPlaying = nowPlayingSnapshot;

  const episodeData = currentEpNum
    ? {
        epNum: currentEpNum,
        epId: null,
        title: epTitle || `Episode ${currentEpNum}`,
        image:
          currentEpisode?.img ||
          currentEpisode?.image ||
          currentEpisode?.thumbnail ||
          null,
        description: epDescription,
      }
    : null;
  const displayViews = currentEpNum
    ? episodeViewsLoaded
      ? episodeViews
      : animeStats.views || 0
    : animeStats.views || 0;

  const pill =
    "flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors text-[13px] font-semibold text-white flex-shrink-0";

  if (!data) return null;

  return (
    <div className="relative z-[100] w-full">
      {/* ── Top action area (transparent, no bg) ── */}
      <div className="px-1 pt-5 pb-0">
        {/* ── Episode title ── */}
        <h2 className="text-[20px] sm:text-[22px] font-bold text-white leading-snug mb-3">
          {epTitle || `Episode ${currentEpNum}`}
        </h2>

        {/* ── DESKTOP action row ── */}
        <div className="hidden sm:flex items-center gap-2.5 flex-wrap mb-5">
          {(topCharacterImage || coverImage) && (
            <Link href={`/anime/info/${data.id}`} className="flex-shrink-0">
              <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-white/15">
                <Image
                  src={topCharacterImage || coverImage}
                  alt={topCharacter?.node?.name?.userPreferred || title || ""}
                  width={40}
                  height={40}
                  className="w-full h-full object-cover"
                />
              </div>
            </Link>
          )}
          <div className="min-w-0 flex-1">
            <Link href={`/anime/info/${data.id}`}>
              <p className="text-[14px] font-bold text-white truncate hover:underline leading-tight max-w-[320px] xl:max-w-[500px]">
                {title}
              </p>
            </Link>
            <p className="text-[12px] text-white/45 font-medium">
              {animeStats.collections > 0
                ? `In ${formatCount(animeStats.collections)} Collections`
                : "Add to your list"}
            </p>
          </div>
          <AddToListDropdown
            list={list}
            onOpenEditor={() => (user ? setOpenlist(true) : openAuthModal())}
            onQuickStatus={handleQuickStatus}
            collapsed={isDubHovered || showDubDropdown}
          />
          <div className="w-px h-6 bg-white/10 flex-shrink-0" />
          <div className="flex items-center rounded-full bg-white/10 overflow-hidden h-9 flex-shrink-0">
            <button
              onClick={handleLike}
              className={`flex items-center gap-1.5 px-3.5 h-full text-[13px] font-semibold border-r border-white/10 hover:bg-white/10 transition-colors ${liked ? "text-white" : "text-white/65"}`}
            >
              <ThumbUp filled={liked} />
              <NumberTicker value={formatCount(animeStats.likes)} />
            </button>
            <button
              onClick={() => {
                setDisliked((d) => !d);
                if (liked) setLiked(false);
              }}
              className={`flex items-center px-3.5 h-full hover:bg-white/10 transition-colors ${disliked ? "text-white" : "text-white/65"}`}
            >
              <ThumbDown filled={disliked} />
            </button>
          </div>
          {/* ── Smart Dub button (desktop) ──
              Left-click  → toggle Hindi ↔ Zoro
              Right-click → language picker dropdown */}
          <div
            className="relative flex-shrink-0 hidden sm:block"
            ref={dubBtnRef}
            onMouseEnter={() => setIsDubHovered(true)}
            onMouseLeave={() => setIsDubHovered(false)}
          >
            <button
              onClick={handleDubClick}
              onContextMenu={handleDubRightClick}
              className={`group flex items-center h-9 rounded-full text-[13px] font-semibold transition-all duration-300 px-4 bg-white/10 hover:bg-white/20 text-white border border-white/5`}
              title={`Current: ${activeLanguage === "hindi" ? "Hindi" : activeLanguage === "english" ? "English" : "Sub"} - Click to cycle`}
            >
              <span className="flex-shrink-0">
                {activeLanguage === "sub" ? <SubCCIcon /> : <MicIcon />}
              </span>
              <span className="whitespace-nowrap overflow-hidden max-w-0 sm:group-hover:max-w-[80px] sm:group-hover:ml-2 transition-all duration-300">
                {activeLanguage === "hindi"
                  ? "Hindi"
                  : activeLanguage === "english"
                    ? "English"
                    : "Sub"}
              </span>
            </button>
            {showDubDropdown && (
              <DubDropdown
                activeLanguage={activeLanguage}
                onSelect={handleDubSelect}
                onClose={() => setShowDubDropdown(false)}
                hindiAvailable={hindiAvailable}
              />
            )}
          </div>
          <ServerDropdown
            servers={visibleServers}
            activeServer={activeServerName}
            activeLanguage={activeLanguage}
            onSelect={handleServerSelect}
          />
          <div className="flex items-center h-9 rounded-full bg-white/10 overflow-hidden flex-shrink-0">
            <ShareButton
              animeData={data}
              episodeData={episodeData}
              showLabel
              className="flex items-center gap-1.5 h-full px-3.5 hover:bg-white/20 transition-colors text-[13px] font-semibold text-white/90 hover:text-white"
            />
          </div>
          <a
            href={`https://t.me/Aniflix_Anime_Requests?text=${encodeURIComponent(`[REPORT] ${title} — Episode ${currentEpNum}\nIssue: `)}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Report an issue"
            className="flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-red-500/20 hover:text-red-400 transition-colors text-white/65 flex-shrink-0"
          >
            <FlagIcon />
          </a>
          {(nowPlayingDownload ||
            nowPlayingIsAnimePahe ||
            nowPlayingIsAniflix) && (
            <button
              onClick={() => setShowDownloadModal(true)}
              title="Download episode"
              className="flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-red-500/20 hover:text-red-400 transition-colors text-white/65 flex-shrink-0"
            >
              <DownloadIcon />
            </button>
          )}
        </div>

        {/* ── Mobile action row ── */}
        <div className="sm:hidden mb-4">
          <div className="flex items-start gap-2 mb-2.5">
            {(topCharacterImage || coverImage) && (
              <Link href={`/anime/info/${data.id}`} className="flex-shrink-0">
                <div className="mt-0.5 w-9 h-9 rounded-full overflow-hidden border-2 border-white/15">
                  <Image
                    src={topCharacterImage || coverImage}
                    alt={topCharacter?.node?.name?.userPreferred || title || ""}
                    width={36}
                    height={36}
                    className="w-full h-full object-cover"
                  />
                </div>
              </Link>
            )}
            <div className="min-w-0 flex-1 pr-1 pt-0.5">
              <Link href={`/anime/info/${data.id}`}>
                <p className="line-clamp-2 break-words text-[12.5px] min-[380px]:text-[13px] font-bold text-white hover:underline leading-[1.12]">
                  {title}
                </p>
              </Link>
              <p className="mt-1 line-clamp-1 text-[10.5px] min-[380px]:text-[11px] text-white/45 leading-tight">
                {animeStats.collections > 0
                  ? `In ${formatCount(animeStats.collections)} Collections`
                  : "Add to list"}
              </p>
            </div>
            <div className="flex-shrink-0 pt-0.5">
              <AddToListDropdown
                list={list}
                onOpenEditor={() =>
                  user ? setOpenlist(true) : openAuthModal()
                }
                onQuickStatus={handleQuickStatus}
                size="sm"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-0.5">
            <div className="flex items-center rounded-full bg-white/10 overflow-hidden h-8 flex-shrink-0">
              <button
                onClick={handleLike}
                className={`flex items-center gap-1.5 px-3 h-full text-[12px] font-semibold border-r border-white/10 ${liked ? "text-white" : "text-white/65"}`}
              >
                <ThumbUp filled={liked} />
                <NumberTicker value={formatCount(animeStats.likes)} />
              </button>
              <button
                onClick={() => {
                  setDisliked((d) => !d);
                  if (liked) setLiked(false);
                }}
                className={`flex items-center px-3 h-full ${disliked ? "text-white" : "text-white/65"}`}
              >
                <ThumbDown filled={disliked} />
              </button>
            </div>
            {/* ── Smart Dub button (mobile) ──
                Tap → toggle Hindi ↔ Zoro
                Long-press → language picker bottom sheet */}
            <button
              onClick={handleDubClick}
              onTouchStart={handleDubTouchStart}
              onTouchEnd={handleDubTouchEnd}
              onTouchCancel={handleDubTouchEnd}
              className={`group flex items-center h-8 rounded-full text-[12px] font-semibold flex-shrink-0 transition-all duration-300 px-2.5 ${isHindiSelected ? "bg-red-600/30 text-red-200 border border-red-500/40" : "bg-white/10 text-white"}`}
            >
              <span className="flex-shrink-0">
                {activeLanguage === "sub" ? <SubCCIcon /> : <MicIcon />}
              </span>
            </button>
            {(() => {
              const mobileActiveObj = servers.find(
                (s) => s.name === activeServerName,
              );
              return (
                <button
                  onClick={() => setShowMobileServers(true)}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-semibold flex-shrink-0 transition-all"
                  style={
                    mobileActiveObj
                      ? {
                          background: mobileActiveObj.accentBg,
                          border: `1px solid ${mobileActiveObj.accentBorder}`,
                          color: mobileActiveObj.accentText,
                        }
                      : { background: "rgba(255,255,255,0.10)", color: "#fff" }
                  }
                >
                  {mobileActiveObj?.icon ? (
                    <ServerIcon icon={mobileActiveObj.icon} size={16} />
                  ) : (
                    <MonitorIcon />
                  )}
                  <span>
                    {mobileActiveObj?.alias ||
                      mobileActiveObj?.name ||
                      "Server"}
                  </span>
                </button>
              );
            })()}
            <div className="flex items-center h-8 rounded-full bg-white/10 overflow-hidden flex-shrink-0">
              <ShareButton
                animeData={data}
                episodeData={episodeData}
                showLabel
                className="flex items-center gap-1.5 h-full px-3 text-[12px] font-semibold text-white/90"
              />
            </div>
            <a
              href={`https://t.me/Aniflix_Anime_Requests?text=${encodeURIComponent(`[REPORT] ${title} — Episode ${currentEpNum}\nIssue: `)}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Report an issue"
              className="flex items-center justify-center w-8 h-8 rounded-full bg-white/10 hover:bg-red-500/20 hover:text-red-400 transition-colors text-white/65 flex-shrink-0"
            >
              <FlagIcon />
            </a>
            {(nowPlayingDownload ||
              nowPlayingIsAnimePahe ||
              nowPlayingIsAniflix) && (
              <button
                onClick={() => setShowDownloadModal(true)}
                title="Download episode"
                className="flex items-center justify-center w-8 h-8 rounded-full bg-white/10 hover:bg-red-500/20 hover:text-red-400 transition-colors text-white/65 flex-shrink-0"
              >
                <DownloadIcon />
              </button>
            )}
          </div>
        </div>
      </div>
      {/* end top action area */}

      <WatchEconomyBannerBlock
        isGuest={!user}
        isControlled={economySource.isControlled}
        sourceLabel={economySource.sourceName}
        sourceType={economySource.sourceType}
      />

      <WatchOverviewCard
        cardExpanded={cardExpanded}
        onToggle={() => setCardExpanded((expanded) => !expanded)}
        onCollapse={() => setCardExpanded(false)}
        cardBg={cardBg}
        infoHref={infoHref}
        viewsLabel={`${formatCount(displayViews)} views`}
        startDate={startDate}
        endDate={endDate}
        epDescription={epDescription}
        description={description}
        coverImage={coverImage}
        title={title}
        studioName={data?.studios?.nodes?.[0]?.name || null}
        status={data?.status || null}
        totalEpisodes={totalEpisodes}
        genres={genres}
        dominantColor={dc}
        source={data?.source || null}
      />

      <WatchCommentsBlock
        commentsExpanded={commentsExpanded}
        onToggle={() => setCommentsExpanded((expanded) => !expanded)}
        commentsCount={commentsCount}
        animeId={animeId}
        animeTitle={data?.title?.english || data?.title?.romaji}
        animePoster={data?.coverImage?.large || data?.coverImage?.medium}
        currentEpNum={currentEpNum}
        isDesktop={isDesktop}
        onCountChange={setCommentsCount}
      />

      <WatchMobileEpisodeRail
        isDesktop={isDesktop}
        animeId={animeId}
        data={data}
        setEpisodeList={setEpisodeList}
        provider={provider}
        currentEpNum={currentEpNum}
        initialAnizipEpisodes={initialAnizipEpisodes}
      />

      {false && (
        <>
          {/* ── Info card: colored background, collapsible ── */}
          <div className="rounded-xl mt-3 overflow-hidden" style={cardBg}>
            {/* ── Always-visible: views + date + episode synopsis ── */}
            <button
              onClick={() => setCardExpanded((e) => !e)}
              className="w-full text-left px-2 pt-4 pb-3 group"
            >
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-[13px] font-bold text-white">
                      <NumberTicker
                        value={formatCount(animeStats.views || 0)}
                      />{" "}
                      views
                    </span>
                    {startDate && (
                      <span className="text-[13px] text-white/55">
                        {startDate}
                      </span>
                    )}
                  </div>
                  {epDescription && (
                    <p
                      className={`text-[13px] text-white/80 leading-relaxed ${cardExpanded ? "" : "line-clamp-2"}`}
                    >
                      {epDescription}
                    </p>
                  )}
                  {!epDescription && description && !cardExpanded && (
                    <p className="text-[13px] text-white/80 leading-relaxed line-clamp-2">
                      {description}
                    </p>
                  )}
                </div>
                {/* Chevron */}
                <div
                  className={`flex-shrink-0 mt-0.5 text-white/50 group-hover:text-white/80 transition-all duration-200 ${cardExpanded ? "rotate-180" : ""}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </div>
            </button>

            {/* ── Expanded content ── */}
            {cardExpanded && (
              <div className="px-2 pb-4">
                <div className="border-t border-white/[0.10] pt-4 flex gap-4">
                  {/* Poster */}
                  {coverImage && (
                    <Link
                      href={`/anime/info/${data.id}`}
                      className="flex-shrink-0"
                    >
                      <div className="w-[72px] sm:w-[88px] aspect-[2/3] relative rounded-lg overflow-hidden border border-white/15 shadow-lg">
                        <Image
                          src={coverImage}
                          alt={title || ""}
                          fill
                          className="object-cover"
                        />
                      </div>
                    </Link>
                  )}
                  <div className="flex-1 min-w-0">
                    <Link href={`/anime/info/${data.id}`}>
                      <h3 className="text-[16px] sm:text-[18px] font-bold text-white leading-snug hover:underline mb-3">
                        {title}
                      </h3>
                    </Link>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5">
                      {data?.studios?.nodes?.[0]?.name && (
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                            Studio
                          </p>
                          <p className="text-[12px] font-bold text-white leading-snug">
                            {data.studios.nodes[0].name}
                          </p>
                        </div>
                      )}
                      {data?.status && (
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                            Status
                          </p>
                          <p className="text-[12px] font-bold text-white">
                            {data.status}
                          </p>
                        </div>
                      )}
                      {totalEpisodes && (
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                            Episodes
                          </p>
                          <p className="text-[12px] font-bold text-white">
                            {totalEpisodes}
                          </p>
                        </div>
                      )}
                      {(startDate || endDate) && (
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                            Aired
                          </p>
                          <p className="text-[12px] font-bold text-white leading-snug">
                            {startDate}
                            {endDate && endDate !== startDate
                              ? ` - ${endDate}`
                              : ""}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Full synopsis */}
                {description && (
                  <div className="mt-4 pt-4 border-t border-white/[0.10]">
                    <p className="text-[13px] text-white/75 leading-relaxed">
                      {description}
                    </p>
                    {data?.source && (
                      <p className="text-[11px] text-white/35 mt-1.5 italic">
                        (Source: {data.source})
                      </p>
                    )}
                  </div>
                )}

                {/* Genres */}
                {genres.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {genres.map((g) => (
                      <span
                        key={g}
                        className="px-3 py-1 rounded-full text-[12px] font-semibold text-white"
                        style={
                          dc
                            ? {
                                background: `hsl(${dc.h.toFixed(1)}, ${Math.min(100, Math.max(80, dc.s * 1.4)).toFixed(1)}%, 50%)`,
                                boxShadow: `0 6px 20px hsl(${dc.h.toFixed(1)}, ${dc.s.toFixed(1)}%, 15%, 0.5)`,
                              }
                            : { background: "rgba(255,255,255,0.20)" }
                        }
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                )}

                {/* Show less */}
                <button
                  onClick={() => setCardExpanded(false)}
                  className="mt-4 text-[13px] font-semibold text-white/50 hover:text-white/80 transition-colors flex items-center gap-1 ml-auto"
                >
                  Show less
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3.5 h-3.5 rotate-180"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
              </div>
            )}
          </div>

          {/* ── Comments ── */}
          <div className="mt-2 px-4">
            {/* Mobile: collapsible header */}
            <button
              onClick={() => setCommentsExpanded((e) => !e)}
              className="sm:hidden w-full flex items-center justify-between py-3 border-b border-white/[0.07]"
            >
              <div className="flex items-center gap-2">
                {commentsCount !== null && (
                  <span className="text-[15px] font-bold text-white">
                    {commentsCount}
                  </span>
                )}
                <span className="text-[15px] font-bold text-white">
                  Comments
                </span>
                {/* comment bubble icon */}
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-[17px] h-[17px] text-white/60"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`w-4 h-4 text-white/50 transition-transform duration-200 ${commentsExpanded ? "rotate-180" : ""}`}
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {/* Desktop: always visible | Mobile: only when expanded */}
            <div
              className={`${commentsExpanded ? "block" : "hidden"} sm:block`}
            >
              <CommentsSection
                animeId={animeId}
                animeTitle={data?.title?.english || data?.title?.romaji}
                animePoster={
                  data?.coverImage?.large || data?.coverImage?.medium
                }
                epNum={currentEpNum}
                enabled={isDesktop || commentsExpanded}
                onCountChange={setCommentsCount}
              />
            </div>
          </div>

          {/* ── Episode list — mobile only (desktop version is in the right pane) ── */}
          {!isDesktop && (
            <div className="mt-4 w-[98%] mx-auto lg:hidden">
              <PlayerEpisodeList
                id={animeId}
                data={data}
                setwatchepdata={setEpisodeList}
                onprovider={provider}
                epnum={currentEpNum}
              />
            </div>
          )}
        </>
      )}

      {/* ── Mobile Server Toast ── */}
      {showMobileServers && (
        <MobileServerToast
          servers={visibleServers}
          activeServer={activeServerName}
          activeLanguage={activeLanguage}
          onSelect={handleServerSelect}
          onClose={() => setShowMobileServers(false)}
        />
      )}

      {/* ── Dub Language Mobile Toast (long-press) ── */}
      {showDubMobileToast && (
        <DubMobileToast
          activeLanguage={activeLanguage}
          onSelect={handleDubSelect}
          onClose={() => setShowDubMobileToast(false)}
          hindiAvailable={hindiAvailable}
        />
      )}

      {/* ── Download Modal ── */}
      <DownloadModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
        nowPlaying={nowPlayingSnapshot}
        animeTitle={title}
        epNum={currentEpNum}
      />

      {/* ── Add to List Modal ── */}
      {user ? (
        <Modal
          isOpen={openlist}
          onOpenChange={() => setOpenlist((o) => !o)}
          size="3xl"
          backdrop="blur"
          placement="center"
          scrollBehavior="inside"
          classNames={{
            base: "max-sm:m-0 max-sm:rounded-b-none max-sm:fixed max-sm:bottom-0 bg-[#111111] overflow-hidden",
            wrapper: "max-sm:items-end",
            body: "p-0",
            closeButton:
              "top-3 right-3 z-10 text-white/50 hover:text-white hover:bg-white/10",
          }}
        >
          <ModalContent>
            {() => (
              <ModalBody>
                <Addtolist
                  session={session}
                  setList={setList}
                  list={list}
                  id={data?.id}
                  eplength={
                    data?.episodes || data?.nextAiringEpisode?.episode - 1 || 24
                  }
                  Handlelist={() => setOpenlist((o) => !o)}
                  title={title}
                  coverImage={coverImage}
                  genres={data?.genres || []}
                  isAdult={Boolean(
                    data?.isAdult || data?._aniflixData?.isAdult,
                  )}
                />
              </ModalBody>
            )}
          </ModalContent>
        </Modal>
      ) : (
        <Modal
          isOpen={openlist}
          onOpenChange={() => setOpenlist((o) => !o)}
          size="xs"
          backdrop="blur"
          hideCloseButton
          placement="center"
          radius="lg"
        >
          <ModalContent>
            {() => (
              <ModalBody className="py-8 px-6">
                <div className="text-center flex flex-col justify-center items-center">
                  <p className="text-lg mb-6 font-medium">
                    Sign in to manage your list
                  </p>
                  <Button
                    className="font-semibold py-6 px-8 bg-red-600 text-white rounded-xl flex items-center gap-2 w-full shadow-lg"
                    onPress={() => {
                      setOpenlist(false);
                      openAuthModal();
                    }}
                  >
                    Sign In to Aniflix
                  </Button>
                </div>
              </ModalBody>
            )}
          </ModalContent>
        </Modal>
      )}
    </div>
  );
}
