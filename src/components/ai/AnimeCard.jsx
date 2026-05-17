"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import SourceBadge from "./SourceBadge";
import styles from "./AIPage.module.css";

function buildInfoHref(anime, anilistData) {
  const anilistId = anilistData?.id || anime?.anilist_id;
  if (anilistId) return `/anime/info/${anilistId}`;
  if (anime?.aid) return `/anime/info/a${anime.aid}`;
  return null;
}

export default function AnimeCard({
  anime,
  anilistData,
  reason,
  flavorText,
  size = "normal",
}) {
  const [imgError, setImgError] = useState(false);
  const title =
    anilistData?.title?.english ||
    anilistData?.title?.romaji ||
    anime?.name ||
    "Unknown anime";
  const posterList = useMemo(
    () =>
      String(anime?.poster || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    [anime?.poster],
  );
  const primaryImage =
    !imgError && posterList[0]
      ? posterList[0]
      : anilistData?.coverImage?.extraLarge ||
        anilistData?.coverImage?.large ||
        anilistData?.coverImage?.medium ||
        "";
  const meta = [
    anilistData?.averageScore
      ? `${(anilistData.averageScore / 10).toFixed(1)} / 10`
      : anime?.imdb_rating,
    anime?.status || anilistData?.status || anilistData?.format,
  ].filter(Boolean);
  const genres = (
    anilistData?.genres ||
    String(anime?.genre || "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
  ).slice(0, 3);
  const href = buildInfoHref(anime, anilistData);
  const sources = [
    anilistData?.id || anime?.anilist_id ? "AniList" : null,
    anime?.aid ? "Aniflix" : null,
  ].filter(Boolean);
  const summary = (() => {
    const raw = String(reason || "").trim();
    if (!raw || /anilist|aniflix/i.test(raw) || raw === flavorText) {
      return (
        anime?.synopsis ||
        anilistData?.description ||
        "A strong match worth opening next."
      );
    }
    return raw;
  })();

  return (
    <article
      className={`${styles.posterCard} ${styles.shellSurface} ${size === "spotlight" ? styles.posterSpotlight : ""}`}
    >
      {primaryImage ? (
        <div className={styles.posterMedia}>
          <Image
            src={primaryImage}
            alt={title}
            width={320}
            height={480}
            className={styles.posterImage}
            loading="lazy"
            onError={() => setImgError(true)}
          />
        </div>
      ) : null}
      <div className={styles.posterBody}>
        <div className={styles.posterContent}>
          <div className={styles.posterHeader}>
            <h3 className={styles.posterTitle} title={title}>
              {title}
            </h3>
            <SourceBadge sources={sources} />
          </div>
          {meta.length > 0 ? (
            <div className={styles.statusRow}>
              {meta.map((item) => (
                <span key={item} className={styles.statusPill}>
                  {item}
                </span>
              ))}
            </div>
          ) : null}
          {genres.length > 0 ? (
            <div className={styles.posterMeta}>
              {genres.map((genre) => (
                <span key={genre} className={styles.metaPill}>
                  {genre}
                </span>
              ))}
            </div>
          ) : null}
          <p className={styles.posterReason}>{summary}</p>
        </div>
        {href ? (
          <div className={styles.posterFooter}>
            <Link href={href} className={styles.actionLink}>
              Open Title
              <ArrowUpRight size={15} />
            </Link>
          </div>
        ) : null}
      </div>
    </article>
  );
}
