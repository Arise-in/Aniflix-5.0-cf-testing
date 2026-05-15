import React, { useEffect, useMemo, useState } from "react";
import styles from "../../../styles/AnimeDetailsBottom.module.css";
import {
  Tooltip,
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  useDisclosure,
} from "@nextui-org/react";
import Link from "next/link";
import DOMPurify from "isomorphic-dompurify";


function Overview({ data }) {
  const {
    isOpen: isTrailerOpen,
    onOpen: onTrailerOpen,
    onOpenChange: onTrailerOpenChange,
  } = useDisclosure();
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
      .catch(() => {});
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

  const parseAiringDate = (dateObj) => {
    if (!dateObj) return "N/A";
    const m = dateObj.month
      ? new Date(0, dateObj.month - 1).toLocaleString("en-US", {
          month: "short",
        }) + " "
      : "";
    const d = dateObj.day ? `${dateObj.day}, ` : "";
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
    const userPreferredTitle = data?.title?.userPreferred
      ? [data.title.userPreferred]
      : [];

    // Combine all sources, filter out primary English/Romaji titles that are already visible, and remove exact duplicates
    const mainTitles = new Set([
      data?.title?.english?.toLowerCase(),
      data?.title?.romaji?.toLowerCase(),
    ]);

    const allSources = [
      ...nativeTitle,
      ...anilistSynonyms,
      ...malSynonyms, // Add MAL synonyms
      ...englishTitle,
      ...romajiTitle,
      ...userPreferredTitle,
    ];

    const uniqueSynonyms = Array.from(new Set(allSources))
      .filter(Boolean)
      // Exclude main titles to avoid redundancy
      .filter((title) => !mainTitles.has(title.toLowerCase()));

    return uniqueSynonyms;
  }, [data?.synonyms, data?.title, malSynonyms]);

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
    const duration = data?.duration ? `${data.duration}m` : null;

    const items = [
      score && { label: "Score", value: score, icon: "⭐" },
      popularity && { label: "Popularity", value: popularity, icon: "👥" },
      episodes && { label: "Episodes", value: episodes, icon: "🎬" },
      duration && { label: "Duration", value: duration, icon: "⏱️" },
    ].filter(Boolean);

    return items;
  }, [
    data?.averageScore,
    data?.popularity,
    data?.episodes,
    data?.nextAiringEpisode,
    data?.duration,
  ]);

  const topPills = useMemo(() => {
    const pills = [];

    // Next Airing (Always first if exists)
    if (data?.nextAiringEpisode) {
      const { airingAt, episode } = data.nextAiringEpisode;
      if (airingAt && episode) {
        const timeDiff = airingAt * 1000 - Date.now();
        if (timeDiff > 0) {
          const days = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
          const hours = Math.floor(
            (timeDiff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
          );
          const timeStr = days > 0 ? `${days}d ${hours}h` : `${hours}h`;
          pills.push({
            label: `Ep ${episode} in ${timeStr}`,
            accent: true,
            icon: (
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
            ),
          });
        }
      }
    }

    // Status
    if (data?.status) {
      let statusStr = String(data.status).replace(/_/g, " ");
      statusStr =
        statusStr.charAt(0).toUpperCase() + statusStr.slice(1).toLowerCase();
      pills.push({ label: statusStr });
    }

    // Format
    if (data?.format) {
      pills.push({ label: String(data.format).replace(/_/g, " ") });
    }

    // Season/Year
    if (data?.season && data?.seasonYear) {
      const season =
        String(data.season).charAt(0).toUpperCase() +
        String(data.season).slice(1).toLowerCase();
      pills.push({ label: `${season} ${data.seasonYear}` });
    } else if (data?.seasonYear) {
      pills.push({ label: String(data.seasonYear) });
    }

    // Aired Date (MAL has priority, fallback to Anilist)
    const airedStr =
      malAiredString ||
      (data?.startDate?.year ? parseAiringDate(data.startDate) : null);
    if (airedStr) {
      pills.push({ label: `Aired: ${airedStr}`, rightAlign: true });
    }

    return pills;
  }, [
    data?.status,
    data?.format,
    data?.season,
    data?.seasonYear,
    data?.nextAiringEpisode,
    data?.startDate,
    malAiredString,
  ]);

  // Extract accent color from poster (client-side only to prevent hydration mismatch)
  useEffect(() => {
    let cancelled = false;
    if (!posterSrc || typeof window === "undefined") return;

    // We can use a lightweight color extractor or just a simple canvas method.
    // For performance, we'll try to get it quickly or default to null.
    const extract = async () => {
      // Very basic approach: load image to canvas, get average color of center region
      const img = new Image();
      img.crossOrigin = "Anonymous";
      img.src = posterSrc;

      img.onload = () => {
        if (cancelled) return;
        try {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) return;

          canvas.width = 64;
          canvas.height = 64;
          // Draw center of image
          const size = Math.min(img.width, img.height) * 0.8;
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;
          ctx.drawImage(img, sx, sy, size, size, 0, 0, 64, 64);

          const imgData = ctx.getImageData(0, 0, 64, 64).data;
          let r = 0,
            g = 0,
            b = 0,
            count = 0;

          // Sample pixels
          for (let i = 0; i < imgData.length; i += 16) {
            r += imgData[i];
            g += imgData[i + 1];
            b += imgData[i + 2];
            count++;
          }

          r = Math.round(r / count);
          g = Math.round(g / count);
          b = Math.round(b / count);

          // Convert to HSL for better manipulation
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const d = max - min;
          let h = 0;
          let s = 0;
          const l = (max + min) / 2 / 255;

          if (max !== min) {
            s = l > 0.5 ? d / (510 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h /= 6;
          }

          setAccent({
            h: Math.round(h * 360),
            s: Math.round(s * 100),
            l: Math.round(l * 100),
          });
        } catch (e) {
          // Ignore canvas errors (CORS, etc)
        }
      };

      img.onerror = () => {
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
      "--info-accent-h": String(accent.h),
      "--info-accent-s": `${accent.s}%`,
      "--info-accent-l": `${accent.l}%`,
    };
  }, [accent]);

  const visibleSynonyms = useMemo(() => synonyms, [synonyms]);

  const visibleTags = useMemo(
    () => (showMoreInfo ? tags : tags.slice(0, 5)),
    [tags, showMoreInfo],
  );
  const hiddenTagsCount = tags.length - visibleTags.length;

  return (
    <div className={styles.wrapper} style={accentStyle}>
      <div className={styles.container}>
        <div className={styles.grid}>
          {/* LEFT COLUMN: Main Info & Synopsis */}
          <div className={styles.mainColumn}>
            {/* STATS ROW */}
            {mainStats.length > 0 && (
              <div className={styles.statsRow}>
                {mainStats.map((stat, i) => (
                  <div className={styles.statItem} key={stat.label}>
                    <span className={styles.statIcon}>{stat.icon}</span>
                    <div className={styles.statContent}>
                      <span className={styles.statValue}>{stat.value}</span>
                      <span className={styles.statLabel}>{stat.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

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
                  <div
                    className={`${styles.cardTitle} flex items-center gap-2`}
                  >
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
          </div>

          {/* RIGHT COLUMN: Sidebar Metadata */}
          <div className={styles.sidebarColumn}>
            {/* STUDIOS */}
            {studios.length > 0 && (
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
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                  </svg>
                  Studios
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
            {tags.length > 0 && (
              <div className={styles.sidebarSection}>
                <div
                  className={`${styles.sectionHeading} flex items-center justify-between w-full`}
                >
                  <div className="flex items-center gap-1.5">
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
                  {hiddenTagsCount > 0 && (
                    <button
                      onClick={() => setShowMoreInfo(!showMoreInfo)}
                      className={styles.toggleMoreBtn}
                    >
                      {showMoreInfo ? "Show Less" : `+${hiddenTagsCount} More`}
                    </button>
                  )}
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
