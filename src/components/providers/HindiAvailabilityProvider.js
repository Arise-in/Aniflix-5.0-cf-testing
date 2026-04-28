"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { buildHindiIdSet, buildHindiLookupFromDataset, lookupHasHindi } from "@/lib/hindiAvailability";
import { getAniflixDataClient } from "@/utils/aniflixFetcher";

const EMPTY_LOOKUP = buildHindiLookupFromDataset([]);

const HindiAvailabilityContext = createContext({
  ready: false,
  lookup: EMPTY_LOOKUP,
});

export function HindiAvailabilityProvider({ children }) {
  const [lookup, setLookup] = useState(EMPTY_LOOKUP);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadLookup() {
      try {
        const data = await getAniflixDataClient();
        if (!active) return;
        setLookup(buildHindiLookupFromDataset(data));
      } catch (error) {
        console.error("Failed to load Hindi availability data:", error);
      } finally {
        if (active) {
          setReady(true);
        }
      }
    }

    loadLookup();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(() => ({ ready, lookup }), [lookup, ready]);

  return (
    <HindiAvailabilityContext.Provider value={value}>
      {children}
    </HindiAvailabilityContext.Provider>
  );
}

export function useHindiLookup() {
  return useContext(HindiAvailabilityContext);
}

export function useHindiIdSet(entries = [], seedIds = []) {
  const { lookup } = useHindiLookup();
  return useMemo(
    () => buildHindiIdSet(entries, lookup, seedIds),
    [entries, lookup, seedIds],
  );
}

export function useIsHindiAnime(entry, fallback = false) {
  const { lookup } = useHindiLookup();
  return useMemo(
    () => Boolean(fallback) || lookupHasHindi(lookup, entry || {}),
    [entry, fallback, lookup],
  );
}
