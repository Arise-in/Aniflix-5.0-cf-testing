"use client";
import React, { useEffect, useMemo, useState } from "react";
import styles from "../../../styles/AnimeDetailsBottom.module.css";
import {
  Tooltip,
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
} from "@nextui-org/react";
import Link from "next/link";

let DOMPurify = null;
try {
  DOMPurify = require("isomorphic-dompurify");
} catch(e) {
  // Ignore
}


function Overview({ data }) {
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const onTrailerOpen = () => setIsTrailerOpen(true);
  const onTrailerOpenChange = (open) => setIsTrailerOpen(open);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showMoreInfo, setShowMoreInfo] = useState(false);
  const [showMoreSynonyms, setShowMoreSynonyms] = useState(false);
  const [accent, setAccent] = useState(null);
  const [malSynonyms, setMalSynonyms] = useState([]);
  const [malAiredString, setMalAiredString] = useState(null);
  const [malProducers, setMalProducers] = useState([]);

  // Fetch MAL data for synonyms and aired date
  useEffect(() => {
    if (!data?.idMal) return;
    let cancelled = false;
    fetch(`https://api.jikan.moe/v4/anime/${data.idMal}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          if (Array.isArray(json?.data?.title_synonyms)) {
            setMalSynonyms(json.data.title_synonyms);
          }
          if (json?.data?.aired?.string) {
            setMalAiredString(json.data.aired.string);
          }
          if (Array.isArray(json?.data?.producers)) {
            setMalProducers(
              json.data.producers.map((p) => p.name).filter(Boolean),
            );
          }
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [data?.idMal]);

  const toggleDescription = () => {
    setShowFullDescription(!showFullDescription);
  };

  const getAiringTime = (airingdate) => {
    const timeDifference = airingdate * 1000 - Date.now();
    const days = Math.floor(timeDifference / (1000 * 60 * 60 * 24));
    const hours = Math.floor(
      (timeDifference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
    );
    const minutes = Math.floor(
      (timeDifference % (1000 * 60 * 60)) / (1000 * 60),
    );

    return `${days}d ${hours}h ${minutes}m`;
  };

  const getAiringTimeUnix = (seconds) => {
    var date = new Date(seconds * 1000);
    var options = {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    };
    var dateString = date.toLocaleString("en-US", options);
    return dateString;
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

  const posterSrc = useMemo(() => {
    const raw = data?.coverImage?.extraLarge || data?.coverImage?.large || null;
    if (typeof raw !== "string") return null;
    const src = raw.trim();
    if (!src || src === "N/A") return null;
    if (!/^https?:\/\//i.test(src)) return null;
    return src;
  }, [data?.coverImage?.extraLarge, data?.coverImage?.large]);

  const descriptionHtml = useMemo(() => {
    const raw = data?.description;
    if (!raw) return "";
    let str = String(raw);
    if (!str.includes("<p") && !str.includes("<br")) {
      str = str.replace(/\n/g, "<br />");
    }
    return str;
  }, [data?.description]);

  const studios = useMemo(() => {
    const edges = data?.studios?.edges;
    if (Array.isArray(edges)) {
      return edges
        .filter((e) => e.isMain)
        .map((e) => e.node?.name)
        .filter(Boolean);
    }
    const nodes = data?.studios?.nodes;
    if (Array.isArray(nodes)) {
      return nodes.map((s) => s?.name).filter(Boolean);
    }
    return [];
  }, [data?.studios?.edges, data?.studios?.nodes]);

  const producers = useMemo(() => {
    const alProducers = (() => {
      // If data.producers exists (e.g. from aniflixData or synthetic build)
      if (Array.isArray(data?.producers) && data.producers.length > 0) {
        return data.producers;
      }
      // Fallback to studios edges where isMain is false
      const edges = data?.studios?.edges;
      if (Array.isArray(edges)) {
        return edges
          .filter((e) => !e.isMain)
          .map((e) => e.node?.name)
          .filter(Boolean);
      }
      return [];
    })();

    // Merge AniList and MAL producers, deduplicate
    const merged = [...new Set([...alProducers, ...malProducers])];
    return merged;
  }, [data?.producers, data?.studios?.edges, malProducers]);

  const genres = useMemo(() => {
    if (!Array.isArray(data?.genres)) return [];
    return data.genres.filter(Boolean);
  }, [data?.genres]);

  // ✅ FIXED: Synonyms collection with proper priority
  const synonyms = useMemo(() => {
    // Source 1: AniList synonyms (Priority 1)
    const anilistSynonyms = Array.isArray(data?.synonyms) ? data.synonyms : [];

    // Collect all title variations
    const nativeTitle = data?.title?.native ? [data.title.native] : [];
    const englishTitle = data?.title?.english ? [data.title.english] : [];
    const romajiTitle = data?.title?.romaji ? [data.title.romaji] : [];
    const preferred = data?.title?.userPreferred
      ? [data.title.userPreferred]
      : [];

    // Source 2: MAL synonyms (Priority 2)
    // malSynonyms is already in state from fetch

    // Combine all sources with proper priority order
    const allSynonyms = [
      ...preferred, // Preferred title first
      ...romajiTitle, // Then romaji
      ...englishTitle, // Then english
      ...nativeTitle, // Then native
      ...anilistSynonyms, // AniList synonyms
      ...malSynonyms, // Finally MAL synonyms
    ];

    // Deduplicate while preserving order
    const merged = [...new Set(allSynonyms.filter(Boolean))];

    // DEBUG: Log for verification
    if (merged.length > 0) {
      console.log("All Synonyms Collected:", merged);
    }

    return merged;
  }, [
    data?.synonyms,
    data?.title?.native,
    data?.title?.english,
    data?.title?.romaji,
    data?.title?.userPreferred,
    malSynonyms,
  ]);

  const externalLinks = useMemo(() => {
    const list = Array.isArray(data?.externalLinks) ? data.externalLinks : [];
    return list
      .map((link) => {
        const url = link?.url;
        if (!url || typeof url !== "string" || !/^https?:\/\//i.test(url))
          return null;
        const site = link?.site || link?.type || "Link";
        return {
          site: String(site),
          url,
        };
      })
      .filter(Boolean);
  }, [data?.externalLinks]);

  const tags = useMemo(() => {
    const list = Array.isArray(data?.tags) ? data.tags : [];
    return list
      .map((tag) => ({ name: tag?.name, rank: tag?.rank }))
      .filter((tag) => tag?.name)
      .sort((a, b) => (b.rank || 0) - (a.rank || 0));
  }, [data?.tags]);

  const mainStats = useMemo(() => {
    const score = data?.averageScore ? `${data.averageScore}%` : null;
    const popularity = data?.popularity ? String(data.popularity) : null;
    const episodes =
      data?.episodes ||
      (data?.nextAiringEpisode?.episode
        ? data.nextAiringEpisode.episode - 1
        : null) ||
      null;
    const duration = data?.duration ? `${data.duration} min` : null;
    const format = data?.format || null;
    const status = data?.status || null;
    const season =
      data?.season || data?.seasonYear
        ? `${data?.season || ""} ${data?.seasonYear || ""}`.trim()
        : null;
    const source = data?.source || null;
    const rankings =
      data?.rankings
        ?.map((r) => (r.rank ? `#${r.rank} ${r.context}` : null))
        .filter(Boolean)
        .slice(0, 2)
        .join(", ") || null;
    return [
      { label: "Score", value: score },
      { label: "Popularity", value: popularity },
      { label: "Duration", value: duration },
      { label: "Source", value: source },
      { label: "Status", value: status },
      { label: "Episodes", value: episodes != null ? String(episodes) : null },
      { label: "Rankings", value: rankings },
      { label: "Season", value: season },
      { label: "Format", value: format },
    ].filter((entry) => entry.value);
  }, [
    data?.averageScore,
    data?.popularity,
    data?.episodes,
    data?.nextAiringEpisode?.episode,
    data?.duration,
    data?.format,
    data?.status,
    data?.season,
    data?.seasonYear,
    data?.source,
    data?.rankings,
  ]);

  // ✅ FIXED: Air dates with proper priority order
  const topPills = useMemo(() => {
    const pills = [];

    if (data?.format) {
      pills.push({ label: String(data.format).replace(/_/g, " ") });
    }

    // PRIORITY 1: AniList dates (startDate & endDate)
    if (data?.startDate?.year) {
      const start = formatDate(data.startDate);
      const end = data?.endDate?.year ? formatDate(data.endDate) : null;

      let label;
      if (end && end !== start) {
        label = `Aired ${start} — ${end}`;
      } else {
        label = `Aired ${start}`;
      }

      pills.push({ label, rightAlign: false });
      console.log("Using AniList air date:", label);
    }
    // PRIORITY 2: MAL aired date (fallback)
    else if (malAiredString && malAiredString !== "Not available") {
      pills.push({
        label: `Aired ${malAiredString.replace(" to ", " — ")}`,
        rightAlign: false,
      });
      console.log("Using MAL air date:", malAiredString);
    }
    // PRIORITY 3: Season and Year (last resort)
    else if (data?.season && data?.seasonYear) {
      pills.push({
        label: `Aired ${data.season} ${data.seasonYear}`,
        rightAlign: false,
      });
      console.log(
        "Using Season/Year air date:",
        `${data.season} ${data.seasonYear}`,
      );
    }

    return pills;
  }, [
    data?.format,
    data?.startDate,
    data?.endDate,
    malAiredString,
    data?.season,
    data?.seasonYear,
  ]);

  // Accent color extraction from poster
  useEffect(() => {
    let cancelled = false;

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const toHsl = (r, g, b) => {
      r /= 255;
      g /= 255;
      b /= 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      let h = 0;
      let s = 0;
      const l = (max + min) / 2;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case r:
            h = (g - b) / d + (g < b ? 6 : 0);
            break;
          case g:
            h = (b - r) / d + 2;
            break;
          default:
            h = (r - g) / d + 4;
        }
        h /= 6;
      }
      return {
        h: Math.round(h * 360),
        s: Math.round(s * 100),
        l: Math.round(l * 100),
      };
    };

    const extract = async () => {
      if (!posterSrc || typeof window === "undefined") {
        setAccent(null);
        return;
      }

      const cacheKey = posterSrc;
      if (!window.__aniflixInfoAccentCache)
        window.__aniflixInfoAccentCache = new Map();
      const cache = window.__aniflixInfoAccentCache;
      if (cache.has(cacheKey)) {
        setAccent(cache.get(cacheKey));
        return;
      }

      const sampleSrc = posterSrc.startsWith("/api/imgproxy?")
        ? posterSrc
        : `/api/imgproxy?url=${encodeURIComponent(posterSrc)}`;

      const image = new window.Image();
      image.crossOrigin = "anonymous";
      image.decoding = "async";
      image.src = sampleSrc;

      image.onload = () => {
        try {
          const width = 26;
          const height = 16;
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) return;
          context.drawImage(image, 0, 0, width, height);
          const pixels = context.getImageData(0, 0, width, height).data;

          let total = 0;
          let rAcc = 0;
          let gAcc = 0;
          let bAcc = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            const a = pixels[i + 3] / 255;
            if (a < 0.65) continue;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
            if (lum < 0.08 || lum > 0.92) continue;
            const weight =
              clamp(sat * 0.9 + (1 - Math.abs(lum - 0.45)) * 0.5, 0, 1) * a;
            if (weight <= 0.12) continue;

            rAcc += r * weight;
            gAcc += g * weight;
            bAcc += b * weight;
            total += weight;
          }

          if (total <= 0) {
            let count = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              rAcc += pixels[i];
              gAcc += pixels[i + 1];
              bAcc += pixels[i + 2];
              count += 1;
            }
            total = count || 1;
          }

          const rgb = {
            r: clamp(Math.round(rAcc / total), 26, 232),
            g: clamp(Math.round(gAcc / total), 26, 232),
            b: clamp(Math.round(bAcc / total), 26, 232),
          };

          const hsl = toHsl(rgb.r, rgb.g, rgb.b);
          const resolved = {
            h: hsl.h,
            s: clamp(hsl.s, 28, 70),
            l: clamp(hsl.l, 32, 58),
          };

          cache.set(cacheKey, resolved);
          if (!cancelled) setAccent(resolved);
        } catch { }
      };
      image.onerror = () => {
        if (!cancelled) setAccent(null);
      };
    };

    extract();
    return () => {
      cancelled = true;
    };
  }, [posterSrc]);

  const accentStyle = useMemo(() => {
    if (!accent) return undefined;
    return {
      ["--info-accent-h"]: String(accent.h),
      ["--info-accent-s"]: `${accent.s}%`,
      ["--info-accent-l"]: `${accent.l}%`,
    };
  }, [accent]);

  // ✅ FIXED: Show synonyms with a toggle
  const visibleSynonyms = useMemo(() => {
    if (showMoreSynonyms) return synonyms;
    return synonyms.slice(0, 6);
  }, [synonyms, showMoreSynonyms]);
  const hiddenSynonymsCount = synonyms.length - visibleSynonyms.length;

  const visibleTags = useMemo(() => tags, [tags]);
  const hiddenTagsCount = 0;

  return (
    <div className={styles.overviewContainer} style={accentStyle}>
      {/* SECTION 1: BENTO-ALIGNED TOP BAR (Individual Cards) */}
      <div className={styles.overviewGrid}>
        {/* LEFT COLUMN: Main Stack */}
        <div className={styles.overviewMain}>
          {/* BAR 1: Airing Countdown (Only if releasing) */}
          {data?.nextAiringEpisode && (
            <div className={styles.airingCountdownBar}>
              <div className={styles.airingIndicator} />
              <div className={styles.airingContent}>
                <span className={styles.airingText}>
                  <strong>Episode {data.nextAiringEpisode.episode}</strong> airing in {getAiringTime(data.nextAiringEpisode.airingAt)}
                </span>
                <span className={styles.airingDate}>
                  • {getAiringTimeUnix(data.nextAiringEpisode.airingAt).split(',')[0]}, {getAiringTimeUnix(data.nextAiringEpisode.airingAt).split(',')[1]}
                </span>
              </div>
            </div>
          )}

          {/* BAR 2: Meta Row (Format Left, Trailer Right) */}
          <div className={styles.metaRowBar}>
            <div className={styles.metaLeft}>
              {data?.format && (
                <div className={styles.subtleBadge}>{data.format.replace(/_/g, " ")}</div>
              )}
              {topPills.find(p => p.label.startsWith('Aired')) && (
                <div className={styles.subtleBadge}>
                  {topPills.find(p => p.label.startsWith('Aired'))?.label}
                </div>
              )}
            </div>

            {data?.trailer?.id && (
              <div className={styles.trailerButtonCompact} onClick={onTrailerOpen}>
                <div className={styles.playIconCircle}>
                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="lucide-icon lucide lucide-play">
                    <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
                  </svg>

                </div>
                <span>Trailer</span>
              </div>
            )}

            <Modal
              backdrop="blur"
              isOpen={isTrailerOpen}
              onOpenChange={onTrailerOpenChange}
              size="4xl"
              placement="center"
              classNames={{
                base: "bg-[#0d0d0d] border border-white/10 rounded-xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.8)]",
                header: "border-b border-white/5 py-4 px-6 text-white text-lg font-bold",
                body: "p-0 bg-black aspect-video",
                closeButton: "hover:bg-white/10 text-white/70 hover:text-white transition-colors right-4 top-4",
              }}
            >
              <ModalContent>
                {(onClose) => (
                  <>
                    <ModalHeader>
                      {data.title?.english || data?.title?.romaji || "Trailer"}
                    </ModalHeader>
                    <ModalBody>
                      <iframe
                        className="w-full h-full"
                        src={`https://www.youtube.com/embed/${data.trailer.id}?autoplay=1&mute=0&controls=1&rel=0&modestbranding=1`}
                        title="Anime Trailer"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        allowFullScreen
                      />
                    </ModalBody>
                  </>
                )}
              </ModalContent>
            </Modal>
          </div>

          {/* SECTION 3: SYNOPSIS CARD */}
          <div className={styles.synopsisCard}>
            <div className={styles.cardTitleRow}>
              <div className={`${styles.cardTitle} flex items-center gap-2`}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-80">
                  <circle cx="12" cy="12" r="10"></circle>
                  <path d="M12 16v-4"></path>
                  <path d="M12 8h.01"></path>
                </svg>
                Synopsis
              </div>
            </div>

            <div className={styles.synopsisDesktop}>
              <div
                className={styles.synopsisText}
                dangerouslySetInnerHTML={{
                  __html: (DOMPurify && DOMPurify.sanitize) ? DOMPurify.sanitize(descriptionHtml) : descriptionHtml,
                }}
              />
            </div>

            <div className={styles.synopsisMobile}>
              <div
                className={styles.synopsisText}
                dangerouslySetInnerHTML={{
                  __html: showFullDescription
                    ? ((DOMPurify && DOMPurify.sanitize) ? DOMPurify.sanitize(descriptionHtml) : descriptionHtml)
                    : ((DOMPurify && DOMPurify.sanitize) ? DOMPurify.sanitize(
                      `${descriptionHtml?.slice(0, 320)}${descriptionHtml?.length > 320 ? "..." : ""}`,
                    ) : `${descriptionHtml?.slice(0, 320)}${descriptionHtml?.length > 320 ? "..." : ""}`),
                }}
              />
              {descriptionHtml?.length > 320 && (
                <button className={styles.readMoreBar} onClick={toggleDescription}>
                  {showFullDescription ? "Read Less" : "Read More"}
                </button>
              )}
            </div>

            {data?.source && (
              <p className={styles.sourceText}>(Source: {data.source})</p>
            )}
          </div>
        </div>



        {/* SIDEBAR */}
        <div className={styles.overviewSide}>
          {/* Mobile Toggle */}
          <button
            className={styles.moreInfoToggle}
            onClick={() => setShowMoreInfo(!showMoreInfo)}
          >
            <div className="flex items-center gap-2">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
              <span>More Anime Info</span>
            </div>
            <div
              className={`${styles.moreInfoChevron} transition-transform duration-300 ${showMoreInfo ? "rotate-180" : ""}`}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </div>
          </button>

          <div
            className={`${styles.sidebarCard} ${showMoreInfo ? styles.sidebarOpen : styles.sidebarClosed}`}
          >
            {/* Main Stats Grid */}
            {mainStats.length > 0 && (
              <div className={styles.sidebarSection}>
                <div className={styles.statsGrid}>
                  {mainStats.map((stat) => (
                    <div key={stat.label} className={styles.statItem}>
                      <div className={styles.statLabel}>{stat.label}</div>
                      <div className={styles.statValue}>{stat.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Studios Section */}
            {studios.length > 0 && (
              <div className={styles.sidebarSection}>
                <div className={styles.cardTitleRow}>
                  <div className={styles.cardTitle}>
                    <div className="flex items-center gap-2">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="opacity-70"
                      >
                        <rect width="18" height="18" x="3" y="3" rx="2" />
                        <path d="M7 3v18" />
                        <path d="M3 7.5h4" />
                        <path d="M3 12h18" />
                        <path d="M3 16.5h4" />
                        <path d="M17 3v18" />
                        <path d="M17 7.5h4" />
                        <path d="M17 16.5h4" />
                      </svg>
                      Studios
                    </div>
                  </div>
                </div>
                <div className={styles.chipWrap}>
                  {studios.map((s) => (
                    <div key={s} className={styles.neutralChip}>
                      {s}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Synonyms Section */}
            {visibleSynonyms.length > 0 && (
              <div className={styles.sidebarSection}>
                <div className={styles.cardTitleRow}>
                  <div className={styles.cardTitle}>
                    <div className="flex items-center gap-2">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="opacity-70"
                      >
                        <path d="m5 15 3-16 12 16h-12Z" />
                        <path d="M17.43 14.6V7H20" />
                        <path d="M17 11h3" />
                        <path d="M5 15 8 7l3 8" />
                        <path d="M7 11h3" />
                      </svg>
                      Synonyms ({visibleSynonyms.length})
                    </div>
                  </div>
                </div>
                <div className={styles.chipWrap}>
                  {visibleSynonyms.map((syn) => (
                    <div key={syn} className={styles.neutralChip}>
                      {syn}
                    </div>
                  ))}
                  {hiddenSynonymsCount > 0 && (
                    <button
                      className={styles.mutedChip}
                      onClick={() => setShowMoreSynonyms(true)}
                    >
                      + {hiddenSynonymsCount} more
                    </button>
                  )}
                  {showMoreSynonyms && synonyms.length > 6 && (
                    <button
                      className={styles.mutedChip}
                      onClick={() => setShowMoreSynonyms(false)}
                    >
                      Show Less
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Genres Section */}
            {genres.length > 0 && (
              <div className={styles.sidebarSection}>
                <div className={styles.cardTitleRow}>
                  <div className={styles.cardTitle}>
                    <div className="flex items-center gap-2">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="opacity-70"
                      >
                        <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                      </svg>
                      Genres
                    </div>
                  </div>
                </div>
                <div className={styles.chipWrap}>
                  {genres.map((g) => (
                    <div key={g} className={styles.accentChip}>
                      {g}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tags Section */}
            {visibleTags.length > 0 && (
              <div className={styles.sidebarSection}>
                <div className={styles.cardTitleRow}>
                  <div className={styles.cardTitle}>
                    <div className="flex items-center gap-2">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="opacity-70"
                      >
                        <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l5.58-5.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                        <path d="M7 7h.01" />
                      </svg>
                      Tags ({visibleTags.length})
                    </div>
                  </div>
                </div>
                <div className={styles.chipWrap}>
                  {visibleTags.map((tag) => (
                    <div key={tag.name} className={styles.tagChip}>
                      {tag.name}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Links Section */}
            {externalLinks.length > 0 && (
              <div className={styles.sidebarSection}>
                <div className={styles.cardTitleRow}>
                  <div className={styles.cardTitle}>
                    <div className="flex items-center gap-2">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="opacity-70"
                      >
                        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                      </svg>
                      External Links
                    </div>
                  </div>
                </div>
                <div className={styles.linkPills}>
                  {externalLinks.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.linkPill}
                    >
                      {link.site}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
export default Overview;