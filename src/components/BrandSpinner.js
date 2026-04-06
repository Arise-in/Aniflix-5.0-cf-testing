import React from "react";
import Image from "next/image";
import { BRAND_ICON_SRC } from "@/lib/themeBrand";

function toRgbTriplet(color) {
  const value = String(color || "").trim();
  if (!value) return "239 68 68";

  const rgbMatch = value.match(/^rgba?\(([^)]+)\)$/i);
  if (rgbMatch) {
    const parts = rgbMatch[1]
      .split(",")
      .slice(0, 3)
      .map((part) => Number.parseInt(part.trim(), 10))
      .filter((part) => Number.isFinite(part));
    if (parts.length === 3) return parts.join(" ");
  }

  const normalized = value.replace("#", "");
  if (/^[0-9a-f]{3}$/i.test(normalized)) {
    const [r, g, b] = normalized.split("").map((char) => Number.parseInt(char + char, 16));
    return `${r} ${g} ${b}`;
  }
  if (/^[0-9a-f]{6}$/i.test(normalized)) {
    const r = Number.parseInt(normalized.slice(0, 2), 16);
    const g = Number.parseInt(normalized.slice(2, 4), 16);
    const b = Number.parseInt(normalized.slice(4, 6), 16);
    return `${r} ${g} ${b}`;
  }

  return "239 68 68";
}

export default function BrandSpinner({
  size = 24,
  className = "",
  label = "Loading",
  accentColor = "#ef4444",
  logoScale = 0.32,
  ringWidth = 2,
  animateLogo = true,
}) {
  const dimension = Number(size) || 24;
  const clampedLogoScale = Math.min(Math.max(Number(logoScale) || 0.32, 0.1), 0.9);
  const safeRingWidth = Math.max(Number(ringWidth) || 2, 1.5);
  const accentRgb = toRgbTriplet(accentColor);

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
        "--brand-spinner-rgb": accentRgb,
        "--brand-spinner-color": accentColor,
        "--brand-spinner-logo-scale": `${clampedLogoScale * 100}%`,
        "--brand-spinner-ring-width": `${safeRingWidth}px`,
      }}
    >
      <svg
        className="brand-spinner-svg"
        viewBox="0 0 50 50"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          className="brand-spinner-path"
          cx="25"
          cy="25"
          r="24"
          fill="none"
          strokeWidth="1.5"
          stroke="var(--brand-spinner-color)"
          strokeLinecap="round"
        />
      </svg>
      <Image
        src={BRAND_ICON_SRC}
        alt=""
        aria-hidden="true"
        draggable="false"
        width={dimension}
        height={dimension}
        unoptimized
        className={`brand-spinner-mark ${animateLogo ? "brand-spinner-mark-animated" : ""}`.trim()}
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

        .brand-spinner-svg {
          position: absolute;
          inset: -15%;
          width: 130%;
          height: 130%;
          animation: brand-spinner-rotate 2s linear infinite;
        }

        .brand-spinner-path {
          stroke-dasharray: 1, 200;
          stroke-dashoffset: 0;
          animation: brand-spinner-dash 1.5s ease-in-out infinite;
        }

        .brand-spinner-mark {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: var(--brand-spinner-logo-scale, 25%) !important;
          height: var(--brand-spinner-logo-scale, 25%) !important;
          max-width: 100% !important;
          max-height: 100% !important;
          object-fit: contain;
          user-select: none;
          z-index: 10;
        }

        .brand-spinner-mark-animated {
          animation: brand-spinner-breathe 1.2s ease-in-out infinite;
        }

        @keyframes brand-spinner-rotate {
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes brand-spinner-dash {
          0% {
            stroke-dasharray: 1, 200;
            stroke-dashoffset: 0;
          }
          50% {
            stroke-dasharray: 100, 200;
            stroke-dashoffset: -30;
          }
          100% {
            stroke-dasharray: 100, 200;
            stroke-dashoffset: -148;
          }
        }

        @keyframes brand-spinner-breathe {
          0%,
          100% {
            transform: translate(-50%, -50%) scale(0.9);
          }
          50% {
            transform: translate(-50%, -50%) scale(1);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .brand-spinner-ring,
          .brand-spinner-mark-animated {
            animation: none;
          }
        }
      `}</style>
    </span>
  );
}
