import React from "react";
import Navbarcomponent from "@/components/navbar/Navbar";
import AIConsole from "@/components/ai/AIConsole";

export const runtime = "edge";

export const metadata = {
  title: "Aniflix AI",
  description:
    "An anime concierge that blends AniList discovery, Aniflix availability, and scene search in one place.",
};

export default function AIPage() {
  return (
    <div>
      <Navbarcomponent home={false} />
      <AIConsole />
    </div>
  );
}
