export const MediaFragment = `
fragment MediaFragment on Media {
  id
  idMal
  title {
    romaji
    english
    userPreferred
  }
  coverImage {
    large
    extraLarge
    color
  }
  description
  bannerImage
  episodes
  status
  duration
  genres
  isAdult
  source
  season
  format
  averageScore
  popularity
  nextAiringEpisode {
    airingAt
    episode
  }
  seasonYear
  startDate {
    year
    month
    day
  }
  endDate {
    year
    month
    day
  }
  trailer {
    id
    site
    thumbnail
  }
  studios(isMain: true) {
    nodes {
      name
    }
  }
}
`;

export const GenreMediaFragment = `
fragment GenreMediaFragment on Media {
  id
  isAdult
  genres
  title {
    romaji
    english
    userPreferred
  }
  coverImage {
    large
    extraLarge
    color
  }
  bannerImage
}
`;
