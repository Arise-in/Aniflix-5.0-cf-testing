"use client";

import React, { useEffect, useState } from "react";
import { useSettings } from "@/lib/store";
import { useStore } from "zustand";
import JwAmbientCanvas from "../../JwAmbientCanvas";

export function VisualEngine({
  pR,
  vU,
  source,
  currentTime,
  paused,
}: {
  pR?: React.RefObject<any>;
  vU?: string | null;
  source?: string | null;
  currentTime?: number | null;
  paused?: boolean | null;
}) {
  const settings = useStore(useSettings, (state) => state.settings);
  const [ambientState, setAmbientState] = useState({
    source: vU || source || null,
    currentTime: 0,
    paused: true,
  });

  useEffect(() => {
    if (!settings?.ambilight) {
      setAmbientState({
        source: null,
        currentTime: 0,
        paused: true,
      });
      return undefined;
    }

    const sync = () => {
      const playerRoot = pR?.current?.el || pR?.current || null;
      const media =
        playerRoot?.querySelector?.("video:not([data-jw-ambient-video='true'])") ||
        playerRoot?.querySelector?.(".vds-video") ||
        (playerRoot instanceof HTMLIFrameElement
          ? playerRoot.contentDocument?.querySelector("video") ||
            playerRoot.contentDocument?.querySelector(".jw-video")
          : null) ||
        null;

      const nextSource =
        vU ||
        source ||
        media?.currentSrc ||
        media?.src ||
        null;
      const nextTime =
        typeof currentTime === "number" && Number.isFinite(currentTime)
          ? currentTime
          : Number(media?.currentTime) || 0;
      const nextPaused =
        typeof paused === "boolean"
          ? paused
          : media
            ? media.paused !== false
            : true;

      setAmbientState((current) => {
        if (
          current.source === nextSource &&
          Math.abs((current.currentTime || 0) - nextTime) < 0.04 &&
          current.paused === nextPaused
        ) {
          return current;
        }

        return {
          source: nextSource,
          currentTime: nextTime,
          paused: nextPaused,
        };
      });
    };

    sync();
    const intervalId = window.setInterval(sync, paused ? 160 : 96);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [currentTime, paused, pR, settings?.ambilight, source, vU]);

  if (!settings?.ambilight) return null;

  return (
    <JwAmbientCanvas
      enabled={Boolean(settings?.ambilight)}
      source={ambientState.source as any}
      currentTime={ambientState.currentTime}
      paused={ambientState.paused}
      anchorRef={pR}
      className="pointer-events-none z-0 blur-[64px] saturate-[1.28] brightness-[1.08] opacity-0 transition-opacity duration-1000 ease-in-out"
      readyClassName="opacity-[0.36] md:opacity-[0.44]"
      inactiveClassName="opacity-0"
    />
  );
}
