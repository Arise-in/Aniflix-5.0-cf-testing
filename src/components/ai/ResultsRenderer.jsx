"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Languages } from "lucide-react";
import AnimeCard from "./AnimeCard";
import SceneMatchCard from "./SceneMatchCard";
import styles from "./AIPage.module.css";

function buildInfoHref(relation) {
  return relation?.anilist_id ? `/anime/info/${relation.anilist_id}` : null;
}

function DubInfoCard({ dubInfo }) {
  return (
    <div
      className={`${styles.surfaceSection} ${styles.shellSurface} space-y-3`}
    >
      <div className="space-y-1">
        <p className={styles.sectionTitle}>
          {dubInfo.name || "Dub availability"}
        </p>
        <p className={styles.sectionBody}>
          {dubInfo.dubbed
            ? "Dub sources were found for this title."
            : "No confirmed dub sources were found in the current metadata."}
        </p>
      </div>
      {dubInfo.sources?.length ? (
        <div className={styles.posterMeta}>
          {dubInfo.sources.map((source) => (
            <span key={source} className={styles.metaPill}>
              <Languages size={13} />
              {source}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RelationsCard({ relations }) {
  return (
    <div
      className={`${styles.surfaceSection} ${styles.shellSurface} space-y-3`}
    >
      <div className="space-y-1">
        <p className={styles.sectionTitle}>Related Entries</p>
        <p className={styles.sectionBody}>
          Seasons, sequels, and side stories that matter next.
        </p>
      </div>
      <div className="space-y-2">
        {relations.map((relation) => {
          const href = buildInfoHref(relation);
          const inner = (
            <>
              <div className="space-y-1">
                <p className="text-sm font-medium leading-snug">
                  {relation.name}
                </p>
                <div className={styles.posterMeta}>
                  {relation.type ? (
                    <span className={styles.metaPill}>
                      {relation.type.replaceAll("_", " ")}
                    </span>
                  ) : null}
                  {relation.year ? (
                    <span className={styles.metaPill}>{relation.year}</span>
                  ) : null}
                  {relation.episodes ? (
                    <span className={styles.metaPill}>
                      {relation.episodes} eps
                    </span>
                  ) : null}
                </div>
              </div>
              {href ? <ArrowUpRight size={15} /> : null}
            </>
          );

          return href ? (
            <Link
              key={`${relation.anilist_id}-${relation.type}`}
              href={href}
              className={`${styles.actionLink} justify-between`}
            >
              {inner}
            </Link>
          ) : (
            <div
              key={`${relation.name}-${relation.type}`}
              className={`${styles.actionLink} justify-between`}
            >
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ResultsRenderer({
  results,
  sceneResult,
  relations,
  dubInfo,
}) {
  const items = useMemo(() => results || [], [results]);
  const [visibleCount, setVisibleCount] = useState(0);

  useEffect(() => {
    if (sceneResult || relations?.length || dubInfo) {
      setVisibleCount(1);
      return;
    }

    if (!items.length) {
      setVisibleCount(0);
      return;
    }

    setVisibleCount(0);
    const timers = items.map((_, index) =>
      setTimeout(
        () => setVisibleCount((current) => current + 1),
        140 + index * 170,
      ),
    );

    return () => timers.forEach(clearTimeout);
  }, [dubInfo, items, relations, sceneResult]);

  if (dubInfo) {
    return (
      <div className={`${styles.cardEnter} mt-3`}>
        <DubInfoCard dubInfo={dubInfo} />
      </div>
    );
  }

  if (relations?.length) {
    return (
      <div className={`${styles.cardEnter} mt-3`}>
        <RelationsCard relations={relations} />
      </div>
    );
  }

  if (sceneResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className={`${styles.cardEnter} min-w-0`}>
          <SceneMatchCard
            anime={sceneResult.anime}
            anilistData={sceneResult.anilistData}
            episode={sceneResult.episode}
            timestamp={sceneResult.timestamp}
            similarity={sceneResult.similarity}
            flavorText={sceneResult.flavorText}
            videoUrl={sceneResult.videoUrl}
          />
        </div>
        {sceneResult.otherMatches?.length ? (
          <div className="space-y-2">
            <p
              className={`${styles.bubbleMuted} text-xs uppercase tracking-[0.16em]`}
            >
              Possible alternates
            </p>
            <div className={styles.resultsRow}>
              {sceneResult.otherMatches.map((match, index) => (
                <div
                  key={`${match.anilistData?.id || match.anime?.name || index}`}
                  className={`${styles.cardEnter} min-w-0`}
                >
                  <SceneMatchCard
                    anime={match.anime}
                    anilistData={match.anilistData}
                    episode={match.episode}
                    similarity={match.similarity}
                    isSecondary={true}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  if (!items.length) return null;

  if (items.length === 1) {
    return visibleCount >= 1 ? (
      <div className={`${styles.cardEnter} mt-3 min-w-0`}>
        <AnimeCard
          anime={items[0].anime}
          anilistData={items[0].anilistData}
          reason={items[0].reason}
          flavorText={items[0].flavorText}
          size="spotlight"
        />
      </div>
    ) : null;
  }

  if (items.length <= 3) {
    return (
      <div className={`${styles.resultsRow} mt-3 md:grid md:grid-cols-3`}>
        {items.slice(0, visibleCount).map((item, index) => (
          <div
            key={`${item.anilistData?.id || item.anime?.name || index}`}
            className={`${styles.cardEnter} min-w-0`}
          >
            <AnimeCard
              anime={item.anime}
              anilistData={item.anilistData}
              reason={item.reason}
              flavorText={item.flavorText}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`${styles.resultsGrid} mt-3`}>
      {items.slice(0, visibleCount).map((item, index) => (
        <div
          key={`${item.anilistData?.id || item.anime?.name || index}`}
          className={`${styles.cardEnter} min-w-0`}
        >
          <AnimeCard
            anime={item.anime}
            anilistData={item.anilistData}
            reason={item.reason}
            flavorText={item.flavorText}
          />
        </div>
      ))}
    </div>
  );
}
