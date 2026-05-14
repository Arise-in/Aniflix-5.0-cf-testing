'use client';
import React, { useEffect, useState } from 'react';
import { BRAND_ICON_SRC } from '@/lib/themeBrand';
import DOMPurify from 'isomorphic-dompurify';

// ✅ Start fetching immediately when the module is first imported
// This runs before any component mounts, so by the time React renders,
// the SVG is already in-flight or fully cached
let _svgCache = '';
let _svgPromise = null;

if (typeof window !== 'undefined') {
  _svgPromise = fetch(BRAND_ICON_SRC)
    .then((r) => r.text())
    .then((text) => {
      // Pre-sanitize the text before caching it
      const cleanSvg = (DOMPurify && DOMPurify.sanitize) ? DOMPurify.sanitize(text) : text;
      _svgCache = cleanSvg;
      return cleanSvg;
    })
    .catch(() => {});
}

function useInlineSvg() {
  const [svg, setSvg] = useState(_svgCache); // ✅ sync read — instant if already cached

  useEffect(() => {
    if (_svgCache) {
      setSvg(_svgCache); // already done, sync update
      return;
    }
    if (_svgPromise) {
      // Still in-flight — wait for the existing promise, don't re-fetch
      _svgPromise.then((cleanSvg) => setSvg(cleanSvg || _svgCache));
    }
  }, []);

  return svg;
}

export default function BrandBufferLoader({
  label = "Loading",
  mode = "page",
}) {
  const isOverlay = mode === "overlay";
  const svgMarkup = useInlineSvg();

  return (
    <div
      className={`${
        isOverlay
          ? "pointer-events-none fixed inset-0 z-[99998] flex items-center justify-center px-6"
          : "flex w-full items-center justify-center bg-black px-6"
      }`}
      style={{
        minHeight: isOverlay ? undefined : "calc(100vh - 70px)",
        backgroundImage: isOverlay
          ? "none"
          : "linear-gradient(180deg, rgba(10,10,12,0.98), rgba(0,0,0,1))",
      }}
    >
      <div
        className={`flex w-full flex-col items-center gap-7 ${
          isOverlay
            ? "max-w-[184px] rounded-[28px] bg-black/55 px-7 py-6 backdrop-blur-2xl shadow-[0_22px_60px_rgba(0,0,0,0.42)]"
            : "max-w-[240px]"
        }`}
      >
        <div className="brand-buffer-logo-wrap">
          {svgMarkup ? (
            <div
              className="brand-buffer-logo"
              suppressHydrationWarning
              dangerouslySetInnerHTML={{ __html: typeof window !== 'undefined' ? svgMarkup : '' }}
            />
          ) : (
            <div className="brand-buffer-logo brand-buffer-logo--placeholder" />
          )}
        </div>

        <div
          className="brand-buffer-track"
          role="progressbar"
          aria-label={label}
          aria-valuetext={label}
        >
          <span className="brand-buffer-runner" />
        </div>
      </div>

      <style>{`
        .brand-buffer-logo-wrap {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 76px;
          animation: brand-buffer-breathe 1.6s ease-in-out infinite;
        }

        .brand-buffer-logo {
          width: min(44vw, 132px);
          height: auto;
          user-select: none;
          filter: drop-shadow(0 14px 28px rgba(0, 0, 0, 0.32))
                  drop-shadow(0 0 26px rgba(239, 68, 68, 0.22));
        }

        .brand-buffer-logo svg {
          width: 100%;
          height: auto;
          display: block;
        }

        .brand-buffer-logo--placeholder {
          width: min(44vw, 132px);
          height: 60px;
        }

        .brand-buffer-track {
          position: relative;
          width: min(58vw, 216px);
          height: 5px;
          overflow: hidden;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.12);
          box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.1);
        }

        .brand-buffer-runner {
          position: absolute;
          top: 0;
          bottom: 0;
          left: -40%;
          width: 40%;
          border-radius: inherit;
          background: linear-gradient(
            90deg,
            rgba(239, 68, 68, 0),
            rgba(239, 68, 68, 0.35),
            rgba(255, 30, 30, 1),
            rgba(239, 68, 68, 0.35),
            rgba(239, 68, 68, 0)
          );
          box-shadow: 0 0 18px rgba(239, 68, 68, 0.55);
          animation: brand-buffer-sweep 1.4s ease-in-out infinite;
          will-change: transform;
        }

        @keyframes brand-buffer-sweep {
          0%   { transform: translateX(0%); }
          50%  { transform: translateX(350%); }
          100% { transform: translateX(0%); }
        }

        @keyframes brand-buffer-breathe {
          0%, 100% { opacity: 0.86; transform: scale(0.985); }
          50%       { opacity: 1;    transform: scale(1); }
        }

        @media (prefers-reduced-motion: reduce) {
          .brand-buffer-logo-wrap,
          .brand-buffer-runner { animation: none; }
          .brand-buffer-runner {
            width: 32%;
            transform: translateX(108%);
          }
        }
      `}</style>
    </div>
  );
}
