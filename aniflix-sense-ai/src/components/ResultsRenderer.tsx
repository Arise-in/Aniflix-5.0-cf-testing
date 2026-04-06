import React, { useState, useEffect } from 'react';
import AnimeCard from './AnimeCard';
import SceneMatchCard from './SceneMatchCard';
import RelationsCard from './RelationsCard';
import DubCard from './DubCard';
import { AnimeItem } from '@/context/AniflixContext';
import { AniListMedia } from '@/skills/anilistQuery';

interface ResultItem {
  anime: AnimeItem;
  anilistData?: AniListMedia | null;
  reason?: string;
  flavorText?: string;
}

interface SceneOtherMatch {
  anime?: AnimeItem;
  anilistData?: AniListMedia | null;
  episode?: number | null;
  similarity?: number;
}

interface SceneResult {
  anime?: AnimeItem;
  anilistData?: AniListMedia | null;
  episode?: number | null;
  timestamp?: string;
  similarity?: number;
  flavorText?: string;
  videoUrl?: string;
  otherMatches?: SceneOtherMatch[];
}

interface RelationItem {
  anilist_id: string | number;
  name: string;
  type: string;
  status?: string;
  year?: string;
  episodes?: number;
}

interface ResultsRendererProps {
  results?: ResultItem[];
  sceneResult?: SceneResult;
  relations?: RelationItem[];
  dubInfo?: { name: string; dubbed: boolean; sources: string[] };
}

const ResultsRenderer: React.FC<ResultsRendererProps> = ({ results, sceneResult, relations, dubInfo }) => {
  const [visibleCount, setVisibleCount] = useState(0);
  const items = results || [];

  useEffect(() => {
    if (sceneResult || relations || dubInfo) {
      setVisibleCount(1);
      return;
    }
    if (items.length === 0) return;

    setVisibleCount(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    items.forEach((_, i) => {
      timers.push(setTimeout(() => setVisibleCount(c => c + 1), 160 + i * 210));
    });
    return () => timers.forEach(clearTimeout);
  }, [items.length, sceneResult, relations, dubInfo]);

  if (dubInfo) {
    return (
      <div className="mt-3 card-enter">
        <DubCard name={dubInfo.name} dubbed={dubInfo.dubbed} sources={dubInfo.sources} />
      </div>
    );
  }

  if (relations && relations.length > 0) {
    return (
      <div className="mt-3 card-enter">
        <RelationsCard relations={relations} />
      </div>
    );
  }

  if (sceneResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className="card-enter">
          <SceneMatchCard
            anime={sceneResult.anime}
            anilistData={sceneResult.anilistData}
            episode={sceneResult.episode}
            timestamp={sceneResult.timestamp}
            similarity={sceneResult.similarity}
            flavorText={sceneResult.flavorText}
            videoUrl={sceneResult.videoUrl}
          />
        </div>
        {sceneResult.otherMatches && sceneResult.otherMatches.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground font-body mb-2 px-1">Could also be...</p>
            <div className="flex gap-3">
              {sceneResult.otherMatches.map((match, i) => (
                <div key={i} className="flex-1 card-enter" style={{ animationDelay: `${300 + i * 200}ms` }}>
                  <SceneMatchCard
                    anime={match.anime}
                    anilistData={match.anilistData}
                    episode={match.episode}
                    similarity={match.similarity}
                    isSecondary
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (items.length === 0) return null;

  if (items.length === 1) {
    return visibleCount >= 1 ? (
      <div className="mt-3 card-enter">
        <AnimeCard anime={items[0].anime} anilistData={items[0].anilistData} reason={items[0].reason} flavorText={items[0].flavorText} size="spotlight" />
      </div>
    ) : null;
  }

  if (items.length <= 3) {
    return (
      <div className="mt-3 flex flex-col sm:flex-row gap-3">
        {items.slice(0, visibleCount).map((item, i) => (
          <div key={i} className="flex-1 card-enter">
            <AnimeCard anime={item.anime} anilistData={item.anilistData} reason={item.reason} flavorText={item.flavorText} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      {items.slice(0, visibleCount).map((item, i) => (
        <div key={i} className="card-enter">
          <AnimeCard anime={item.anime} anilistData={item.anilistData} reason={item.reason} flavorText={item.flavorText} />
        </div>
      ))}
    </div>
  );
};

export default ResultsRenderer;
