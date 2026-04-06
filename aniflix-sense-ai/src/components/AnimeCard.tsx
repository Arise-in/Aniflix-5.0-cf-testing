import React, { useState } from 'react';
import { AnimeItem } from '@/context/AniflixContext';
import { AniListMedia } from '@/skills/anilistQuery';

interface AnimeCardProps {
  anime: AnimeItem;
  anilistData?: AniListMedia | null;
  reason?: string;
  flavorText?: string;
  size?: 'normal' | 'spotlight';
}

const AnimeCard: React.FC<AnimeCardProps> = ({ anime, anilistData, reason, flavorText, size = 'normal' }) => {
  const [imgError, setImgError] = useState(false);

  const title = anilistData?.title?.english || anilistData?.title?.romaji || anime.name || 'Unknown';
  const posterUrls = (anime.poster || '').split(',').map(s => s.trim()).filter(Boolean);
  const primaryImage = !imgError && posterUrls[0] ? posterUrls[0] : (anilistData?.coverImage?.large || anilistData?.coverImage?.medium || '');
  const genres = anilistData?.genres || (anime.genre?.split(',').map(s => s.trim()) || []);
  const score = anilistData?.averageScore ? (anilistData.averageScore / 10).toFixed(1) : anime.imdb_rating || '';
  const studio = anilistData?.studios?.nodes?.[0]?.name || anime.studio || '';
  const anilistId = anilistData?.id || anime.anilist_id;
  const watchUrl = anilistId ? `https://aniflix.uno/anime/info/${anilistId}` : '';
  const isSpotlight = size === 'spotlight';
  const bannerUrls = (anime.banner || '').split(',').map(s => s.trim()).filter(Boolean);
  const bannerImage = bannerUrls[0] || anilistData?.bannerImage || '';
  const displayGenres = genres.slice(0, 3);
  const extraCount = genres.length - 3;

  return (
    <div
      className="glass overflow-hidden transition-transform duration-[180ms] ease-out hover:scale-[1.015]"
      style={{ borderRadius: '14px' }}
    >
      {isSpotlight && bannerImage && (
        <div className="relative w-full" style={{ height: '140px' }}>
          <img src={bannerImage} alt="" className="w-full h-full object-cover" style={{ borderRadius: '14px 14px 0 0', opacity: 0.4 }} loading="lazy" />
        </div>
      )}
      <div className="flex gap-4 p-4">
        {primaryImage && (
          <img
            src={primaryImage}
            alt={title}
            className="w-[112px] flex-shrink-0 object-cover"
            style={{ aspectRatio: '2/3', borderRadius: '8px', boxShadow: '0 6px 24px rgba(0,0,0,0.6)' }}
            loading="lazy"
            onError={() => { if (!imgError) setImgError(true); }}
          />
        )}
        <div className="flex flex-col justify-between flex-1 min-w-0 py-0.5">
          <div>
            <h3 className="font-display font-bold text-foreground text-[17px] leading-tight mb-1">{title}</h3>
            {flavorText && (
              <p className="text-primary text-xs font-body italic mb-1.5 line-clamp-1">{flavorText}</p>
            )}
            {displayGenres.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {displayGenres.map((g, i) => (
                  <span key={i} className="glass-red text-[11px] px-2.5 py-[3px] rounded-full font-body" style={{ color: 'rgba(255,255,255,0.65)' }}>
                    {g}
                  </span>
                ))}
                {extraCount > 0 && (
                  <span className="text-[11px] px-2 py-[3px] rounded-full text-muted-foreground" style={{ background: 'rgba(255,255,255,0.04)' }}>
                    +{extraCount}
                  </span>
                )}
              </div>
            )}
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
              {score && <span className="score-badge px-2 py-0.5 rounded-full text-[11px] font-medium">★ {score}</span>}
              {studio && <span>{studio}</span>}
            </div>
            {reason && (
              <p className="text-[13px] font-body italic line-clamp-2" style={{ color: 'rgba(255,255,255,0.6)' }}>{reason}</p>
            )}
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

export default AnimeCard;
