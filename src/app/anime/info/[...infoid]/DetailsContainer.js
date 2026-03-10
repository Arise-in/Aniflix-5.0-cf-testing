"use client"
import React, { useState, useEffect, useMemo } from 'react'
import Episodesection from '@/components/Episodesection'
import AnimeDetailsTop from '@/components/details/AnimeDetailsTop'
import AnimeDetailsBottom from '@/components/details/AnimeDetailsBottom'
import Animecards from '@/components/CardComponent/Animecards'
import AniflixRelatedCards from '@/components/AniflixRelatedCards'
import { firestoreService } from '@/lib/firestoreService'
import { useAuth } from '@/components/providers/AuthContext'

/**
 * Build a synthetic AniList-shaped data object from raw ADATA (aniflixData).
 * Allows all downstream components (AnimeDetailsTop, Overview, Characters, etc.)
 * to work unchanged with aniflix-only anime.
 */
function buildSyntheticData(af) {
  if (!af) return null;
  return {
    id: `a${af.aid}`,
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
  if (poster) {
    merged.coverImage = {
      ...merged.coverImage,
      extraLarge: poster,
      large: poster,
    };
  }

  const banner = Array.isArray(af?.banner) ? af.banner[0] : null;
  if (banner) merged.bannerImage = banner;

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

  // When aniflixData is provided (aniflix-only route), build synthetic AniList-shape
  const displayData = useMemo(() => {
    if (aniflixData && data) return mergeAniflixIntoAnilist(data, aniflixData);
    if (aniflixData) return buildSyntheticData(aniflixData);
    return data;
  }, [data, aniflixData]);

  const isAniflixOnly = !!aniflixData;
  const aid = isAniflixOnly ? aniflixData?.aid : null;

  useEffect(() => {
    const fetchlist = async () => {
      if (user) {
        const listData = await firestoreService.getAnimeStatus(user.uid, id);
        setList(listData);
      }
    }
    fetchlist();
  }, [user, id]);

  const progress = list !== null ? list?.status === 'COMPLETED' ? 0 : list?.progress : 0;

  return (
    <>
      <div className='h-[500px] '>
        <AnimeDetailsTop data={displayData} list={list} session={session} setList={setList} url={url} />
      </div>
      <AnimeDetailsBottom data={displayData} />
      <Episodesection data={displayData} id={id} setUrl={setUrl} progress={progress} />

      {/* ── Aniflix-only: Related + Similar sections ───────────────────────── */}
      {isAniflixOnly && aid && (
        <div className="px-4 md:px-6 lg:px-8 mt-6 space-y-6 max-w-[1400px] mx-auto">
          <AniflixRelatedCards aid={aid} section="related" title="Related Anime" />
          <AniflixRelatedCards aid={aid} section="similar" title="Similar Anime" />
        </div>
      )}

      {/* ── AniList: Recommendations ────────────────────────────────────────── */}
      {displayData?.recommendations?.nodes?.length > 0 && (
        <div className="recommendationglobal">
          <Animecards data={displayData.recommendations.nodes} cardid={"Recommendations"} />
        </div>
      )}
    </>
  )
}

export default DetailsContainer
