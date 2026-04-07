"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { useStore } from "zustand";
import AnimeRouteLink from "@/components/AnimeRouteLink";
import { useSettings } from "@/lib/store";
import styles from "@/styles/NewOnAniflix.module.css";

const CACHE_TTL_MS = 1000 * 60 * 3;
const ambientRgbCache = new Map();
const ambientRgbPromiseCache = new Map();

function readCache(cacheKey) {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.items)) return null;
    if (!parsed?.timestamp || Date.now() - parsed.timestamp > CACHE_TTL_MS) return null;
    return parsed.items;
  } catch {
    return null;
  }
}

function writeCache(cacheKey, items) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      cacheKey,
      JSON.stringify({
        timestamp: Date.now(),
        items,
      }),
    );
  } catch {
    // Ignore storage quota issues.
  }
}

function normalizeImageSource(value) {
  if (!value) return null;
  if (Array.isArray(value)) return normalizeImageSource(value[0]);
  if (typeof value === "object") {
    return (
      value.extraLarge ||
      value.large ||
      value.medium ||
      value.url ||
      value.image ||
      value.img ||
      value.thumbnail ||
      null
    );
  }

  if (typeof value === "string") {
    try {
      const parsed = new URL(value);
      if (parsed.hostname === "i.animepahe.pw" || parsed.hostname === "i.animepahe.si") {
        return `/api/imgproxy?url=${encodeURIComponent(value)}`;
      }
    } catch {
      return value;
    }
    return value;
  }

  return null;
}

function resolveAmbientSampleSource(candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  for (const candidate of list) {
    const normalized = normalizeImageSource(candidate);
    if (!normalized || normalized === "/default-banner.svg" || normalized === "/default-avatar.svg") continue;
    if (normalized.startsWith("/api/imgproxy?") || normalized.startsWith("/") || normalized.startsWith("data:")) {
      return normalized;
    }
    if (/^https?:\/\//i.test(normalized)) {
      return `/api/imgproxy?url=${encodeURIComponent(normalized)}`;
    }
    return normalized;
  }
  return null;
}

async function extractAmbientRgb(source) {
  if (!source || typeof window === "undefined") return null;
  if (ambientRgbCache.has(source)) return ambientRgbCache.get(source);
  if (ambientRgbPromiseCache.has(source)) return ambientRgbPromiseCache.get(source);

  const pending = new Promise((resolve) => {
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";

    const finish = (value) => {
      ambientRgbPromiseCache.delete(source);
      if (value) ambientRgbCache.set(source, value);
      resolve(value);
    };

    image.onload = () => {
      try {
        const width = 24;
        const height = 14;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          finish(null);
          return;
        }

        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        let totalWeight = 0;
        let red = 0;
        let green = 0;
        let blue = 0;

        for (let index = 0; index < pixels.length; index += 4) {
          const r = pixels[index];
          const g = pixels[index + 1];
          const b = pixels[index + 2];
          const alpha = pixels[index + 3] / 255;
          if (alpha < 0.65) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const saturation = max === 0 ? 0 : (max - min) / max;
          const luminance = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
          const balance = 1 - Math.min(1, Math.abs(luminance - 0.5) * 1.6);
          const weight = Math.max(0, saturation * 0.8 + balance * 0.6) * alpha;
          if (weight <= 0.08) continue;

          red += r * weight;
          green += g * weight;
          blue += b * weight;
          totalWeight += weight;
        }

        if (totalWeight <= 0) {
          let count = 0;
          for (let index = 0; index < pixels.length; index += 4) {
            red += pixels[index];
            green += pixels[index + 1];
            blue += pixels[index + 2];
            count += 1;
          }
          totalWeight = count || 1;
        }

        const clamp = (channel) => Math.max(32, Math.min(224, Math.round(channel / totalWeight)));
        finish(`${clamp(red)}, ${clamp(green)}, ${clamp(blue)}`);
      } catch {
        finish(null);
      }
    };

    image.onerror = () => finish(null);
    image.src = source;
  });

  ambientRgbPromiseCache.set(source, pending);
  return pending;
}

export default function NewOnAniflix() {
  const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
  const cacheKey = `home:new-on-aniflix:v2:${hideAdultContent ? "safe" : "all"}`;
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ambientColors, setAmbientColors] = useState({});

  useEffect(() => {
    const cached = readCache(cacheKey);
    if (cached?.length) {
      setData(cached);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();

    async function fetchData() {
      try {
        const response = await fetch("/api/aniflix/latest?limit=10", {
          cache: "force-cache",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const json = await response.json();
        const items = Array.isArray(json?.items) ? json.items : [];
        setData(items);
        writeCache(cacheKey, items);
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.error("Error fetching New On Aniflix:", error);
        }
      } finally {
        setLoading(false);
      }
    }

    fetchData();
    return () => controller.abort();
  }, [cacheKey]);

  useEffect(() => {
    if (typeof window === "undefined" || data.length === 0) return undefined;

    const pendingItems = data
      .map((item, index) => {
        const key = String(item?.fld_id || item?.anilist_id || item?.aid || item?.name || index);
        return {
          key,
          source: resolveAmbientSampleSource([item?.banner, item?.poster]),
        };
      })
      .filter((item) => item.source && !ambientRgbCache.has(item.source));

    if (!pendingItems.length) return undefined;

    let cancelled = false;
    const scheduleIdle = window.requestIdleCallback
      ? (callback) => window.requestIdleCallback(callback, { timeout: 600 })
      : (callback) => window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 0 }), 80);
    const cancelIdle = window.cancelIdleCallback || window.clearTimeout;

    const handle = scheduleIdle(async () => {
      const resolved = await Promise.all(
        pendingItems.map(async (item) => [item.key, await extractAmbientRgb(item.source)]),
      );

      if (cancelled) return;

      setAmbientColors((current) => {
        let changed = false;
        const next = { ...current };
        for (const [key, rgb] of resolved) {
          if (rgb && next[key] !== rgb) {
            next[key] = rgb;
            changed = true;
          }
        }
        return changed ? next : current;
      });
    });

    return () => {
      cancelled = true;
      cancelIdle(handle);
    };
  }, [data]);

  if (loading || data.length === 0) return null;

  return (
    <section className={`${styles.section} sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-8`}>
      <div className="mb-4 flex items-end justify-between gap-4 px-2 sm:px-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-white/38">
            Fresh picks
          </p>
          <h2 className="mt-2 text-[24px] font-semibold tracking-[-0.04em] text-white">
            New On Aniflix
          </h2>
        </div>
        <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-white/55 sm:inline-flex">
          Adaptive glow
        </span>
      </div>

      <div className={styles.row}>
        {data.map((item, index) => {
          const infoId = item.anilist_id ? item.anilist_id : `a${item.aid}`;
          const previewAnime = {
            id: infoId,
            anilistId: item.anilist_id || null,
            aid: item.aid || null,
            name: item.name,
            title: {
              english: item.name,
              romaji: item.name,
              native: item.jname || "",
            },
            bannerImage: item.banner || item.poster || null,
            coverImage: item.poster || item.banner || null,
            description: item.synopsis || "",
            genres: item.genre || [],
            status: item.status || null,
            format: item.type || null,
            episodes: item.ep || item.total_episodes || null,
            studios: { nodes: item.studio ? [{ name: item.studio }] : [] },
          };
          const posterSource = item.banner || item.poster || null;
          const ambientKey = String(item.fld_id || item.anilist_id || item.aid || item.name || index);
          const ambientRgb = ambientColors[ambientKey] || "92, 162, 255";
          const episodeLabel = item.ep ? `Episode ${item.ep}` : "New Episode";

          return (
            <AnimeRouteLink
              href={`/anime/info/${infoId}`}
              key={`${item.fld_id || item.aid || item.name}-${item.last_updated || index}`}
              anime={previewAnime}
              className={styles.tile}
              style={{ "--ambient-rgb": ambientRgb }}
            >
              <span className={styles.ambientGlow} aria-hidden="true" />

              <div className={styles.imgWrap}>
                {posterSource ? (
                  <Image
                    src={posterSource}
                    alt={item.name}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 78vw, (max-width: 1024px) 360px, 380px"
                    className={styles.img}
                  />
                ) : (
                  <div className={styles.placeholder} />
                )}
              </div>

              <div className={styles.gradient} />

              <span className={styles.newBadge}>{episodeLabel}</span>

              <div className={styles.info}>
                <p className={styles.title}>{item.name}</p>
                <div className={styles.meta}>
                  {item.type ? <span className={styles.badge}>{String(item.type).replace("_", " ")}</span> : null}
                  {item.status ? <span className={styles.year}>{item.status}</span> : null}
                </div>
                {Array.isArray(item.genre) && item.genre.length > 0 ? (
                  <p className={styles.genres}>{item.genre.slice(0, 2).join(" | ")}</p>
                ) : null}
              </div>
            </AnimeRouteLink>
          );
        })}
      </div>
    </section>
  );
}
