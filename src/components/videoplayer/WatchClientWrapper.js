"use client";

import React, { useState, useEffect } from "react";
import BrandBufferLoader from "@/components/BrandBufferLoader";

export default function WatchClientWrapper({ children }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <BrandBufferLoader label="Loading watch page" />;
  }

  return <>{children}</>;
}
