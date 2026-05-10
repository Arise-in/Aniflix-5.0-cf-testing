import React from "react";

export default function HindiBadge({ className = "", label = "Hindi", variant = "solid" }) {
  const baseClass =
    variant === "glass"
      ? "absolute top-2 right-2 z-[20] rounded-full border border-rose-200/25 bg-rose-500/[0.18] px-2 py-[3px] text-[9px] font-black uppercase tracking-[0.14em] text-white shadow-[0_10px_26px_rgba(225,29,72,0.22)] backdrop-blur-md"
      : "absolute top-2 right-2 z-[20] rounded-full border border-white/15 bg-rose-600 px-2 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-white shadow-[0_12px_28px_rgba(225,29,72,0.4)]";

  return (
    <span
      className={`${baseClass} ${className}`.trim()}
    >
      {label}
    </span>
  );
}
