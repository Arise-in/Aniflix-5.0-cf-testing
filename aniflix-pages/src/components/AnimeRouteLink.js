"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { seedAnimeRoutePreview } from "@/lib/routePayloadCache";

function isInternalRoute(href) {
  return typeof href === "string" && href.startsWith("/");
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

  const warmRoute = useCallback(() => {
    if (anime) {
      seedAnimeRoutePreview(anime, animeId);
    }
    if (prefetch && isInternalRoute(href)) {
      router.prefetch(href);
    }
  }, [anime, animeId, href, prefetch, router]);

  return (
    <Link
      href={href}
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
