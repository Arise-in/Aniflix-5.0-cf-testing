"use client";
import React, { useRef, useEffect, useState, memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { buildWatchUrl } from "@/utils/watchUrl";
import { VirtuosoGrid } from "react-virtuoso";

function formatEpisodeRating(rating) {
  const parsed = Number.parseFloat(rating);
  if (!Number.isFinite(parsed)) return null;
  return parsed.toFixed(2);
}

const BADGE_CLASS =
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-white bg-black/30 backdrop-blur-sm shadow-sm";

function EpGridView({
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

  if (!epdata) return null;

  const fallback = data?.bannerImage || data?.coverImage?.extraLarge;

  const initialTopMostItemIndex = Math.max(
    0,
    epdata.findIndex((ep) => ep.number === parseInt(epnum)),
  );

  return (
    <VirtuosoGrid
      style={{ height: "400px" }} // Give it a fixed height for virtual scrolling if it scrolls inside itself, or useWindowScroll
      useWindowScroll
      data={epdata}
      initialTopMostItemIndex={initialTopMostItemIndex}
      components={{
        List: React.forwardRef(function VirtuosoGridList(
          { style, children, ...props },
          ref,
        ) {
          return (
            <div
              ref={ref}
              {...props}
              style={style}
              className="grid grid-cols-2 sm:grid-cols-3 gap-2"
            >
              {children}
            </div>
          );
        }),
        Item: ({ children, ...props }) => <div {...props}>{children}</div>,
      }}
      itemContent={(index, episode) => {
        const isActive = episode.number === parseInt(epnum);
        const thumb = episode?.img || episode?.image || fallback;
        const hasEng = episode?.isEng || (episode?.servers && (episode.servers.eng?.length > 0 || episode.servers.jap?.length > 0));
        const effectiveSubtype =
          (subtype === "sub" || subtype === "dub") && hasEng
            ? subtype
            : (subtype === "hindi" && episode?.isHindi)
              ? "hindi"
              : (episode?.preferredWatchType || (episode?.isHindi ? "hindi" : subtype));
        const ratingLabel = formatEpisodeRating(episode?.rating);
        const nextEp = data?.nextAiringEpisode?.episode;
        const isReleased =
          nextEp && Number(nextEp) > 1
            ? Number(episode.number) < Number(nextEp)
            : true;
        const watchHref = buildWatchUrl({
          animeId: data?.id,
          episodeNumber: episode?.number,
          type: effectiveSubtype,
          server: effectiveSubtype === "hindi" ? defaultProvider : null,
          episodeId: episode?.id || episode?.episodeId || null,
          episode,
        });
        return (
          <Link
            key={episode?.id || episode?.episodeId || episode?.number}
            href={isReleased ? watchHref : "#"}
            ref={isActive ? activeRef : null}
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
          >
            <div
              className={`group relative overflow-hidden rounded-lg transition-all duration-200 ${isActive ? "pointer-events-none scale-[0.97] ring-2 ring-white/60 opacity-60" : isReleased ? "hover:scale-[0.97] hover:ring-1 hover:ring-white/20" : "cursor-not-allowed opacity-55 saturate-[0.7]"} ${episode?.isFiller ? "ring-1 ring-yellow-500/50" : ""}`}
            >
              <div className="relative w-full aspect-video bg-[#0d0d0d]">
                <EpGridThumb
                  src={thumb}
                  alt={episode?.title || "Episode " + episode?.number}
                  episodeNum={episode?.number}
                />

                {!isReleased && (
                  <div className="absolute inset-0 z-10 flex flex-col gap-1 items-center justify-center bg-black/55 backdrop-blur-[2px]">
                    <span className="rounded-md border border-white/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/90">
                      Not Released
                    </span>
                    {episode?.airedAt && new Date(episode.airedAt) > new Date() && (
                      <span className="text-[10px] font-medium text-white/70">
                        {new Date(episode.airedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    )}
                  </div>
                )}

                {Boolean(episode?.img || episode?.image) && !isDefaultBanner(episode?.img || episode?.image) && (
                  <span
                    className={`absolute bottom-[0.12rem] left-[0.12rem] z-20 ${BADGE_CLASS}`}
                  >
                    EP {episode.number}
                  </span>
                )}

                {ratingLabel && (
                  <span
                    className={`absolute top-[0.12rem] right-[0.12rem] z-20 ${BADGE_CLASS}`}
                  >
                    <svg
                      className="w-3 h-3 opacity-90"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                    >
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.176 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.719c-.783-.57-.38-1.81.588-1.81h3.462a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                    {ratingLabel}
                  </span>
                )}

                {episode?.isHindi && (
                  <span
                    className={`absolute bottom-[0.12rem] right-[0.12rem] z-20 ${BADGE_CLASS}`}
                  >
                    हिंदी
                  </span>
                )}

                {episode?.showEngBadge && (
                  <span
                    className={`absolute bottom-[0.12rem] right-[0.12rem] z-20 ${BADGE_CLASS}`}
                  >
                    ENG
                  </span>
                )}

                {isActive && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-8 h-8 text-white drop-shadow-lg"
                      viewBox="0 0 24 24"
                    >
                      <path
                        fill="currentColor"
                        d="M21.409 9.353a2.998 2.998 0 0 1 0 5.294L8.597 21.614C6.534 22.737 4 21.277 4 18.968V5.033c0-2.31 2.534-3.769 4.597-2.648z"
                      />
                    </svg>
                  </div>
                )}

                {episode?.isFiller && (
                  <span className="absolute top-1 left-1 text-[9px] font-bold bg-yellow-500 text-black px-1 py-0.5 rounded">
                    FILLER
                  </span>
                )}
              </div>

              <div className="px-1.5 py-1.5 bg-[#0d0d0d]">
                <p className="text-[11px] text-white/80 leading-tight line-clamp-1">
                  {episode?.title || `Episode ${episode.number}`}
                </p>
              </div>
            </div>
          </Link>
        );
      }}
    />
  );
}

const isDefaultBanner = (src) => {
  if (!src) return true;
  const lower = String(src).toLowerCase();
  return lower.includes("default-banner.svg") || lower.includes("default_banner.svg");
};

function EpGridThumb({ src, alt, episodeNum }) {
  const [imgSrc, setImgSrc] = useState(src);
  const [imgFailed, setImgFailed] = useState(!src || isDefaultBanner(src));

  if (imgFailed) {
    return (
      <div
        className="absolute inset-0 flex items-center justify-center font-extrabold text-white/80"
        style={{
          background: "#161619",
          fontSize: "1.5rem",
          fontFamily: "var(--font-sans, Inter, sans-serif)",
        }}
      >
        {String(episodeNum || "").padStart(2, "0")}
      </div>
    );
  }

  return (
    <Image
      src={imgSrc}
      alt={alt}
      fill
      className="object-cover"
      sizes="(max-width: 768px) 50vw, 20vw"
      onError={() => {
        setImgFailed(true);
      }}
    />
  );
}

export default memo(EpGridView);
