"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Clapperboard, Clock3 } from "lucide-react";
import SourceBadge from "./SourceBadge";
import styles from "./AIPage.module.css";

function buildInfoHref(anime, anilistData) {
  if (anime?.aid) return `/anime/info/a${anime.aid}`;
  const anilistId = anilistData?.id || anime?.anilist_id;
  return anilistId ? `/anime/info/${anilistId}` : null;
}

export default function SceneMatchCard({
  anime,
  anilistData,
  episode,
  timestamp,
  similarity,
  flavorText,
  videoUrl,
  isSecondary = false,
}) {
  const title =
    anilistData?.title?.english ||
    anilistData?.title?.romaji ||
    anime?.name ||
    "Unknown anime";
  const image =
    anilistData?.coverImage?.extraLarge ||
    anilistData?.coverImage?.large ||
    anilistData?.coverImage?.medium ||
    "";
  const href = buildInfoHref(anime, anilistData);
  const confidence =
    similarity != null
      ? `${Math.round(Number(similarity) * 100)}% match`
      : null;
  const sources = [
    anilistData?.id || anime?.anilist_id ? "AniList" : null,
    anime?.aid ? "Aniflix" : null,
  ].filter(Boolean);

  if (isSecondary) {
    return (
      <article className={`${styles.posterCard} ${styles.shellSurface}`}>
        {image ? (
          <div className={styles.posterMedia}>
            <Image
              src={image}
              alt={title}
              width={320}
              height={480}
              className={styles.posterImage}
              loading="lazy"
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
            <div className={styles.statusRow}>
              {episode ? (
                <span className={styles.statusPill}>Ep {episode}</span>
              ) : null}
              {confidence ? (
                <span className={styles.statusPill}>{confidence}</span>
              ) : null}
            </div>
          </div>
          {href ? (
            <div className={styles.posterFooter}>
              <Link href={href} className={styles.actionLink}>
                Open
                <ArrowUpRight size={15} />
              </Link>
            </div>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <article className={`${styles.posterCard} ${styles.shellSurface}`}>
      <div className={styles.posterMedia}>
        {videoUrl ? (
          <video
            src={videoUrl}
            autoPlay
            muted
            loop
            playsInline
            className={styles.posterImage}
          />
        ) : image ? (
          <Image
            src={image}
            alt={title}
            width={320}
            height={480}
            className={styles.posterImage}
            loading="lazy"
          />
        ) : null}
      </div>
      <div className={styles.posterBody}>
        <div className={styles.posterContent}>
          <div className={styles.posterHeader}>
            <h3 className={styles.posterTitle} title={title}>
              {title}
            </h3>
            <SourceBadge sources={sources} />
          </div>
          <div className={styles.statusRow}>
            {episode ? (
              <span className={styles.statusPill}>
                <Clapperboard size={13} />
                Ep {episode}
              </span>
            ) : null}
            {timestamp ? (
              <span className={styles.statusPill}>
                <Clock3 size={13} />
                {timestamp}
              </span>
            ) : null}
            {confidence ? (
              <span className={styles.statusPill}>{confidence}</span>
            ) : null}
          </div>
          <p className={styles.posterReason}>
            {flavorText ||
              anime?.synopsis ||
              "The scene match is strong enough to open the title and confirm the moment."}
          </p>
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
