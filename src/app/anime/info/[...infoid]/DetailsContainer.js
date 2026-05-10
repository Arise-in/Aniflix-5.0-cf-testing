"use client"
import React, { useState, useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
import AnimeDetailsTop from '@/components/details/AnimeDetailsTop'
import BrandBufferLoader from '@/components/BrandBufferLoader'
import { firestoreService } from '@/lib/firestoreService'
import { cacheAnimeInfo, getAnimeInfoCache } from '@/lib/cacheManager'
import { normalizeAnimePreview, readAnimeRoutePreview } from '@/lib/routePayloadCache'
import { fetchDirectAnimeInfoById, searchDirectAniListByTitle } from '@/lib/browserAnilist'
import { useAuth } from '@/components/providers/AuthContext'

const AnimeDetailsBottom = dynamic(() => import('@/components/details/AnimeDetailsBottom'), {
  loading: () => <div className="mx-auto mt-5 h-40 w-full max-w-[1400px] rounded-[28px] border border-white/8 bg-white/[0.03] animate-pulse" />,
});

const Episodesection = dynamic(() => import('@/components/Episodesection'), {
  loading: () => <div className="mx-auto mt-5 h-[420px] w-full max-w-[1400px] rounded-[28px] border border-white/8 bg-white/[0.03] animate-pulse" />,
});

const DeferredAniflixRelatedCards = dynamic(() => import('@/components/AniflixRelatedCards'), {
  loading: () => <div className="h-52 rounded-[28px] border border-white/8 bg-white/[0.03] animate-pulse" />,
});

const Recommendations = dynamic(() => import('@/components/details/tabs/Recommendations'), {
  loading: () => <div className="mx-auto mt-6 h-52 w-full max-w-[1400px] rounded-[28px] border border-white/8 bg-white/[0.03] animate-pulse" />,
});

/**
 * Build a synthetic AniList-shaped data object from raw ADATA (aniflixData).
 * Allows all downstream components (AnimeDetailsTop, Overview, Characters, etc.)
 * to work unchanged with aniflix-only anime.
 */
function buildSyntheticData(af) {
  if (!af) return null;
  return {
    id: af.anilist_id || `a${af.aid}`,
    title: {
      romaji: af.name || '',
      english: af.name || '',
      native: af.jname || '',
    },
    description: af.synopsis || '',
    coverImage: {
      extraLarge: af.poster?.[0] || null,
      large: af.poster?.[0] || null,
    },
    bannerImage: af.banner?.[0] || null,
    genres: Array.isArray(af.genre) ? af.genre : [],
    episodes: af.total_episodes || null,
    status: af.status ? af.status.toUpperCase() : null,
    format: af.type || null,
    studios: {
      nodes: af.studio ? [{ name: af.studio }] : [],
    },
    trailer: (() => {
      const t = af.trailer?.[0];
      if (!t) return null;
      const m = t.match(/(?:embed\/|v=|youtu\.be\/)([^?&/]+)/);
      return m ? { id: m[1] } : null;
    })(),
    averageScore: af.imdb_rating ? Math.round(parseFloat(af.imdb_rating) * 10) : null,
    source: null,
    season: null,
    seasonYear: null,
    duration: null,
    popularity: null,
    countryOfOrigin: null,
    startDate: { year: null, month: null, day: null },
    endDate: { year: null, month: null, day: null },
    nextAiringEpisode: null,
    airing: af.airing || false,
    characters: { edges: [] },
    relations: { edges: [] },
    recommendations: { nodes: [] },
    // mark as aniflix-only so child components can branch if needed
    _isAniflixOnly: true,
    _aniflixData: af,
  };
}

function mergeAniflixIntoAnilist(anilist, af) {
  if (!anilist) return buildSyntheticData(af);
  const merged = { ...anilist };
  merged._isAniflixOnly = true;
  merged._aniflixData = af;

  if (af?.name || af?.jname) {
    merged.title = {
      ...merged.title,
      ...(af?.name ? { romaji: af.name, english: af.name } : {}),
      ...(af?.jname ? { native: af.jname } : {}),
    };
  }

  if (af?.synopsis) merged.description = af.synopsis;

  const poster = Array.isArray(af?.poster) ? af.poster[0] : null;
  if (poster && (!merged.coverImage?.extraLarge && !merged.coverImage?.large)) {
    merged.coverImage = {
      ...merged.coverImage,
      extraLarge: poster,
      large: poster,
    };
  }

  const banner = Array.isArray(af?.banner) ? af.banner[0] : null;
  if (banner && !merged.bannerImage) {
    merged.bannerImage = banner;
  }

  if (af?.studio) {
    const studioName = String(af.studio).split(',').map((s) => s.trim()).filter(Boolean)[0];
    if (studioName) {
      merged.studios = { ...(merged.studios || {}), nodes: [{ name: studioName }] };
    }
  }

  if (af?.producers) {
    merged.producers = af.producers;
  }

  if (af?.characters) {
    merged.characters = af.characters;
  }

  return merged;
}

function DetailsContainer({ data, aniflixData, id, session }) {
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const [url, setUrl] = useState(null);
  const [resolvedData, setResolvedData] = useState(data || null);
  const [previewData, setPreviewData] = useState(() => {
    if (data || aniflixData) return null;
    return readAnimeRoutePreview(id);
  });
  const [isResolvingData, setIsResolvingData] = useState(!data && !aniflixData);

  useEffect(() => {
    setResolvedData(data || null);
    if (data) {
      cacheAnimeInfo(String(data?.id || id), data).catch(() => {});
      setPreviewData(normalizeAnimePreview(data, data?.id || id));
      setIsResolvingData(false);
    }
  }, [data, id]);

  useEffect(() => {
    if (aniflixData || data) return undefined;

    let cancelled = false;

    async function hydrateAnimeInfo() {
      try {
        const cached = await getAnimeInfoCache(String(id));
        if (!cancelled && cached) {
          setPreviewData((current) => current || cached);
        }

        const response = await fetch(`/api/anime/info?id=${encodeURIComponent(String(id))}`, {
          cache: 'no-store',
        });

        let json = null;
        try {
          json = await response.json();
        } catch {
          json = null;
        }

        let nextData = json?.data || null;
        const resolvedId = json?.resolvedId || null;

        if (!nextData) {
          const directId =
            resolvedId ||
            (Number.isFinite(Number(id)) && Number(id) > 0 ? String(id) : null);

          if (directId) {
            nextData = await fetchDirectAnimeInfoById(directId);
          } else {
            const directMatch = await searchDirectAniListByTitle(String(id).replace(/[-_]+/g, ' '));
            const matchedId = directMatch?.id || null;
            if (matchedId) {
              nextData = await fetchDirectAnimeInfoById(matchedId);
            }
          }
        }

        if (!cancelled && nextData) {
          setResolvedData(nextData);
          cacheAnimeInfo(String(nextData?.id || id), nextData).catch(() => {});
          setPreviewData(normalizeAnimePreview(nextData, nextData?.id || id));
        } else if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Failed to recover anime details:', error);
        }
      } finally {
        if (!cancelled) {
          setIsResolvingData(false);
        }
      }
    }

    hydrateAnimeInfo();
    return () => {
      cancelled = true;
    };
  }, [aniflixData, data, id]);

  // When aniflixData is provided (aniflix-only route), build synthetic AniList-shape
  const displayData = useMemo(() => {
    const baseData = resolvedData || previewData;
    const isAniflixMapped = !!(aniflixData && aniflixData?.aid);
    
    if (isAniflixMapped && baseData) {
      return mergeAniflixIntoAnilist(baseData, aniflixData);
    }
    if (isAniflixMapped) {
      return buildSyntheticData(aniflixData);
    }
    if (baseData) {
      return baseData;
    }
    return null;
  }, [resolvedData, previewData, aniflixData]);

  const isAniflixOnly = !!(aniflixData && aniflixData?.aid);
  const aid = isAniflixOnly ? aniflixData?.aid : null;
  const animeId = displayData?.id || id;
  const numericRecommendationsId = useMemo(() => {
    const parsed = Number.parseInt(String(displayData?.id || ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
  }, [displayData?.id]);

  useEffect(() => {
    if (!displayData || aniflixData) return;
    cacheAnimeInfo(String(displayData?.id || id), displayData).catch(() => {});
  }, [aniflixData, displayData, id]);

  useEffect(() => {
    let cancelled = false;

    const fetchlist = async () => {
      if (user && animeId) {
        const listData = await firestoreService.getAnimeStatus(user.uid, animeId);
        if (!cancelled) {
          setList(listData);
        }
      }
    }
    fetchlist();

    return () => {
      cancelled = true;
    };
  }, [user, animeId]);

  if (!displayData && isResolvingData) {
    return <BrandBufferLoader label="Loading anime" />;
  }

  if (!displayData) {
    return (
      <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-6 text-center">
        <div className="max-w-md rounded-[28px] border border-white/10 bg-white/[0.03] px-6 py-8">
          <h2 className="text-xl font-semibold text-white">Could not load this anime right now</h2>
          <p className="mt-3 text-sm leading-6 text-white/60">
            The details request did not return a usable payload. Try opening it again in a moment.
          </p>
        </div>
      </div>
    );
  }

  const progress = list !== null ? list?.status === 'COMPLETED' ? 0 : list?.progress : 0;

  return (
    <>
      <div className='h-[500px] '>
        <AnimeDetailsTop data={displayData} list={list} session={session} setList={setList} url={url} />
      </div>
      <AnimeDetailsBottom data={displayData} />
      <Episodesection data={displayData} id={id} setUrl={setUrl} progress={progress} />

      {numericRecommendationsId ? (
        <div className="max-w-[1400px] mx-auto px-4 md:px-6 lg:px-1">
          <Recommendations animeId={numericRecommendationsId} initialData={displayData?.recommendations?.nodes || []} />
        </div>
      ) : null}

      {/* ── Aniflix-only: Related + Similar sections ───────────────────────── */}
      {isAniflixOnly && aid && (
        <div className="px-4 md:px-6 lg:px-1 mt-6 space-y-6 max-w-[1400px] mx-auto">
          <DeferredAniflixRelatedCards aid={aid} section="related" title="Related Anime" />
          <DeferredAniflixRelatedCards aid={aid} section="similar" title="Similar Anime" />
        </div>
      )}


    </>
  )
}

export default DetailsContainer
