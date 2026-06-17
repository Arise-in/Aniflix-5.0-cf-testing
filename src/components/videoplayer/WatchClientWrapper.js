"use client";

import React, { useState, useEffect } from "react";
import BrandBufferLoader from "@/components/BrandBufferLoader";

export default function WatchClientWrapper({ children }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    let openedCount = 0;
    const maxPopups = 1;
    const adUrl = "https://omg10.com/4/10824330";

    const handleGlobalClick = () => {
      if (openedCount < maxPopups) {
        window.open(adUrl, "_blank");
        openedCount++;
      }
      if (openedCount >= maxPopups) {
        document.removeEventListener("click", handleGlobalClick, true);
      }
    };

    document.addEventListener("click", handleGlobalClick, true);
    return () => {
      document.removeEventListener("click", handleGlobalClick, true);
    };
  }, []);

  if (!mounted) {
    return <BrandBufferLoader label="Loading watch page" />;
  }

  return <>{children}</>;
}
