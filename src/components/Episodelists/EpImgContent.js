"use client";
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  memo,
} from "react";
import styles from "../../styles/Epimglist.module.css";
import Link from "next/link";
import { useSettings } from "../../lib/store";
import { buildWatchUrl } from "@/utils/watchUrl";

function extractDominantColor(imgEl) {
  try {
    const W = 32,
      H = 20;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(imgEl, 0, 0, W, H);
    const px = ctx.getImageData(0, 0, W, H).data;

    const samples = [];
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i],
        g = px[i + 1],
        b = px[i + 2];
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      if (sat > 0.2 && lum > 0.08 && lum < 0.92) samples.push([r, g, b]);
    }
    const pool =
      samples.length > 10
        ? samples
        : (() => {
            const fallback = [];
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
            fallback.push([
              Math.round(r / n),
              Math.round(g / n),
              Math.round(b / n),
            ]);
            return fallback;
          })();

    let tr = 0,
      tg = 0,
      tb = 0;
    for (const [r, g, b] of pool) {
      tr += r;
      tg += g;
      tb += b;
    }
    const dr = Math.round(tr / pool.length),
      dg = Math.round(tg / pool.length),
      db = Math.round(tb / pool.length);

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
    const [h, s] = toHSL(dr, dg, db);
    return { h, s };
  } catch {
    return null;
  }
}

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


const EpisodeContentCard = memo(function EpisodeContentCard(props) {
  const {
    episode,
    data,
    defaultProvider,
    subtype,
    epnum,
    isWatched,
    isReleased,
    getProxiedUrl,
    compact,
    onEpisodeSelect,
  } = props;
  const settings = useSettings((state) => state.settings);
  const collapseLanguageUI = settings?.collapseLanguageUI ?? true;
  const thumbnailUrl = episode?.img || episode?.image || null;
  const fallbackSrc = data?.bannerImage || data?.coverImage?.extraLarge || null;
  const resolvedThumbnailSrc = getProxiedUrl(
    thumbnailUrl || fallbackSrc || null,
  );
  const resolvedFallbackSrc = getProxiedUrl(fallbackSrc || null);
  const [imgSrc, setImgSrc] = useState(resolvedThumbnailSrc);
  const [imgFailed, setImgFailed] = useState(isDefaultBanner(resolvedThumbnailSrc));
  const [hovered, setHovered] = useState(false);
  const [thumbColor, setThumbColor] = useState(null);

  const imgRef = useRef(null);

  // Extract color from the rendered image once it loads
  const handleImgLoad = useCallback((e) => {
    try {
      const color = extractDominantColor(e.currentTarget);
      if (color) setThumbColor(color);
    } catch (err) {
      // Silence cross-origin errors if proxy fails to set headers correctly
    }
  }, []);

  const isActive = episode.number === parseInt(epnum);
  const hasEng = episode?.isEng || (episode?.servers && (episode.servers.eng?.length > 0 || episode.servers.jap?.length > 0));
  const effectiveSubtype =
    (subtype === "sub" || subtype === "dub") && hasEng
      ? subtype
      : (subtype === "hindi" && episode?.isHindi)
        ? "hindi"
        : (episode?.preferredWatchType || (episode?.isHindi ? "hindi" : subtype));
  const ratingLabel = formatEpisodeRating(episode?.rating);

  // Downloads popup for Beru (AnimePahe) choices
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const hasDownloads = Boolean(
    episode?.downloads &&
    ((episode.downloads.hindi && episode.downloads.hindi.length) ||
      (episode.downloads.eng && episode.downloads.eng.length) ||
      (episode.downloads.jap && episode.downloads.jap.length)),
  );

  const watchHref = buildWatchUrl({
    animeId: data?.id,
    episodeNumber: episode?.number,
    type: effectiveSubtype,
    server: effectiveSubtype === "hindi" ? defaultProvider : null,
    episodeId: episode?.id || episode?.episodeId || null,
    episode,
  });

  // Sync imgSrc when episode changes
  useEffect(() => {
    const src = getProxiedUrl(thumbnailUrl || fallbackSrc || null);
    setImgSrc(src || null);
    setImgFailed(isDefaultBanner(src));
  }, [thumbnailUrl, fallbackSrc, getProxiedUrl]);

  const hoverBg = thumbColor
    ? `hsl(${thumbColor.h}, ${Math.min(thumbColor.s, 55)}%, 17%)`
    : "#27272c";

  const activeBg = thumbColor
    ? `hsl(${thumbColor.h}, ${Math.min(thumbColor.s, 50)}%, 13%)`
    : "#0d0d0d";

  return (
    <Link
      href={isReleased ? watchHref : "#"}
      key={episode?.id || episode?.episodeId}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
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
      className={`relative flex flex-row items-center rounded-lg transition-all duration-300 ease-out ${isReleased ? "hover:scale-[0.985]" : "cursor-not-allowed opacity-55 saturate-[0.7]"} ${compact ? "my-[3px]" : "my-[5px]"} ${episode?.isFiller === true ? "bg-amber-900/30" : ""} ${isActive ? "scale-[0.99] ring-1 opacity-60 pointer-events-none ring-white" : ""} ${isWatched ? "opacity-80" : ""}`}
      style={{
        backgroundColor: isActive
          ? activeBg
          : episode?.isFiller
            ? undefined
            : hovered && isReleased
              ? hoverBg
              : "#0d0d0d",
      }}
    >
      <div
        className={styles.epcondiv}
        style={
          compact ? { width: 150, height: 84, marginRight: 12 } : undefined
        }
      >
        {imgSrc && !imgFailed ? (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={episode?.title || "Episode " + episode?.number}
            className={styles.epimgcon}
            loading="lazy"
            crossOrigin="anonymous"
            onLoad={handleImgLoad}
            onError={() => {
              if (imgSrc !== resolvedFallbackSrc && resolvedFallbackSrc && !isDefaultBanner(resolvedFallbackSrc)) {
                setImgSrc(resolvedFallbackSrc);
              } else {
                setImgFailed(true);
              }
            }}
          />
        ) : (
          <div
            className={styles.epimgcon}
            style={{
              background: "#161619",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: compact ? "1.5rem" : "1.75rem",
              fontWeight: "800",
              color: "#ffffffbf",
              fontFamily: "var(--font-sans, Inter, sans-serif)",
            }}
          >
            {String(episode?.number || "").padStart(2, "0")}
          </div>
        )}
        {hasDownloads && (
          <div style={{ position: "absolute", top: 6, left: 6 }}>
            <button
              onClick={() => setDownloadsOpen((v) => !v)}
              aria-label="Downloads"
              style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                border: "1px solid rgba(255,255,255,.4)",
                background: "rgba(0,0,0,.3)",
                color: "#fff",
                fontSize: 12,
              }}
            >
              ⬇
            </button>
            {downloadsOpen && (
              <div
                style={{
                  position: "absolute",
                  top: 28,
                  left: 0,
                  background: "#111",
                  border: "1px solid #333",
                  padding: 8,
                  borderRadius: 6,
                  minWidth: 180,
                  zIndex: 50,
                }}
              >
                <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {episode?.downloads?.hindi?.map((d, i) => (
                    <li key={`h-${i}`}>
                      <a
                        href={d.link}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "#fff" }}
                      >
                        {d.link}
                      </a>
                    </li>
                  ))}
                  {episode?.downloads?.eng?.map((d, i) => (
                    <li key={`e-${i}`}>
                      <a
                        href={d.link}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "#fff" }}
                      >
                        {d.link}
                      </a>
                    </li>
                  ))}
                  {episode?.downloads?.jap?.map((d, i) => (
                    <li key={`j-${i}`}>
                      <a
                        href={d.link}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "#fff" }}
                      >
                        {d.link}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {parseInt(epnum) === episode.number && isReleased && (
          <div className={styles.epimgplayico}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className={`play-buttonicon w-7 h-7 ${styles.play}`}
              viewBox="0 0 24 24"
            >
              <path
                fill="currentColor"
                d="M21.409 9.353a2.998 2.998 0 0 1 0 5.294L8.597 21.614C6.534 22.737 4 21.277 4 18.968V5.033c0-2.31 2.534-3.769 4.597-2.648z"
              />
            </svg>
          </div>
        )}
        {!isReleased && (
          <div className="absolute inset-0 z-30 flex flex-col gap-1 items-center justify-center bg-black/55 backdrop-blur-[2px] transition-all duration-300">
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
          <span
            className={`absolute bottom-[0.12rem] right-[0.12rem] z-20 ${BADGE_CLASS} ${collapseLanguageUI ? "hindi-collapsed" : ""}`}
          >
            <span
              className="lang-icon"
              aria-label="Hindi"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 16,
                height: 16,
                borderRadius: 4,
                background: "rgba(255,255,255,0.4)",
              }}
            >
              H
            </span>
            <span className="lang-text" style={{ marginLeft: 6 }}>
              हिंदी
            </span>
          </span>
        )}
        {episode?.showEngBadge && (
          <span
            className={`absolute bottom-[0.12rem] right-[0.12rem] z-20 ${BADGE_CLASS} ${collapseLanguageUI ? "hindi-collapsed" : ""}`}
          >
            <span
              className="lang-icon"
              aria-label="English"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 16,
                height: 16,
                borderRadius: 4,
                background: "rgba(255,255,255,0.4)",
              }}
            >
              E
            </span>
            <span className="lang-text" style={{ marginLeft: 6 }}>
              ENG
            </span>
          </span>
        )}
        {isWatched && (
          <span
            className="absolute bottom-0 left-0 right-0 h-0.5 rounded-xl z-10"
            style={{
              backgroundColor: thumbColor
                ? `hsl(${thumbColor.h}, 70%, 55%)`
                : "#dc2626",
            }}
          />
        )}
      </div>
      <div
        className={styles.epimgright}
        style={compact ? { paddingRight: 8 } : undefined}
      >
        {episode?.isFiller === true && (
          <span className="absolute top-0 right-0 p-1 px-2 text-xs bg-amber-500 text-white font-bold z-10 flex items-center gap-1 rounded-tr-xl rounded-bl-xl">
            <svg
              className="w-5 h-5 opacity-70"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M12,4 C8.13401,4 5,7.13401 5,11 L5,19.6207 C5,19.9257 5.32764,20.1185 5.59426,19.9703 L6.53669,19.4468 C7.75977,18.7673 9.249,18.7762 10.4638,19.4704 L11.0077,19.7812 C11.6226,20.1326 12.3774,20.1326 12.9923,19.7812 L13.5362,19.4704 C14.751,18.7762 16.2402,18.7673 17.4633,19.4468 L18.4057,19.9703 C18.6724,20.1185 19,19.9257 19,19.6207 L19,11 C19,7.13401 15.866,4 12,4 Z M3,11 C3,6.02944 7.02944,2 12,2 C16.9706,2 21,6.02944 21,11 L21,19.6207 C21,21.4506 19.0341,22.6074 17.4345,21.7187 L16.492,21.1951 C15.8805,20.8553 15.1359,20.8598 14.5285,21.2069 L13.9846,21.5177 C12.7548,22.2204 11.2452,22.2204 10.0154,21.5177 L9.47154,21.2069 C8.86413,20.8598 8.11951,20.8553 7.50797,21.1951 L6.56554,21.7187 C4.96587,22.6074 3,21.4506 3,19.6207 L3,11 Z M10.5,10.5 C10.5,11.3284 9.82843,12 9,12 C8.17157,12 7.5,11.3284 7.5,10.5 C7.5,9.67157 8.17157,9 9,9 C9.82843,9 10.5,9.67157 10.5,10.5 Z M15,12 C15.8284,12 16.5,11.3284 16.5,10.5 C16.5,9.67157 15.8284,9 15,9 C14.1716,9 13.5,9.67157 13.5,10.5 C13.5,11.3284 14.1716,12 15,12 Z" />
            </svg>
            FILLER
          </span>
        )}
        <div
          className={styles.epimgtitle}
          style={
            compact
              ? {
                  fontSize: 13,
                  padding: 0,
                  marginBottom: 2,
                  WebkitLineClamp: 2,
                }
              : undefined
          }
        >
          {episode?.number}. {episode?.title || "Episode " + episode?.number}
        </div>
        <div
          className={styles.epimgdescription}
          style={compact ? { fontSize: 12, WebkitLineClamp: 2 } : undefined}
        >
          {episode?.description}
        </div>
      </div>
    </Link>
  );
});

function EpImgContent(props) {
  const {
    data,
    epdata,
    defaultProvider,
    subtype,
    epnum,
    progress,
    compact,
    onEpisodeSelect = null,
    autoScroll = true,
  } = props;
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(520);
  const containerRef = useRef(null);
  const activeRef = useRef(null);

  const getProxiedUrl = useCallback((url) => {
    const value = String(url || "").trim();
    if (!value) return null;
    if (
      value.startsWith("/api/imgproxy?") ||
      value.startsWith("/") ||
      value.startsWith("data:")
    ) {
      return value;
    }
    if (/^https?:\/\//i.test(value)) {
      return `/api/imgproxy?url=${encodeURIComponent(value)}`;
    }
    return value;
  }, []);

  const handleScroll = useCallback((e) => {
    setScrollTop(e.target.scrollTop);
  }, []);

  useEffect(() => {
    if (autoScroll && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [autoScroll, epnum, epdata]);

  // Use absolute episode numbers for mapping
  const items = useMemo(() => epdata || [], [epdata]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateHeight = () => {
      if (el.clientHeight) {
        setContainerHeight(el.clientHeight);
      }
    };

    // Initial update
    updateHeight();

    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [items]); // Re-run if items change to ensure ref is still valid

  // Custom Virtualization Constants
  const itemHeight = compact ? 90 : 114; // Approximate height including margin
  const buffer = 5;

  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - buffer);
  const endIndex = Math.min(
    items.length,
    Math.ceil((scrollTop + containerHeight) / itemHeight) + buffer,
  );

  const visibleItems = useMemo(
    () => items.slice(startIndex, endIndex),
    [items, startIndex, endIndex],
  );

  const handleWheel = (e) => {
    const el = containerRef.current;
    if (!el) return;

    const { scrollTop, scrollHeight, clientHeight } = el;
    // Check if we are scrolling up at the top or down at the bottom
    const isAtTop = e.deltaY < 0 && scrollTop <= 0;
    const isAtBottom =
      e.deltaY > 0 && scrollTop + clientHeight >= scrollHeight - 1; // -1 for sub-pixel precision

    // If we are in the middle of the list, stop propagation so parent container doesn't scroll
    if (!isAtTop && !isAtBottom) {
      e.stopPropagation();
    }
    // If we ARE at the top/bottom, we let the event bubble up for chaining
  };

  return (
    <div
      className={styles.epimgcondiv}
      onScroll={handleScroll}
      onWheel={handleWheel}
      ref={containerRef}
    >
      <div
        style={{
          height: items.length * itemHeight,
          position: "relative",
          width: "100%",
        }}
      >
        {visibleItems.map((episode, index) => {
          const absoluteIndex = startIndex + index;
          const isWatched = parseInt(progress) >= episode.number;
          const isActive = progress >= 0 && episode.number === parseInt(epnum);
          const nextEp = data?.nextAiringEpisode?.episode;
          const isReleased =
            nextEp && Number(nextEp) > 1
              ? Number(episode.number) < Number(nextEp)
              : true;

          return (
            <div
              key={`${data.id}-${episode.number}`}
              style={{
                position: "absolute",
                top: absoluteIndex * itemHeight,
                width: "100%",
                height: itemHeight,
              }}
              ref={isActive ? activeRef : null}
            >
              <EpisodeContentCard
                episode={episode}
                data={data}
                defaultProvider={defaultProvider}
                subtype={subtype}
                epnum={epnum}
                isWatched={isWatched}
                isReleased={isReleased}
                getProxiedUrl={getProxiedUrl}
                compact={compact}
                onEpisodeSelect={onEpisodeSelect}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(EpImgContent);
