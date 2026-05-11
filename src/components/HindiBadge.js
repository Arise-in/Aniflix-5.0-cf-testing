import React from "react";

export default function HindiBadge({ className = "", label = "Hindi", variant = "solid" }) {
  const baseClass =
    variant === "glass"
      ? "absolute bottom-2 right-2 z-[20] rounded border border-rose-400/30 bg-rose-950/60 backdrop-blur-md px-2 py-1 text-[11px] font-bold uppercase tracking-widest text-rose-50 /90 shadow-xl"
      : "absolute bottom-2 right-2 z-[20] rounded bg-rose-700 px-2.5 py-1.5 text-[12px] font-bold uppercase tracking-widest text-white shadow-md";
  return (
    <span
      className={`${baseClass} ${className}`.trim()}
    >
      {label}
    </span>
  );
}
