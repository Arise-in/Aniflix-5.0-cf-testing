import React from "react";
import AIPage from "@/components/ai/AIPage";
import { AniflixProvider } from "@/lib/ai/context/AniflixContext";

export const runtime = "edge";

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
