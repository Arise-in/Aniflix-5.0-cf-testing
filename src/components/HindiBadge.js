import React from "react";

export default function HindiBadge({ className = "", label = "Hindi" }) {
  return (
    <span
      className={`absolute top-2 right-2 z-[20] rounded-full border border-white/15 bg-rose-600 px-2 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-white shadow-[0_12px_28px_rgba(225,29,72,0.4)] ${className}`.trim()}
    >
      {label}
    </span>
  );
}
