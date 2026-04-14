"use client";

import { Title, useMediaStore } from "@vidstack/react";
import { useSettings } from "@/lib/store";
import { useStore } from "zustand";

export function Titleb() {
  const settings = useStore(useSettings, (state) => state.settings);
  const { duration } = useMediaStore();
  const isTimeAvailable = duration > 0 && !isNaN(duration);

  const toggleAmbilight = () => {
    useSettings.setState({
      settings: {
        ...useSettings.getState().settings,
        ambilight: !settings?.ambilight,
      },
    });
  };

  // If time is not available, the TimeGroup already shows the title + VU animation
  // We hide this one to avoid duplication in the controls bar
  if (!isTimeAvailable) return <div className="flex-1" />;

  return (
    <div className="flex items-center flex-1 overflow-hidden">
      <span className="inline-block overflow-hidden text-ellipsis whitespace-nowrap px-2 text-sm font-medium text-white/70">
        <span className="mr-1">•</span>
        <Title />
      </span>
    </div>
  );
}
