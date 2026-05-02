import React from "react";
import dynamic from "next/dynamic";
import { AniflixProvider } from "@/lib/ai/context/AniflixContext";

export const runtime = "edge";

const AIPage = dynamic(() => import("@/components/ai/AIPage"), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-[#0a0a0d] flex items-center justify-center">
      <div className="w-12 h-12 border-4 border-white/5 border-t-white/40 rounded-full animate-spin" />
    </div>
  )
});

export const metadata = {
  title: "Aniflix Sense",
  description: "Your intelligent anime companion with scene search, genre discovery, and deep metadata matching.",
};

export default function Page() {
  return (
    <AniflixProvider>
      <AIPage />
    </AniflixProvider>
  );
}
