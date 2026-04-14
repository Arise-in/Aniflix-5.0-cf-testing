"use client";

import { useEffect, useRef, useState } from "react";

export default function DeferredSection({
  children,
  fallback = null,
  rootMargin = "240px 0px",
  className = "",
  forceMount = false,
}) {
  const hostRef = useRef(null);
  const [shouldMount, setShouldMount] = useState(forceMount);

  useEffect(() => {
    if (forceMount || shouldMount || typeof window === "undefined") return undefined;

    const node = hostRef.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        setShouldMount(true);
        observer.disconnect();
      },
      { root: null, rootMargin, threshold: 0.01 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [forceMount, rootMargin, shouldMount]);

  return (
    <div ref={hostRef} className={className}>
      {shouldMount ? children : fallback}
    </div>
  );
}
