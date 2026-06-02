import { fetchTMDBMetadataForRange } from "./tmdbFallback";

/**
 * Checks if an image is a placeholder or default image
 */
export function isDefaultImage(url) {
  if (!url || typeof url !== 'string' || url === "" || !url.startsWith('http')) return true;
  const lowerUrl = url.toLowerCase();
  
  // Array of known placeholder patterns
  const placeholders = [
    'default.jpg',
    'no-image',
    'placeholder',
    'static.rabbitstream.net/images/episodes',
    'ani-zip.com/no-image.png',
    'zoro.to/images/no-image.png',
    '/default.png',
    'one-piece.jpg', 
    'naruto.jpg',    
    'bleach.jpg',    
    'dragon-ball',
    'shippuden',
    'hunter-x-hunter',
    'placeholder.jpg',
    'cover-fallback.jpg',
    '.jpg?t=' 
  ];

  // Also check for very small dimensions or generic filenames in the URL path
  const filename = lowerUrl.split('/').pop();
  if (filename && (filename === 'image.jpg' || filename === 'poster.jpg' || filename === 'cover.jpg')) {
     return true;
  }

  return placeholders.some(p => lowerUrl.includes(p));
}

function normalizeRating(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

import { mergeThumbnails } from '@/lib/thumbnailHelper';

export async function CombineEpisodeMeta(episodeData, imageData, animeName = "", debugLogs = {}, targetRange = null, optionalTmdbId = null) {
  const episodeImages = {};
  debugLogs.misses = [];
  debugLogs.anizipAvailable = !!(imageData && imageData.length > 0);

  if (imageData && Array.isArray(imageData)) {
    imageData.forEach((image) => {
      episodeImages[image.number || image.episode] = image;
    });
  }

  // Ensure targetRange is a Set of numbers for fast lookup
  const rangeSet = targetRange ? new Set(targetRange.map(n => parseInt(n))) : null;

  for (const providerEpisodes of episodeData) {
    const episodesArray = Array.isArray(providerEpisodes.episodes)
      ? providerEpisodes.episodes
      : [...(providerEpisodes.episodes?.sub || []), ...(providerEpisodes.episodes?.dub || [])];

    // First pass: Apply AniZip metadata and identify misses
    episodesArray.forEach((episode) => {
      const episodeNum = parseInt(episode.number);
      
      // If targetRange is provided, only process episodes in that range for TMDB fallback identification
      const isInRange = !rangeSet || rangeSet.has(episodeNum);

      let img = episode.img || null;
      let title = episode.title || `EPISODE ${episodeNum}`;
      let description = episode.description || "";
      let rating = normalizeRating(episode.rating);

      if (episodeImages[episodeNum]) {
        img = img || episodeImages[episodeNum].img || episodeImages[episodeNum].image;
        
        if (typeof episodeImages[episodeNum]?.title === 'object') {
          const en = episodeImages[episodeNum]?.title?.en;
          const xJat = episodeImages[episodeNum]?.title?.['x-jat'];
          title = en || xJat || title;
        } else {
          title = episodeImages[episodeNum]?.title || title;
        }

        description = description || episodeImages[episodeNum].description || episodeImages[episodeNum].overview || episodeImages[episodeNum].summary || "";
        rating = rating ?? normalizeRating(episodeImages[episodeNum].rating);
      }

        // Check for discontinuity (missing image or default placeholder) - Only if in range
        if (isInRange && isDefaultImage(img) && animeName) {
          debugLogs.misses.push({
            number: episodeNum,
            mapping: episodeImages[episodeNum] ? {
              season: episodeImages[episodeNum].tmdb_season || episodeImages[episodeNum].season,
              episode: episodeImages[episodeNum].tmdb_episode || episodeImages[episodeNum].episode || episodeImages[episodeNum].number
            } : null
          });
        }


      Object.assign(episode, { 
        img, 
        title, 
        description, 
        rating,
        source: img && !isDefaultImage(img) ? (episode.source || 'anizip') : 'none' 
      });
    });

    // Second pass: Batch fetch TMDB for misses (only for the identified misses in range)
    if (debugLogs.misses.length > 0 && animeName) {
      try {
        debugLogs.tmdbFetching = true;
        const tmdbResults = await fetchTMDBMetadataForRange(animeName, debugLogs.misses, debugLogs, optionalTmdbId);
        let filledCount = 0;
        
        episodesArray.forEach((episode) => {
          const episodeNum = episode.number.toString();
          if (tmdbResults[episodeNum]) {
            const tmdbData = tmdbResults[episodeNum];
            if (tmdbData.thumbnail) {
              episode.img = tmdbData.thumbnail;
              filledCount++;
            }
            // Assign merged thumbnails
            const merged = mergeThumbnails(episode, tmdbData);
            episode.thumbnail_a1 = merged.thumbnail_a1;
            episode.thumbnail_a2 = merged.thumbnail_a2;

            if (!episode.description || episode.description === "") {
              episode.description = tmdbData.synopsis;
            }
            if (!episode.title || episode.title === "" || episode.title.toUpperCase().startsWith('EPISODE')) {
              episode.title = tmdbData.title;
            }
            if (episode.rating == null && normalizeRating(tmdbData.rating) != null) {
              episode.rating = normalizeRating(tmdbData.rating);
            }
            episode.source = 'tmdb-fallback';
          }
        });
      } catch (e) {
        console.error(e);
      }
    }
  }
  return episodeData;
}

export function ProvidersMap(episodeData, defaultProvider = null, setDefaultProvider = () => { }) {
  let suboptions = ['sub', 'dub'];
  let dubLength = 0;

  if (episodeData && episodeData.length > 0) {
    const provider = episodeData[0];
    if (provider.episodes) {
      if (Array.isArray(provider.episodes)) {
        dubLength = provider.episodes.length;
      } else {
        suboptions = Object.keys(provider.episodes);
        // Find the highest episode number in dub
        const dubArray = provider.episodes.dub || [];
        dubLength = dubArray.length > 0 ? Math.max(...dubArray.map(e => parseInt(e.number) || 0)) : 0;
      }
    }
  }

  if (!defaultProvider && episodeData && episodeData.length > 0) {
    setDefaultProvider(episodeData[0].providerId);
  }

  return { suboptions, dubLength };
}
