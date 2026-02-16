"use client";

import { Title } from "@vidstack/react";
import { useSettings } from "@/lib/store";
import { useStore } from "zustand";

export function Titleb() {
  const settings = useStore(useSettings, (state) => state.settings);

  const toggleAmbilight = () => {
    useSettings.setState({
      settings: {
        ...useSettings.getState().settings,
        ambilight: !settings?.ambilight,
      },
    });
  };

  return (
    <div className="flex items-center flex-1 overflow-hidden">
      <span className="inline-block overflow-hidden text-ellipsis whitespace-nowrap px-2 text-sm font-medium text-white/70">
        <span className="mr-1">•</span>
        <Title />
      </span>
    </div>
  );
}
