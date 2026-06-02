// src/lib/thumbnailHelper.js
/**
 * Merge thumbnail information from episode metadata and TMDB fallback data.
 *
 * The application expects each episode object to expose two thumbnail fields:
 *   - `thumbnail_a1`
 *   - `thumbnail_a2`
 *
 * When TMDB data provides a `thumbnail`, we treat it as the primary (a1) image.
 * For the secondary thumbnail (a2) we fall back to any existing thumbnail in the
 * episode object, preserving the original ordering as much as possible.
 *
 * @param {Object} episode - The episode object already populated with AniZip data.
 * @param {Object} tmdbData - The TMDB fallback data returned from `fetchTMDBMetadataForRange`.
 * @returns {{thumbnail_a1: string|null, thumbnail_a2: string|null}}
 */
export function mergeThumbnails(episode, tmdbData) {
  // Primary thumbnail – prefer TMDB's thumbnail; otherwise keep existing.
  const thumbnail_a1 = tmdbData && tmdbData.thumbnail
    ? tmdbData.thumbnail
    : episode.thumbnail_a1 || episode.img || null;

  // Secondary thumbnail – keep any existing secondary, fall back to primary if missing.
  const thumbnail_a2 = episode.thumbnail_a2 || episode.thumbnail_a1 || null;

  return { thumbnail_a1, thumbnail_a2 };
}
