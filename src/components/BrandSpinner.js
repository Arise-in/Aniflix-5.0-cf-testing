import React from "react";
import Image from "next/image";
import { BRAND_TILE_ICON_SRC } from "@/lib/themeBrand";

export default function BrandSpinner({
  size = 24,
  className = "",
  label = "Loading",
}) {
  const dimension = Number(size) || 24;

  return (
    <span
      className={`brand-spinner-shell ${className}`.trim()}
      role="status"
      aria-label={label}
      style={{
        width: dimension,
        height: dimension,
        minWidth: dimension,
        minHeight: dimension,
      }}
    >
      <span className="brand-spinner-ring" />
      <Image
        src={BRAND_TILE_ICON_SRC}
        alt=""
        aria-hidden="true"
        draggable="false"
        width={dimension}
        height={dimension}
        unoptimized
        className="brand-spinner-mark"
      />

      <style jsx>{`
        .brand-spinner-shell {
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 999px;
          isolation: isolate;
        }

        .brand-spinner-ring {
          position: absolute;
          inset: -14%;
          border-radius: inherit;
          background: conic-gradient(
            from 90deg,
            rgba(var(--primary-color, 239 68 68), 0.04) 0deg,
            rgba(var(--primary-color, 239 68 68), 0.22) 110deg,
            rgba(var(--primary-color, 239 68 68), 0.95) 250deg,
            rgba(var(--primary-color, 239 68 68), 0.05) 360deg
          );
          -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 0);
          mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 0);
          animation: brand-spinner-rotate 0.92s linear infinite;
          filter: drop-shadow(0 0 14px rgba(var(--primary-color, 239 68 68), 0.22));
        }

        .brand-spinner-mark {
          width: 62%;
          height: 62%;
          object-fit: contain;
          user-select: none;
          filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.28));
          animation: brand-spinner-breathe 1.15s ease-in-out infinite;
        }

        @keyframes brand-spinner-rotate {
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes brand-spinner-breathe {
          0%,
          100% {
            transform: scale(0.94);
            opacity: 0.88;
          }
          50% {
            transform: scale(1);
            opacity: 1;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .brand-spinner-ring,
          .brand-spinner-mark {
            animation: none;
          }
        }
      `}</style>
    </span>
  );
}
