import React, { useRef, useEffect, memo } from "react";
import Link from "next/link";
import styles from "../../styles/Epimglist.module.css";
import { buildWatchUrl } from "@/utils/watchUrl";

function EpNumList({
  data,
  epdata,
  defaultProvider,
  subtype,
  epnum,
  onEpisodeSelect = null,
  autoScroll = true,
}) {
  const activeRef = useRef(null);

  useEffect(() => {
    if (autoScroll && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [autoScroll, epnum, epdata]);

  const containerRef = useRef(null);

  const handleWheel = (e) => {
    const el = containerRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const isAtTop = e.deltaY < 0 && scrollTop <= 0;
    const isAtBottom =
      e.deltaY > 0 && scrollTop + clientHeight >= scrollHeight - 1;
    if (!isAtTop && !isAtBottom) {
      e.stopPropagation();
    }
  };

  if (!epdata) return null;

  return (
    <div
      className={styles.epnumlistcontainer}
      ref={containerRef}
      onWheel={handleWheel}
    >
      {epdata.map((episode) => {
        const hasEng = episode?.isEng || (episode?.servers && (episode.servers.eng?.length > 0 || episode.servers.jap?.length > 0));
        const effectiveSubtype =
          (subtype === "sub" || subtype === "dub") && hasEng
            ? subtype
            : (subtype === "hindi" && episode?.isHindi)
              ? "hindi"
              : (episode?.preferredWatchType || (episode?.isHindi ? "hindi" : subtype));
        const watchHref = buildWatchUrl({
          animeId: data?.id,
          episodeNumber: episode?.number,
          type: effectiveSubtype,
          server: effectiveSubtype === "hindi" ? defaultProvider : null,
          episodeId: episode?.id || episode?.episodeId || null,
          episode,
        });
        const nextEp = data?.nextAiringEpisode?.episode;
        const isReleased =
          nextEp && Number(nextEp) > 1
            ? Number(episode.number) < Number(nextEp)
            : true;
        const isActive = parseInt(epnum) === episode.number;
        return (
          <Link
            href={isReleased ? watchHref : "#"}
            key={`${data.id}-${episode.number}`}
            onClick={(event) => {
              if (!isReleased) {
                event.preventDefault();
                return;
              }
              if (onEpisodeSelect) {
                event.preventDefault();
                onEpisodeSelect(episode, watchHref);
              }
            }}
            className={
              !isReleased
                ? "cursor-not-allowed pointer-events-none opacity-55"
                : ""
            }
            title={!isReleased ? (episode?.airedAt && new Date(episode.airedAt) > new Date() ? `Releases on: ${new Date(episode.airedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : "Episode not released yet") : undefined}
          >
            <div
              ref={isActive ? activeRef : null}
              className={`${
                isActive
                  ? styles.selectedEpnum
                  : (episode.isFiller === true ? "bg-yellow-900/40" : "bg-[#67686f]/40")
              } ${
                episode.isFiller === true ? "text-yellow-200 ring-1 ring-yellow-500/40" : ""
              } ${styles.epdiv} ${!isReleased ? "saturate-[0.7]" : ""}`}
            >
              {isActive ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-[18px] h-[18px] text-white">
                  <path d="M8 5v14l11-7z" />
                </svg>
              ) : (
                String(episode.number).padStart(2, "0")
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export default memo(EpNumList);
