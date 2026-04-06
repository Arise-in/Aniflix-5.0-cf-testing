import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';

export interface AnimeItem {
  aid?: string;
  name?: string;
  jname?: string;
  poster?: string;
  banner?: string;
  genre?: string;
  type?: string;
  status?: string;
  synopsis?: string;
  mal_id?: string;
  anilist_id?: string;
  sanime?: string;
  ranime?: string;
  imdb_rating?: string;
  studio?: string;
  total_episodes?: string;
  pg_rating?: string;
  // enriched fields from AniList
  score?: number;
  coverImage?: string;
  popularity?: number;
  reason?: string;
  [key: string]: any;
}

interface AniflixContextType {
  catalog: AnimeItem[];
  loading: boolean;
  error: string | null;
}

const AniflixContext = createContext<AniflixContextType>({ catalog: [], loading: true, error: null });

export const useAniflix = () => useContext(AniflixContext);

export const AniflixProvider = ({ children }: { children: ReactNode }) => {
  const [catalog, setCatalog] = useState<AnimeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await fetch('https://raw.githubusercontent.com/OtakuFlix/ADATA/refs/heads/main/anime_data.txt');
        const text = await res.text();
        const data = JSON.parse(text);
        setCatalog(Array.isArray(data) ? data : []);
      } catch (e) {
        console.error('Failed to load Aniflix data:', e);
        setError('Failed to load anime catalog');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  return (
    <AniflixContext.Provider value={{ catalog, loading, error }}>
      {children}
    </AniflixContext.Provider>
  );
};
