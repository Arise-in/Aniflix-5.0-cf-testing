"use client";
import PlayerSkeleton from "./PlayerSkeleton";

/**
 * WatchSkeleton
 * 
 * Reuses the layout of the watch page to provide an immediate shell.
 * Includes navbar-offset, player area, metadata area, and sidebar.
 */
export default function WatchSkeleton() {
    return <PlayerSkeleton />;
}
