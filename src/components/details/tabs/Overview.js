import React, { useEffect, useMemo, useState } from 'react'
import styles from '../../../styles/AnimeDetailsBottom.module.css'
import { Tooltip, Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from "@nextui-org/react";
import Link from 'next/link';
import DOMPurify from 'isomorphic-dompurify';

function Overview({data}) {
    const { isOpen: isTrailerOpen, onOpen: onTrailerOpen, onOpenChange: onTrailerOpenChange } = useDisclosure();
    const [showFullDescription, setShowFullDescription] = useState(false);
    const [showMoreInfo, setShowMoreInfo] = useState(false);
    const [accent, setAccent] = useState(null);
    const [malSynonyms, setMalSynonyms] = useState([]);
    const [malAiredString, setMalAiredString] = useState(null);
    const [malProducers, setMalProducers] = useState([]);

    // Fetch MAL data for synonyms and aired date
    useEffect(() => {
        if (!data?.idMal) return;
        let cancelled = false;
        fetch(`https://api.jikan.moe/v4/anime/${data.idMal}`)
            .then(res => res.json())
            .then(json => {
                if (!cancelled) {
                    if (Array.isArray(json?.data?.title_synonyms)) {
                        setMalSynonyms(json.data.title_synonyms);
                    }
                    if (json?.data?.aired?.string) {
                        setMalAiredString(json.data.aired.string);
                    }
                    if (Array.isArray(json?.data?.producers)) {
                        setMalProducers(json.data.producers.map(p => p.name).filter(Boolean));
                    }
                }
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [data?.idMal]);

    const toggleDescription = () => {
        setShowFullDescription(!showFullDescription);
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
        } catch {}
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

  // ✅ FIXED: Show all synonyms without limiting
  const visibleSynonyms = useMemo(() => synonyms, [synonyms]);
  const hiddenSynonymsCount = 0; // No hidden synonyms
  const visibleTags = useMemo(() => tags, [tags]);
  const hiddenTagsCount = 0;

  return (
    <div className={styles.overviewContainer} style={accentStyle}>
      {/* SECTION 2: MAIN CONTENT ROW */}
      <div className={styles.overviewGrid}>
        <div className={styles.overviewMain}>
          {/* SECTION 1: TOP BAR WITH AIR DATES */}
          {topPills.length > 0 && (
            <div className={styles.topBarCard}>
              {topPills.map((pill) => (
                <div
                  className={styles.topPill}
                  key={pill.label}
                  style={pill.rightAlign ? { marginLeft: "auto" } : {}}
                >
                  {pill.label}
                </div>
              ))}
              {data?.trailer?.id && (
                <>
                  <button
                    onClick={onTrailerOpen}
                    className="ml-auto flex items-center gap-2 bg-[#1a1a1c] border border-white/10 px-2 py-1.5 rounded-full text-white text-[12px] font-bold transition-all hover:bg-white/10"
                  >
                    <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center flex-shrink-0">
                      <svg
                        viewBox="0 0 24 24"
                        fill="black"
                        className="w-3 h-3 ml-0.5"
                      >
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </div>
                    <span className="pr-1.5">Trailer</span>
                  </button>
                  <Modal
                    backdrop="blur"
                    isOpen={isTrailerOpen}
                    onOpenChange={onTrailerOpenChange}
                    size="4xl"
                    placement="center"
                    classNames={{
                      base: "bg-[#18181b] border border-white/10 rounded-xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.8)]",
                      header:
                        "border-b border-white/5 py-4 px-6 text-white text-lg font-bold",
                      body: "p-0 bg-black aspect-video",
                      closeButton:
                        "hover:bg-white/10 text-white/70 hover:text-white transition-colors right-4 top-4",
                    }}
                  >
                    <ModalContent>
                      {(onClose) => (
                        <>
                          <ModalHeader>
                            {data.title?.english ||
                              data?.title?.romaji ||
                              "Trailer"}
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
                </>
              )}
            </div>
          )}

          {/* SYNOPSIS SECTION */}
          <div className={styles.synopsisCard}>
            <div className={styles.cardTitleRow}>
              <div className={`${styles.cardTitle} flex items-center gap-2`}>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="opacity-80"
                >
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
                  __html: DOMPurify.sanitize(descriptionHtml),
                }}
              />
            </div>

            <div className={styles.synopsisMobile}>
              <div
                className={styles.synopsisText}
                dangerouslySetInnerHTML={{
                  __html: showFullDescription
                    ? DOMPurify.sanitize(descriptionHtml)
                    : DOMPurify.sanitize(
                        `${descriptionHtml?.slice(0, 320)}${descriptionHtml?.length > 320 ? "..." : ""}`,
                      ),
                }}
              />
              {descriptionHtml?.length > 320 && (
                <button
                  className={styles.readMoreBar}
                  onClick={toggleDescription}
                >
                  {showFullDescription ? "Read Less" : "Read More"}
                </button>
              )}
            </div>

            {data?.source && (
              <p className={styles.sourceText}>(Source: {data.source})</p>
            )}
          </div>
        </div>

    const accentStyle = useMemo(() => {
        if (!accent) return undefined;
        return {
            ['--info-accent-h']: String(accent.h),
            ['--info-accent-s']: `${accent.s}%`,
            ['--info-accent-l']: `${accent.l}%`,
        };
    }, [accent]);

    // ✅ FIXED: Show all synonyms without limiting
    const visibleSynonyms = useMemo(() => synonyms, [synonyms]);
    const hiddenSynonymsCount = 0; // No hidden synonyms
    const visibleTags = useMemo(() => tags, [tags]);
    const hiddenTagsCount = 0;

    return (
        <div className={styles.overviewContainer} style={accentStyle}>
            {/* SECTION 2: MAIN CONTENT ROW */}
            <div className={styles.overviewGrid}>
                <div className={styles.overviewMain}>
                    {/* SECTION 1: TOP BAR WITH AIR DATES */}
                    {topPills.length > 0 && (
                        <div className={styles.topBarCard}>
                            {topPills.map((pill) => (
                                <div className={styles.topPill} key={pill.label} style={pill.rightAlign ? { marginLeft: 'auto' } : {}}>
                                    {pill.label}
                                </div>
                            ))}
                            {data?.trailer?.id && (
                                <>
                                    <button 
                                        onClick={onTrailerOpen}
                                        className="ml-auto flex items-center gap-2 bg-[#1a1a1c] border border-white/10 px-2 py-1.5 rounded-full text-white text-[12px] font-bold transition-all hover:bg-white/10"
                                    >
                                        <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center flex-shrink-0">
                                            <svg viewBox="0 0 24 24" fill="black" className="w-3 h-3 ml-0.5"><path d="M8 5v14l11-7z" /></svg>
                                        </div>
                                        <span className="pr-1.5">Trailer</span>
                                    </button>
                                    <Modal
                                        backdrop='blur'
                                        isOpen={isTrailerOpen}
                                        onOpenChange={onTrailerOpenChange}
                                        size="4xl"
                                        placement="center"
                                        classNames={{
                                            base: "bg-[#18181b] border border-white/10 rounded-xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.8)]",
                                            header: "border-b border-white/5 py-4 px-6 text-white text-lg font-bold",
                                            body: "p-0 bg-black aspect-video",
                                            closeButton: "hover:bg-white/10 text-white/70 hover:text-white transition-colors right-4 top-4"
                                        }}
                                    >
                                        <ModalContent>
                                            {(onClose) => (
                                                <>
                                                    <ModalHeader>
                                                        {data.title?.english || data?.title?.romaji || 'Trailer'}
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
                                </>
                            )}
                        </div>
                    )}

                    {/* SYNOPSIS SECTION */}
                    <div className={styles.synopsisCard}>
                        <div className={styles.cardTitleRow}>
                            <div className={`${styles.cardTitle} flex items-center gap-2`}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-80"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>
                                Synopsis
                            </div>
                        </div>

                        <div className={styles.synopsisDesktop}>
                            <div className={styles.synopsisText} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(descriptionHtml) }} />
                        </div>

                        <div className={styles.synopsisMobile}>
                            <div
                                className={styles.synopsisText}
                                dangerouslySetInnerHTML={{
                                    __html: showFullDescription ? DOMPurify.sanitize(descriptionHtml) : DOMPurify.sanitize(`${descriptionHtml?.slice(0, 320)}${descriptionHtml?.length > 320 ? '...' : ''}`),
                                }}
                            />
                            {descriptionHtml?.length > 320 && (
                                <button className={styles.readMoreBar} onClick={toggleDescription}>
                                    {showFullDescription ? 'Read Less' : 'Read More'}
                                </button>
                            )}
                        </div>

                        {data?.source && (
                            <p className={styles.sourceText}>(Source: {data.source})</p>
                        )}
                    </div>
                </div>
                <div className={styles.chipWrap}>
                  {studios.map((studio) => (
                    <span className={styles.neutralChip} key={studio}>
                      {studio}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* PRODUCERS */}
            {producers.length > 0 && (
              <div className={styles.sidebarSection}>
                <div
                  className={`${styles.sectionHeading} flex items-center gap-1.5`}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="opacity-80"
                  >
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  </svg>
                  Producers
                </div>
                <div className={styles.chipWrap}>
                  {producers.map((producer) => (
                    <span className={styles.neutralChip} key={producer}>
                      {producer}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* SYNONYMS - Now shows ALL */}
            {visibleSynonyms.length > 0 && (
              <div className={styles.sidebarSection}>
                <div
                  className={`${styles.sectionHeading} flex items-center gap-1.5`}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="opacity-80"
                  >
                    <polyline points="4 7 4 4 20 4 20 7"></polyline>
                    <line x1="9" y1="20" x2="15" y2="20"></line>
                    <line x1="12" y1="4" x2="12" y2="20"></line>
                  </svg>
                  Synonyms{" "}
                  {visibleSynonyms.length > 0 && `(${visibleSynonyms.length})`}
                </div>
                <div className={styles.chipWrap}>
                  {visibleSynonyms.map((name) => (
                    <span className={styles.neutralChip} key={name}>
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* GENRES */}
            {genres.length > 0 && (
              <div className={styles.sidebarSection}>
                <div
                  className={`${styles.sectionHeading} flex items-center gap-1.5`}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="opacity-80"
                  >
                    <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                    <polyline points="2 17 12 22 22 17"></polyline>
                    <polyline points="2 12 12 17 22 12"></polyline>
                  </svg>
                  Genres
                </div>
                <div className={styles.chipWrap}>
                  {genres.map((genre) => (
                    <Link
                      href={`/catalog?genre=${encodeURIComponent(genre)}`}
                      key={genre}
                      prefetch={false}
                      className={styles.accentChip}
                    >
                      {genre}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* EXTERNAL LINKS */}
            {externalLinks.length > 0 && (
              <div className={styles.sidebarSection}>
                <div
                  className={`${styles.sectionHeading} flex items-center gap-1.5`}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="opacity-80"
                  >
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                  Track On
                </div>
                <div className={styles.linkPills}>
                  {externalLinks.map((link) => (
                    <a
                      className={styles.linkPill}
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {link.site}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* TAGS */}
            {visibleTags.length > 0 && (
              <div className={styles.sidebarSection}>
                <div
                  className={`${styles.sectionHeading} flex items-center gap-1.5`}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="opacity-80"
                  >
                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
                    <line x1="7" y1="7" x2="7.01" y2="7"></line>
                  </svg>
                  Tags
                </div>
                <div className={styles.chipWrap}>
                  {visibleTags.map((tag) => (
                    <span className={styles.tagChip} key={tag.name}>
                      {tag.name}
                    </span>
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
