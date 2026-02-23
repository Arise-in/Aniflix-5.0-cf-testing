"use client";
import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import WatchAnimeInfo from "./WatchAnimeInfo";
import PlayerEpisodeList from "./PlayerEpisodeList";
import { CommentsSection } from "@/components/comments/CommentsSection";
import ShareButton from "@/components/ShareButton";
import { useSubtype, useServerConfig } from "@/lib/store";
import { useStore } from "zustand";
import { useRouter } from "next-nprogress-bar";
import { findAniflixMatchByAnilistId, findAniflixMatchByName } from "@/utils/aniflixFetcher";
import { toast } from "sonner";
import { Tooltip } from "@nextui-org/react";

const UI_SERVERS = [
  { name: "Filemoon", type: "aniflix", theme: "#e68a00" },
  { name: "Cloudio",  type: "aniflix", theme: "#1a8fff" },
  { name: "RpmShare", type: "aniflix", theme: "#22c55e" },
  { name: "Zoro",     type: "zoro",    theme: "#ff0000" },
];
const LANG_SUB = "sub";
const LANG_DUB_EN = "dub-english";
const LANG_DUB_HI = "dub-hindi";

const ChevronDown = ({ open }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
    className={`w-4 h-4 transition-transform duration-300 flex-shrink-0 ${open ? "rotate-180" : ""}`}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export default function WatchInfoSection({ data, epNum, epId, session, animeId, provider }) {
  const [expanded, setExpanded] = useState(false);
  const subtype = useStore(useSubtype, (state) => state.subtype);
  const { selectedServer, setSelectedServer } = useServerConfig();
  const router = useRouter();

  // Server/lang state (mirrors PlayerEpisodeList logic)
  const [langMode, setLangMode] = useState(LANG_SUB);
  const [activeUIServer, setActiveUIServer] = useState("Zoro");
  const [dubExpanded, setDubExpanded] = useState(false);
  const [aniflixMatch, setAniflixMatch] = useState(null);
  const [aniflixLoading, setAniflixLoading] = useState(true);

  // Fetch aniflix match
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    const fetch = async () => {
      setAniflixLoading(true);
      try {
        let match = null;
        const id = data?.id || data?.anilistId;
        if (id && !isNaN(id)) match = await findAniflixMatchByAnilistId(parseInt(id, 10));
        if (!match) {
          const titles = [data?.title?.english, data?.title?.romaji, data?.title?.native].filter(Boolean);
          for (const t of titles) { match = await findAniflixMatchByName(t); if (match) break; }
        }
        if (!cancelled) setAniflixMatch(match || null);
      } catch { if (!cancelled) setAniflixMatch(null); }
      finally { if (!cancelled) setAniflixLoading(false); }
    };
    fetch();
    return () => { cancelled = true; };
  }, [data]);

  // Sync from subtype store on mount
  useEffect(() => {
    if (subtype === "dub") {
      setLangMode(aniflixMatch ? LANG_DUB_HI : LANG_DUB_EN);
      setActiveUIServer(aniflixMatch ? "Filemoon" : "Zoro");
    } else {
      setLangMode(LANG_SUB);
      setActiveUIServer("Zoro");
    }
  }, [subtype, aniflixMatch]);

  const availableServers = aniflixMatch ? UI_SERVERS : UI_SERVERS.filter((s) => s.type === "zoro");
  const isDubMode = langMode === LANG_DUB_EN || langMode === LANG_DUB_HI;
  const isHindiMode = langMode === LANG_DUB_HI;
  const isZoroActive = activeUIServer === "Zoro";

  const handleLangSelect = useCallback((mode) => {
    setLangMode(mode);
    setDubExpanded(false);
    if (mode === LANG_SUB) {
      useSubtype.setState({ subtype: "sub" });
      setActiveUIServer("Zoro");
      setSelectedServer(null);
    } else if (mode === LANG_DUB_EN) {
      useSubtype.setState({ subtype: "dub" });
      setActiveUIServer("Zoro");
      setSelectedServer(null);
    } else if (mode === LANG_DUB_HI) {
      useSubtype.setState({ subtype: "dub" });
      const hindiDefault = aniflixMatch?.cname?.[0] || "Filemoon";
      setActiveUIServer(hindiDefault);
      setSelectedServer({ name: hindiDefault, type: "aniflix" });
    }
  }, [aniflixMatch, setSelectedServer]);

  const handleServerSelect = useCallback((serverName) => {
    const server = UI_SERVERS.find((s) => s.name === serverName);
    if (!server) return;
    setActiveUIServer(serverName);
    if (server.type === "zoro") {
      if (langMode === LANG_DUB_HI) { setLangMode(LANG_DUB_EN); useSubtype.setState({ subtype: "dub" }); }
      setSelectedServer(null);
      toast.info("Switched to Zoro (English)");
    } else {
      if (langMode !== LANG_DUB_HI) { setLangMode(LANG_DUB_HI); useSubtype.setState({ subtype: "dub" }); }
      setSelectedServer({ name: serverName, type: "aniflix" });
      toast.info(`Switched to ${serverName} (Hindi)`);
    }
  }, [langMode, setSelectedServer]);

  if (!data) return null;

  const episodesList = Array.isArray(data?.episodes) ? data.episodes : [];
  const currentEpisode = episodesList.find(
    (e) => String(e.number) === String(epNum) || e.id === epId
  );

  const title = data?.title?.english || data?.title?.romaji || data?.title?.native || "Unknown";
  const epTitle = currentEpisode?.title || null;
  const epDescription = currentEpisode?.description || currentEpisode?.overview || null;

  const episodeData = epNum ? {
    epNum, epId,
    title: epTitle || `Episode ${epNum}`,
    description: epDescription,
  } : null;

  // Badge for dub label in bar
  const dubBadge = langMode === LANG_DUB_HI
    ? `Hindi Dub · ${activeUIServer}`
    : langMode === LANG_DUB_EN
    ? `English Dub · Zoro`
    : null;

  return (
    <div className="w-full">
      {/* ── Episode info bar ── */}
      <div className="bg-[#0d0d0d]">
          {/* Top row: anime title + share */}
          <div className="px-4 pt-4 pb-1 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] sm:text-[18px] font-bold text-white leading-snug truncate">
                {title}
              </h2>
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span className="text-[13px] font-semibold text-[#a78bfa]">
                  Episode {epNum}
                </span>
                {epTitle && (
                  <>
                    <span className="text-white/25 text-[11px]">•</span>
                    <span className="text-[13px] text-white/55">{epTitle}</span>
                  </>
                )}
                {dubBadge && (
                  <span
                    className="inline-flex items-center h-5 px-2 rounded text-[10px] font-bold leading-none flex-shrink-0 ml-1"
                    style={{
                      background: "rgba(161,132,67,0.22)",
                      border: "1px solid rgba(161,132,67,0.5)",
                      color: "#d4aa5a",
                    }}
                  >
                    {dubBadge}
                  </span>
                )}
              </div>
            </div>
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center transition-colors text-white/60 hover:text-white flex-shrink-0"
            >
              <ShareButton animeData={data} episodeData={episodeData} showLabel={false} className="w-full h-full flex items-center justify-center" />
            </div>
          </div>

          {/* Episode synopsis box — click to expand full info */}
          {epDescription && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="w-full text-left group mx-4 mt-2 mb-1"
              style={{ width: "calc(100% - 2rem)" }}
              aria-expanded={expanded}
            >
              <div className="rounded-lg px-3 py-2.5 bg-white/[0.05] hover:bg-white/[0.08] transition-colors flex items-start justify-between gap-2">
                <p className="text-[13px] text-white/70 leading-relaxed line-clamp-2 flex-1">
                  {epDescription}
                </p>
                <div className="text-white/35 group-hover:text-white/65 transition-colors flex-shrink-0 mt-0.5">
                  <ChevronDown open={expanded} />
                </div>
              </div>
            </button>
          )}
          {!epDescription && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="flex items-center gap-1.5 mx-4 mt-1.5 mb-1 text-[12px] text-white/35 hover:text-white/60 transition-colors group"
              aria-expanded={expanded}
            >
              <span>{expanded ? "Hide info" : "Show anime info"}</span>
              <ChevronDown open={expanded} />
            </button>
          )}

        {/* ── Server / Language controls ── */}
        <div className="px-4 pb-3 pt-1" onClick={(e) => e.stopPropagation()}>
          {/* SUB / DUB row */}
          <div className="flex items-center gap-2 mb-2.5">
            {/* SUB */}
            <button
              onClick={() => handleLangSelect(LANG_SUB)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all border
                ${langMode === LANG_SUB
                  ? "bg-white/15 border-white/30 text-white"
                  : "bg-transparent border-white/10 text-white/50 hover:text-white/80 hover:border-white/20"}`}
            >
              <svg viewBox="0 0 32 32" className="w-3.5 h-3.5" fill="none">
                <path d="M4.6661 6.66699C4.29791 6.66699 3.99943 6.96547 3.99943 7.33366V24.667C3.99943 25.0352 4.29791 25.3337 4.6661 25.3337H27.3328C27.701 25.3337 27.9994 25.0352 27.9994 24.667V7.33366C27.9994 6.96547 27.701 6.66699 27.3328 6.66699H4.6661ZM8.66667 21.3333C8.29848 21.3333 8 21.0349 8 20.6667V11.3333C8 10.9651 8.29848 10.6667 8.66667 10.6667H14C14.3682 10.6667 14.6667 10.9651 14.6667 11.3333V12.6667C14.6667 13.0349 14.3682 13.3333 14 13.3333H10.8C10.7264 13.3333 10.6667 13.393 10.6667 13.4667V18.5333C10.6667 18.607 10.7264 18.6667 10.8 18.6667H14C14.3682 18.6667 14.6667 18.9651 14.6667 19.3333V20.6667C14.6667 21.0349 14.3682 21.3333 14 21.3333H8.66667ZM18 21.3333C17.6318 21.3333 17.3333 21.0349 17.3333 20.6667V11.3333C17.3333 10.9651 17.6318 10.6667 18 10.6667H23.3333C23.7015 10.6667 24 10.9651 24 11.3333V12.6667C24 13.0349 23.7015 13.3333 23.3333 13.3333H20.1333C20.0597 13.3333 20 13.393 20 13.4667V18.5333C20 18.607 20.0597 18.6667 20.1333 18.6667H23.3333C23.7015 18.6667 24 18.9651 24 19.3333V20.6667C24 21.0349 23.7015 21.3333 23.3333 21.3333H18Z" fill="currentColor" />
              </svg>
              SUB
            </button>

            {/* DUB */}
            <div className="relative">
              <button
                onClick={() => {
                  if (isDubMode) { setDubExpanded(!dubExpanded); }
                  else { setDubExpanded(true); setLangMode(LANG_DUB_EN); }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all border
                  ${isDubMode
                    ? "bg-white/15 border-white/30 text-white"
                    : "bg-transparent border-white/10 text-white/50 hover:text-white/80 hover:border-white/20"}`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24">
                  <path fill="currentColor" d="M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3m7 9c0 3.53-2.61 6.44-6 6.93V21h-2v-3.07c-3.39-.49-6-3.4-6-6.93h2a5 5 0 0 0 5 5a5 5 0 0 0 5-5z" />
                </svg>
                DUB
                {isDubMode && (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor"
                    className={`w-3 h-3 transition-transform ${dubExpanded ? "rotate-180" : ""}`}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                  </svg>
                )}
              </button>
              {isDubMode && dubExpanded && (
                <div className="absolute top-full left-0 mt-1 z-50 flex gap-1.5 p-2 bg-[#1a1a1d] border border-white/10 rounded-lg shadow-xl whitespace-nowrap">
                  <button
                    onClick={() => handleLangSelect(LANG_DUB_EN)}
                    className={`px-3 py-1.5 rounded text-xs font-bold transition-all
                      ${langMode === LANG_DUB_EN ? "bg-[#ff0000] text-white" : "bg-white/5 text-white/60 hover:bg-white/10"}`}
                  >
                    English
                  </button>
                  {aniflixMatch && (
                    <button
                      onClick={() => handleLangSelect(LANG_DUB_HI)}
                      disabled={isZoroActive && langMode !== LANG_DUB_HI}
                      className={`px-3 py-1.5 rounded text-xs font-bold transition-all
                        ${langMode === LANG_DUB_HI ? "bg-[#ff9933] text-white" : "bg-white/5 text-white/60 hover:bg-white/10"}
                        ${isZoroActive && langMode !== LANG_DUB_HI ? "opacity-30 cursor-not-allowed" : ""}`}
                    >
                      Hindi
                    </button>
                  )}
                </div>
              )}
            </div>

            <span className="ml-auto text-[10px] text-white/30 font-medium pr-1">
              {langMode === LANG_SUB ? "Subtitled" : langMode === LANG_DUB_EN ? "English Dub" : "Hindi Dub"}
            </span>
          </div>

          {/* Server buttons row */}
          <div className="flex flex-wrap gap-2">
            {availableServers.map((server) => {
              const isActive = activeUIServer === server.name;
              const disabled =
                (server.type === "zoro" && isHindiMode) ||
                (server.type === "aniflix" && langMode === LANG_SUB) ||
                (server.type === "aniflix" && langMode === LANG_DUB_EN);

              const desc = server.type === "zoro"
                ? (langMode === LANG_DUB_EN ? "Dub (English), Multi quality" : "Sub, Multi quality")
                : "Dub (Hindi)";

              return (
                <Tooltip key={server.name} content={`${server.name} — ${desc}`} placement="bottom" delay={500}>
                  <button
                    disabled={disabled}
                    onClick={() => !disabled && handleServerSelect(server.name)}
                    className={`relative flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-bold transition-all border
                      ${isActive ? "text-white border-transparent" : "bg-transparent border-white/10 text-white/50"}
                      ${disabled ? "opacity-25 cursor-not-allowed" : "hover:text-white/90 hover:border-white/20 cursor-pointer"}`}
                    style={isActive ? {
                      background: `linear-gradient(135deg, #111 0%, ${server.theme}55 100%)`,
                      borderColor: `${server.theme}66`,
                      boxShadow: `0 0 12px ${server.theme}33`,
                    } : {}}
                  >
                    {isActive && (
                      <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: server.theme }} />
                    )}
                    <span className={`w-3 h-3 rounded-full border flex-shrink-0 flex items-center justify-center ${isActive ? "border-current" : "border-white/30"}`}>
                      {isActive && <span className="w-1.5 h-1.5 rounded-full bg-current" />}
                    </span>
                    <span>{server.name}</span>
                  </button>
                </Tooltip>
              );
            })}
          </div>

          {!aniflixLoading && !aniflixMatch && (
            <p className="text-[10px] text-white/25 mt-2">Hindi dub not available for this anime</p>
          )}
        </div>

        <div className="mx-4 border-b border-white/[0.07]" />
      </div>

      {/* ── Expanded: full anime info ── */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="info"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <WatchAnimeInfo data={data} epNum={epNum} epId={epId} session={session} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Comments ── */}
      <div className="mt-6 px-1 sm:px-0">
        <CommentsSection
          animeId={animeId}
          animeTitle={data?.title?.english || data?.title?.romaji}
          animePoster={data?.coverImage?.large || data?.coverImage?.medium}
          epNum={epNum}
        />
      </div>

      {/* ── Episode list ── */}
      <div className="mt-4 w-[98%] mx-auto lg:w-full">
        <PlayerEpisodeList id={animeId} data={data} setwatchepdata={() => {}} onprovider={provider} epnum={epNum} />
      </div>
    </div>
  );
}
