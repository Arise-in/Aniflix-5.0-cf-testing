/**
 * Utility to calculate anime watching stats from local storage
 */
export const calculateLocalStats = () => {
  if (typeof window === 'undefined') {
    return {
      totalWatchTimeSeconds: 0,
      episodesWatched: 0,
      completedCount: 0
    };
  }

  try {
    const storedData = localStorage.getItem('vidstack_settings');
    if (!storedData) {
      return {
        totalWatchTimeSeconds: 0,
        episodesWatched: 0,
        completedCount: 0
      };
    }

    const settings = JSON.parse(storedData);
    const episodes = Object.values(settings).filter(ep => ep && typeof ep === 'object');

    let totalWatchTimeSeconds = 0;
    let actualEpisodesWatched = 0;
    const animeEpisodeGroups = {};

    episodes.forEach(ep => {
      // Basic validation
      if (!ep.timeWatched && ep.timeWatched !== 0) return;

      // Accumulate total watch time
      totalWatchTimeSeconds += ep.timeWatched;
      
      // Increment episode count if they actually watched something
      if (ep.timeWatched > 10 || (ep.duration && ep.timeWatched / ep.duration > 0.8)) {
        actualEpisodesWatched++;
      }

      // Group by anime to check for "Completed" status
      const animeId = ep.aniId || ep.id;
      if (animeId) {
        if (!animeEpisodeGroups[animeId]) {
          animeEpisodeGroups[animeId] = [];
        }
        animeEpisodeGroups[animeId].push(ep);
      }
    });

    // An anime is "completed" if it has multiple episodes watched (heuristic for series)
    // or if the user watched most of it.
    // For now, let's count unique anime that have at least one record.
    const completedCount = Object.keys(animeEpisodeGroups).length;

    return {
      totalWatchTimeSeconds: Math.floor(totalWatchTimeSeconds),
      episodesWatched: actualEpisodesWatched,
      completedCount: completedCount
    };
  } catch (error) {
    console.error('Error calculating local stats:', error);
    return {
      totalWatchTimeSeconds: 0,
      episodesWatched: 0,
      completedCount: 0
    };
  }
};
