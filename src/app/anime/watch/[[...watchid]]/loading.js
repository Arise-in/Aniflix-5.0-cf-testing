import React from "react";
import PlayerSkeleton from "@/components/videoplayer/PlayerSkeleton";
import Navbar from "@/components/navbar/Navbar";

export default function Loading() {
  return (
    <>
      <Navbar />
      <PlayerSkeleton />
    </>
  );
}
