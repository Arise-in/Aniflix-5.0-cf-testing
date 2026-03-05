"use client";

import React from "react";
import { AppProgressBar as ProgressBar } from "next-nprogress-bar";
import "react-loading-skeleton/dist/skeleton.css";
import { SkeletonTheme } from "react-loading-skeleton";
import { useThemeStore } from "@/utils/themeStore";

const THEME_COLORS: Record<string, string> = {
  default: "#a13ffb",
  gojo: "#00bfff",
  sukuna: "#ff0000",
  zenitsu: "#ffd700",
  rose: "#f43f5e",
  solo: "#3b82f6",
  emerald: "#10b981",
  ichigo: "#f97316",
  minimal: "#ffffff",
};

export default function Providers({ children }: { children: React.ReactNode }) {
  const { theme } = useThemeStore();
  const color = THEME_COLORS[theme] ?? THEME_COLORS.default;

  return (
    <SkeletonTheme baseColor="#18181b" highlightColor="#1e1e24" borderRadius={"0.5rem"}>
      {children}
      <ProgressBar
        height="3px"
        color={color}
        options={{ showSpinner: false }}
        shallowRouting
      />
    </SkeletonTheme>
  );
}
