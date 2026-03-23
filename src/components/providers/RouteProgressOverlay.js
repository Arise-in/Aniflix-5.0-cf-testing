"use client";

import { useEffect, useState } from "react";
import BrandBufferLoader from "@/components/BrandBufferLoader";

function hasActiveProgressBar() {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector("#nprogress"));
}

export default function RouteProgressOverlay() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    let frame = null;
    const sync = () => {
      frame = null;
      setVisible(hasActiveProgressBar());
    };
    const queueSync = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(sync);
    };

    queueSync();

    const observer = new MutationObserver(queueSync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class"],
    });

    return () => {
      observer.disconnect();
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, []);

  if (!visible) return null;
  return <BrandBufferLoader label="Loading page" mode="overlay" />;
}
