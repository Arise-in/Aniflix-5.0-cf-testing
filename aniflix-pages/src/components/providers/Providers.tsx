"use client";

import React from "react";
import "react-loading-skeleton/dist/skeleton.css";
import { SkeletonTheme } from "react-loading-skeleton";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SkeletonTheme baseColor="#18181b" highlightColor="#1e1e24" borderRadius={"0.5rem"}>
      {children}
    </SkeletonTheme>
  );
}
