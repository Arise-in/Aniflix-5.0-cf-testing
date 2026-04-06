import React from 'react';
import { AnimeItem } from '@/context/AniflixContext';
import { AniListMedia } from '@/skills/anilistQuery';

interface SceneMatchCardProps {
  anime?: AnimeItem;
  anilistData?: AniListMedia | null;
  episode?: number | null;
  timestamp?: string;
  similarity?: number;
  flavorText?: string;
  videoUrl?: string;
  isSecondary?: boolean;
}

const SceneMatchCard: React.FC<SceneMatchCardProps> = ({
  anime,
  anilistData,
  episode,
  timestamp,
  similarity,
  flavorText,
  videoUrl,
  isSecondary,
}) => {
  const title = anilistData?.title?.english || anilistData?.title?.romaji || anime?.name || 'Unknown';
  const image = anilistData?.coverImage?.large || anilistData?.coverImage?.medium || '';
  const genres = anilistData?.genres || [];
  const score = anilistData?.averageScore ? (anilistData.averageScore / 10).toFixed(1) : '';
  const anilistId = anilistData?.id || anime?.anilist_id;
  const watchUrl = anilistId ? `https://aniflix.uno/anime/info/${anilistId}` : '';

  if (isSecondary) {
    return (
      <div className="glass overflow-hidden flex gap-3 p-3" style={{ borderRadius: '12px' }}>
        {image && (
          <img src={image} alt={title} className="w-[60px] object-cover flex-shrink-0" style={{ aspectRatio: '2/3', borderRadius: '6px' }} loading="lazy" />
        )}
        <div className="flex flex-col justify-center flex-1 min-w-0">
          <h4 className="font-display font-bold text-foreground text-sm leading-tight mb-1">{title}</h4>
          <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
            {episode && <span>Ep {episode}</span>}
            {similarity !== undefined && (
              <span className="glass-red text-primary px-1.5 py-0.5 rounded-full text-[10px]">
                {Math.round(similarity * 100)}%
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="glass overflow-hidden" style={{ borderRadius: '14px' }}>
      {videoUrl && (
        <video
          src={videoUrl}
          autoPlay
          muted
          loop
          playsInline
          className="w-full"
          style={{ borderRadius: '14px 14px 0 0', maxHeight: '200px', objectFit: 'cover' }}
        />
      )}
      <div className="flex gap-4 p-4">
        {image && !videoUrl && (
          <img src={image} alt={title} className="w-[112px] object-cover flex-shrink-0" style={{ aspectRatio: '2/3', borderRadius: '8px', boxShadow: '0 6px 24px rgba(0,0,0,0.6)' }} loading="lazy" />
        )}
        <div className="flex flex-col justify-between py-0.5 flex-1">
          <div>
            <h3 className="font-display font-bold text-foreground text-xl leading-tight mb-1">{title}</h3>
            {flavorText && (
              <p className="text-primary text-xs font-body italic mb-2">{flavorText}</p>
            )}
            <div className="flex flex-wrap gap-2 mb-3 text-xs text-muted-foreground">
              {episode && <span className="glass-red text-primary px-2 py-0.5 rounded-full">Episode {episode}</span>}
              {timestamp && <span className="glass px-2 py-0.5 rounded-full">@ {timestamp}</span>}
              {similarity !== undefined && (
                <span className="glass-red text-primary px-2 py-0.5 rounded-full font-medium">{Math.round(similarity * 100)}% match</span>
              )}
            </div>
            {genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {genres.slice(0, 3).map((g, i) => (
                  <span key={i} className="glass-red text-[11px] px-2.5 py-[3px] rounded-full" style={{ color: 'rgba(255,255,255,0.65)' }}>{g}</span>
                ))}
              </div>
            )}
            {score && <span className="score-badge px-2 py-0.5 rounded-full text-[11px] font-medium">★ {score}</span>}
          </div>
          {watchUrl && (
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 self-end inline-flex items-center justify-center bg-primary text-primary-foreground text-[13px] font-medium px-4 py-1.5 hover:brightness-110 transition-all w-fit"
              style={{ borderRadius: '8px' }}
            >
              Watch
            </a>
          )}
        </div>
      </div>
    </div>
  );
};

export default SceneMatchCard;
