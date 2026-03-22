"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { getAniflixDataClient } from "@/utils/aniflixFetcher";

function resolveArtwork(item) {
  const pick = (value) => {
    if (!value) return "";
    if (Array.isArray(value)) {
      return value.map((entry) => String(entry || "").trim()).find(Boolean) || "";
    }
    if (typeof value === "string") {
      return value
        .split(",")
        .map((entry) => String(entry || "").trim())
        .find(Boolean) || "";
    }
    return "";
  };

  return pick(item?.banner) || pick(item?.poster) || "";
}

function NewOnSkeleton() {
  return (
    <div className="flex-none w-[280px] md:w-[320px]">
      <div className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.04]">
        <div className="aspect-video animate-pulse bg-white/5" />
        <div className="space-y-2 p-4">
          <div className="h-4 w-3/4 rounded-full bg-white/10" />
          <div className="h-3 w-1/2 rounded-full bg-white/8" />
        </div>
      </div>
    </div>
  );
}

export default function NewOnAniflix() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const rowRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      try {
        const latestRes = await fetch("https://new-on-aniflix.vercel.app/api/latest?get=10");
        const latest = await latestRes.json();
        const aniflixData = await getAniflixDataClient();

        const enriched = Array.isArray(latest)
          ? latest
              .map((item) => {
                const match = Array.isArray(aniflixData)
                  ? aniflixData.find((ani) => String(ani?.cid || "").includes(String(item?.fld_id || "")))
                  : null;
                return { ...item, ...match };
              })
              .filter((item) => item?.name)
          : [];

        if (!cancelled) {
          setData(enriched);
        }
      } catch (error) {
        console.error("Error fetching New On Aniflix:", error);
        if (!cancelled) {
          setData([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  const cards = loading && data.length === 0
    ? Array.from({ length: 4 }, (_, index) => ({ __skeleton: true, id: `new-on-skeleton-${index}` }))
    : data;

  return (
    <section className="sm:max-w-[97%] md:max-w-[95%] lg:max-w-[90%] xl:max-w-[98%] mx-auto mt-8" aria-busy={loading}>
      <div className="mb-4 flex items-end justify-between gap-4 px-1 sm:px-2">
        <div className="flex items-center gap-3">
          <div className="h-9 w-1.5 rounded-full bg-gradient-to-b from-red-500 to-rose-500 shadow-[0_0_18px_rgba(239,68,68,0.35)]" />
          <div>
            <p className="text-[11px] uppercase tracking-[0.35em] text-red-300/80">Fresh drops</p>
            <h2 className="text-2xl font-black text-white sm:text-[2rem]">New On Aniflix</h2>
          </div>
        </div>
        <p className="hidden text-xs text-white/45 sm:block">Latest additions from the studio feed</p>
      </div>

      <div className="rounded-[32px] border border-white/10 bg-white/[0.03] px-3 py-4 shadow-[0_24px_90px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:px-4">
        <div ref={rowRef} className="flex gap-4 overflow-x-auto pb-1 scrollbar-hide">
          {cards.map((item, index) =>
            item.__skeleton ? (
              <NewOnSkeleton key={item.id} index={index} />
            ) : (
              <Link
                href={item.anilist_id ? `/anime/info/${item.anilist_id}` : `/anime/info/a${item.aid}`}
                key={item.id || index}
                className="flex-none w-[280px] md:w-[320px]"
              >
                <div className="group relative aspect-video overflow-hidden rounded-[24px] border border-white/10 bg-[#18181b]">
                  {resolveArtwork(item) ? (
                    <Image
                      src={resolveArtwork(item)}
                      alt={item.name}
                      fill
                      sizes="(max-width: 768px) 280px, 320px"
                      loading="lazy"
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="h-full w-full bg-[#27272a]" />
                  )}

                  <div className="absolute inset-x-0 top-0 flex justify-end p-3">
                    <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                      <span className="h-2 w-2 rounded-full bg-red-400" />
                      {item.ep ? `Episode ${item.ep}` : "New Episode"}
                    </div>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent p-4">
                    <p className="truncate text-base font-semibold text-white">{item.name}</p>
                    <p className="truncate text-xs text-white/65">
                      {Array.isArray(item.genre) ? item.genre.slice(0, 2).join(" • ") : item.genre || ""}
                    </p>
                  </div>
                </div>
              </Link>
            )
          )}

          {!loading && data.length === 0 && (
            <div className="flex-none w-[280px] md:w-[320px]">
              <div className="flex min-h-[180px] items-center justify-center rounded-[24px] border border-dashed border-white/10 bg-white/[0.03] p-6 text-center">
                <p className="text-sm text-white/45">No fresh episodes are available right now.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
