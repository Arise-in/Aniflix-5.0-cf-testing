"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

// Module-level singleton to prevent re-fetching across remounts/hot-reloads
let globalAniflixData = null;
let isFetchingData = false;
let fetchPromise = null;

const AniflixContext = createContext({
  animeData: [],
  isLoading: true,
  error: null,
});

export const useAniflixData = () => useContext(AniflixContext);

export function AniflixProvider({ children }) {
  const [data, setData] = useState(globalAniflixData || []);
  const [isLoading, setIsLoading] = useState(!globalAniflixData);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (globalAniflixData) {
      if (data.length === 0) setData(globalAniflixData);
      setIsLoading(false);
      return;
    }

    if (isFetchingData && fetchPromise) {
      fetchPromise
        .then(() => {
          setData(globalAniflixData);
          setIsLoading(false);
        })
        .catch((e) => setError(e));
      return;
    }

    isFetchingData = true;
    fetchPromise = fetch(
      "https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt",
    )
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch ADATA");
        return res.text();
      })
      .then((text) => {
        try {
          const parsed = JSON.parse(text);
          globalAniflixData = parsed;
          setData(parsed);
          setError(null);
        } catch (err) {
          throw new Error("Failed to parse ADATA JSON");
        }
      })
      .catch((err) => {
        console.error("AniflixContext Error:", err);
        setError(err.message);
      })
      .finally(() => {
        isFetchingData = false;
        setIsLoading(false);
      });
  }, [data.length]);

  return (
    <AniflixContext.Provider value={{ animeData: data, isLoading, error }}>
      {children}
    </AniflixContext.Provider>
  );
}
