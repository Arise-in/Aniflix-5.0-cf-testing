import React, { useState, memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { buildWatchUrl } from "@/utils/watchUrl";
import { VirtuosoGrid } from "react-virtuoso";

function formatEpisodeRating(rating) {
  const parsed = Number.parseFloat(rating);
  if (!Number.isFinite(parsed)) return null;
  return parsed.toFixed(2);
}

const isDefaultBanner = (src) => {
  if (!src) return true;
  const lower = String(src).toLowerCase();
  return lower.includes("default-banner.svg") || lower.includes("default_banner.svg");
};

const BADGE_CLASS =
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-white bg-black/30 backdrop-blur-sm shadow-sm";


const EpisodeCard = memo(
  function EpisodeCard({ episode, data, options, onEpisodeSelect }) {
    const { defaultProvider, subtype, isWatched, isReleased } = options || {};
    const [imgSrc, setImgSrc] = useState(
      episode?.img ||
        episode?.image ||
        data?.bannerImage ||
        data?.coverImage?.extraLarge,
    );
    const [imgFailed, setImgFailed] = useState(!imgSrc || isDefaultBanner(imgSrc));
    const fallbackSrc = data?.bannerImage || data?.coverImage?.extraLarge;
    const hasEng = episode?.isEng || (episode?.servers && (episode.servers.eng?.length > 0 || episode.servers.jap?.length > 0));
    const effectiveSubtype =
      (subtype === "sub" || subtype === "dub") && hasEng
        ? subtype
        : (subtype === "hindi" && episode?.isHindi)
          ? "hindi"
          : (episode?.preferredWatchType || (episode?.isHindi ? "hindi" : subtype));
    const ratingLabel = formatEpisodeRating(episode?.rating);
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
        href={isReleased ? watchHref : "#"}
        key={`${data.id}-${episode.number}`}
        className={`relative group ${episode?.isFiller === true ? "ring-1 ring-yellow-500/50" : ""} ${!isReleased ? "opacity-40 cursor-not-allowed" : ""}`}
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
          className={`relative w-full flex-1 rounded-lg overflow-hidden aspect-video ${isWatched ? "opacity-60" : ""} ${episode?.isFiller === true ? "bg-yellow-900/30" : "bg-[#0d0d0d]"}`}
        >
          {!imgFailed && imgSrc ? (
            <Image
              src={imgSrc}
              width={200}
              height={200}
              alt={episode?.title}
              className="bg-[#0d0d0d] h-full w-full object-cover aspect-w-16 aspect-h-9 rounded-lg transition-all duration-300 transform group-hover:scale-105 group-hover:opacity-60"
              sizes="(max-width: 768px) 50vw, 20vw"
              quality={100}
              onError={() => {
                if (imgSrc !== fallbackSrc && fallbackSrc && !isDefaultBanner(fallbackSrc)) {
                  setImgSrc(fallbackSrc);
                } else {
                  setImgFailed(true);
                }
              }}
            />
          ) : (
            <div
              className="absolute inset-0 flex items-center justify-center font-extrabold text-white/80"
              style={{
                background: "#161619",
                fontSize: "1.75rem",
                fontFamily: "var(--font-sans, Inter, sans-serif)",
              }}
            >
              {String(episode?.number || "").padStart(2, "0")}
            </div>
          )}
          <div className="absolute inset-0 flex items-center justify-center">
            {isReleased ? (
              <div className="hidden group-hover:flex items-center justify-center opacity-0 bg-white bg-opacity-40 hover:bg-[#4d148c] rounded-full shadow group-hover:opacity-90 w-12 h-12">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="play-buttonicon w-5 h-5"
                  viewBox="0 0 24 24"
                >
                  <path
                    fill="currentColor"
                    d="M21.409 9.353a2.998 2.998 0 0 1 0 5.294L8.597 21.614C6.534 22.737 4 21.277 4 18.968V5.033c0-2.31 2.534-3.769 4.597-2.648z"
                  />
                </svg>
              </div>
            ) : (
              <div className="hidden group-hover:flex flex-col gap-1 items-center justify-center inset-0 z-30 bg-black/60 backdrop-blur-[2px] transition-all duration-300">
                <span className="text-[10px] font-bold text-white/90 uppercase tracking-wider px-2 py-1 border border-white/20 rounded-md">
                  Not Released
                </span>
                {episode?.airedAt && new Date(episode.airedAt) > new Date() && (
                  <span className="text-[10px] font-medium text-white/70">
                    {new Date(episode.airedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {imgSrc && !imgFailed && (
          <span
            className={`absolute bottom-[0.12rem] left-[0.12rem] z-20 ${BADGE_CLASS}`}
          >
            {"EP " + episode?.number}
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
          <span className={`absolute bottom-1 right-1 z-20 ${BADGE_CLASS}`}>
            हिंदी
          </span>
        )}
        {episode?.showEngBadge && (
          <span className={`absolute bottom-1 right-1 z-20 ${BADGE_CLASS}`}>
            ENG
          </span>
        )}

        {episode?.isFiller === true && (
          <span className="absolute top-2 left-2 bg-yellow-600 text-yellow-100 px-[6px] py-[3px] text-xs rounded-md font-semibold">
            F
          </span>
        )}

        <span
          className={`absolute bottom-0 left-3 right-3 h-0.5 rounded-xl bg-red-600 z-10 `}
          style={{
            width: `${isWatched ? "92%" : "0"}`,
          }}
        />
      </Link>
    );
  },
  (prevProps, nextProps) => {
    if (prevProps.episode !== nextProps.episode) return false;
    if (prevProps.data !== nextProps.data) return false;
    if (prevProps.onEpisodeSelect !== nextProps.onEpisodeSelect) return false;

    const prevOpt = prevProps.options || {};
    const nextOpt = nextProps.options || {};

    return (
      prevOpt.defaultProvider === nextOpt.defaultProvider &&
      prevOpt.subtype === nextOpt.subtype &&
      prevOpt.isWatched === nextOpt.isWatched &&
      prevOpt.isReleased === nextOpt.isReleased
    );
  },
);

function EpImageList(props) {
  const {
    data,
    epdata,
    defaultProvider,
    subtype,
    progress,
    epnum,
    onEpisodeSelect = null,
  } = props;
  const containerRef = React.useRef(null);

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
    <VirtuosoGrid
      style={{ height: "400px" }}
      useWindowScroll
      data={epdata}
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
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3 lg:gap-4"
              onWheel={handleWheel}
            >
              {children}
            </div>
          );
        }),
        Item: ({ children, ...props }) => <div {...props}>{children}</div>,
      }}
      itemContent={(index, episode) => {
        const watchProgress = progress !== undefined ? progress : epnum;
        const isWatched = parseInt(watchProgress) >= episode.number;
        const nextEp = data?.nextAiringEpisode?.episode;
        const isReleased =
          nextEp && Number(nextEp) > 1
            ? Number(episode.number) < Number(nextEp)
            : true;
        return (
          <EpisodeCard
            key={`${data.id}-${episode.number}`}
            episode={episode}
            data={data}
            options={{
              defaultProvider,
              subtype,
              isWatched,
              isReleased,
            }}
            onEpisodeSelect={onEpisodeSelect}
          />
        );
      }}
    />
  );
}

export default memo(EpImageList);
