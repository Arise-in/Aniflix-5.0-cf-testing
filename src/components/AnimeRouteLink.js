"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { seedAnimeRoutePreview } from "@/lib/routePayloadCache";

function isInternalRoute(href) {
  return typeof href === "string" && href.startsWith("/");
}

function getCanonicalHref(anime, href) {
  // If href is explicitly provided and is a watch URL, respect it
  if (href && (href.includes('/watch/') || href.includes('/anime/watch/'))) return href;
  if (!anime) return href;

  // RULE 1: AniList ID ALWAYS WINS
  const rawAnilistId = anime.anilistId || anime.anilist_id || (typeof anime.id === 'number' || (!isNaN(anime.id) && !String(anime.id).startsWith('a')) ? anime.id : null);
  const anilistId = (rawAnilistId && String(rawAnilistId) !== "null" && String(rawAnilistId) !== "undefined") ? rawAnilistId : null;
  if (anilistId) return `/anime/info/${anilistId}`;

  // RULE 3: Use /a/{aid} ONLY If AniList Missing
  const rawAid = anime.aniflixAid || anime.aid || (String(anime.id).startsWith('a') ? anime.id.slice(1) : null);
  const aid = (rawAid && String(rawAid) !== "null" && String(rawAid) !== "undefined") ? rawAid : null;
  if (aid) return `/a/${aid}`;

  return href;
}

export default function AnimeRouteLink({
  href,
  anime = null,
  animeId = null,
  onClick,
  onMouseEnter,
  onFocus,
  onTouchStart,
  prefetch = true,
  children,
  ...props
}) {
  const router = useRouter();
  const canonicalHref = getCanonicalHref(anime, href);
  const finalId = animeId || (anime?.anilistId || anime?.anilist_id || anime?.id);

  const warmRoute = useCallback(() => {
    if (anime) {
      seedAnimeRoutePreview(anime, finalId);
    }
    if (prefetch && isInternalRoute(canonicalHref)) {
      router.prefetch(canonicalHref);
    }
  }, [anime, finalId, canonicalHref, prefetch, router]);

  return (
    <Link
      href={canonicalHref}
      prefetch={prefetch}
      onMouseEnter={(event) => {
        warmRoute();
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        warmRoute();
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        warmRoute();
        onTouchStart?.(event);
      }}
      onClick={(event) => {
        warmRoute();
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </Link>
  );
}
