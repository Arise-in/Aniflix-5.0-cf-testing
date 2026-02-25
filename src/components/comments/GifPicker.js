"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";

const GIPHY_KEY = process.env.NEXT_PUBLIC_GIPHY_API_KEY;
const LIMIT = 24;

export default function GifPicker({ onSelect, onClose }) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const debounceRef = useRef(null);
  const loaderRef = useRef(null);
  const containerRef = useRef(null);

  const fetchGifs = useCallback(async (searchQuery, newOffset = 0, append = false) => {
    setLoading(true);
    try {
      const endpoint = searchQuery.trim()
        ? `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(searchQuery)}&limit=${LIMIT}&offset=${newOffset}&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_KEY}&limit=${LIMIT}&offset=${newOffset}&rating=pg-13`;

      const res = await fetch(endpoint);
      const data = await res.json();
      const results = data.data || [];

      setGifs(prev => append ? [...prev, ...results] : results);
      setHasMore(results.length === LIMIT);
      setOffset(newOffset + LIMIT);
    } catch (e) {
      console.error("Giphy fetch error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load — trending
  useEffect(() => {
    fetchGifs("", 0, false);
  }, [fetchGifs]);

  // Debounced search
  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setOffset(0);
      fetchGifs(query, 0, false);
    }, 400);
    return () => clearTimeout(debounceRef.current);
  }, [query, fetchGifs]);

  // Infinite scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore && !loading) {
          fetchGifs(query, offset, true);
        }
      },
      { threshold: 0.1 }
    );
    const el = loaderRef.current;
    if (el) observer.observe(el);
    return () => { if (el) observer.unobserve(el); };
  }, [hasMore, loading, offset, query, fetchGifs]);

  // Close on backdrop click
  const handleBackdrop = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center"
      style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
      onClick={handleBackdrop}
    >
      <div
        className="w-full sm:w-[420px] rounded-t-2xl sm:rounded-2xl flex flex-col"
        style={{
          background: "rgba(18,18,24,0.85)",
          backdropFilter: "blur(24px)",
          WebkitBackdropFilter: "blur(24px)",
          border: "1px solid rgba(255,255,255,0.08)",
          boxShadow: "0 8px 48px rgba(0,0,0,0.7)",
          maxHeight: "75vh",
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <span className="text-white font-semibold text-sm">GIFs</span>
          <button
            onClick={onClose}
            className="text-white/50 hover:text-white transition-colors text-lg leading-none"
          >
            ✕
          </button>
        </div>

        {/* Search */}
        <div className="px-3 pb-2">
          <div
            className="flex items-center gap-2 rounded-lg px-3 py-2"
            style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/40 shrink-0">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
            <input
              autoFocus
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search GIFs..."
              className="bg-transparent outline-none text-white text-sm placeholder-white/30 w-full"
            />
            {query && (
              <button onClick={() => setQuery("")} className="text-white/30 hover:text-white/70 text-xs">✕</button>
            )}
          </div>
        </div>

        {/* Grid */}
        <div
          ref={containerRef}
          className="overflow-y-auto px-3 pb-3"
          style={{ flex: 1 }}
        >
          {gifs.length === 0 && !loading && (
            <p className="text-white/30 text-xs text-center py-8">No GIFs found</p>
          )}

          <div className="columns-3 gap-1.5 space-y-1.5">
            {gifs.map((gif) => {
              const preview = gif.images?.fixed_width_small?.url || gif.images?.fixed_width?.url;
              const original = gif.images?.fixed_width?.url;
              return (
                <div
                  key={gif.id}
                  className="break-inside-avoid cursor-pointer rounded-lg overflow-hidden group relative"
                  onClick={() => onSelect({ id: gif.id, url: original, preview })}
                >
                    <Image
                      src={preview}
                      alt={gif.title || 'GIF'}
                      width={200}
                      height={150}
                      unoptimized
                      className="w-full h-auto block group-hover:scale-105 transition-transform duration-200"
                    />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors rounded-lg" />
                </div>
              );
            })}
          </div>

          {/* Infinite scroll sentinel */}
          <div ref={loaderRef} className="h-4" />

          {loading && (
            <div className="flex justify-center py-4">
              <div className="w-5 h-5 border-2 border-white/20 border-t-white/70 rounded-full animate-spin" />
            </div>
          )}

          {/* Giphy attribution (required by Giphy ToS) */}
          <div className="flex justify-center pt-2 pb-1">
            <span className="text-[10px] text-white/25 font-semibold tracking-wide">Powered by GIPHY</span>
          </div>
        </div>
      </div>
    </div>
  );
}
