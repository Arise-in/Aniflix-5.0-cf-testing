import { MediaFragment, GenreMediaFragment } from "./fragments";

export const homePageCombinedQuery = `
query(
  $trendingPage: Int = 1, $trendingPerPage: Int = 15,
  $popularPage: Int = 1, $popularPerPage: Int = 15,
  $top100Page: Int = 1, $top100PerPage: Int = 10,
  $seasonalPage: Int = 1, $seasonalPerPage: Int = 10, $seasonYear: Int = 2024, $season: MediaSeason = SPRING,
  $moviesPage: Int = 1, $moviesPerPage: Int = 15,
    $upcomingPage: Int = 1, $upcomingPerPage: Int = 50, $todayFuzzy: FuzzyDateInt
  ) {
  trending: Page(page: $trendingPage, perPage: $trendingPerPage) {
    media(sort: TRENDING_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  popular: Page(page: $popularPage, perPage: $popularPerPage) {
    media(sort: POPULARITY_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  top100: Page(page: $top100Page, perPage: $top100PerPage) {
    media(sort: SCORE_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  seasonal: Page(page: $seasonalPage, perPage: $seasonalPerPage) {
    media(season: $season, seasonYear: $seasonYear, sort: POPULARITY_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  movies: Page(page: $moviesPage, perPage: $moviesPerPage) {
    media(format: MOVIE, sort: TRENDING_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  upcoming: Page(page: $upcomingPage, perPage: $upcomingPerPage) {
    media(status: NOT_YET_RELEASED, sort: POPULARITY_DESC, type: ANIME, startDate_greater: $todayFuzzy) {
      ...MediaFragment
    }
  }
}
${MediaFragment}
`;

export const megaHomePageQuery = `
  query(
    $seasonYear: Int, $season: MediaSeason,
    $todayFuzzy: FuzzyDateInt,
    $scheduleFrom: Int, $scheduleTo: Int,
    $genre1: String, $genre2: String, $genre3: String, $genre4: String, $genre5: String, $genre6: String, $genre7: String, $genre8: String, $genre9: String, $genre10: String,
    $includeSchedule: Boolean = true,
    $includeTrending: Boolean = true,
    $includePopular: Boolean = true,
    $includeTop100: Boolean = true,
    $includeSeasonal: Boolean = true,
    $includeMovies: Boolean = true,
    $includeUpcoming: Boolean = true,
    $includeGenres: Boolean = true
  ) {
  trending: Page(page: 1, perPage: 15) @include(if: $includeTrending) {
    media(sort: TRENDING_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  popular: Page(page: 1, perPage: 15) @include(if: $includePopular) {
    media(sort: POPULARITY_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  top100: Page(page: 1, perPage: 10) @include(if: $includeTop100) {
    media(sort: SCORE_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  seasonal: Page(page: 1, perPage: 10) @include(if: $includeSeasonal) {
    media(season: $season, seasonYear: $seasonYear, sort: POPULARITY_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  movies: Page(page: 1, perPage: 15) @include(if: $includeMovies) {
    media(format: MOVIE, sort: POPULARITY_DESC, type: ANIME) {
      ...MediaFragment
    }
  }
  upcoming: Page(page: 1, perPage: 15) @include(if: $includeUpcoming) {
    media(status_in: [NOT_YET_RELEASED, RELEASING], sort: POPULARITY_DESC, type: ANIME, startDate_greater: $todayFuzzy) {
      ...MediaFragment
    }
  }
  schedule: Page(page: 1, perPage: 50) @include(if: $includeSchedule) {
    airingSchedules(airingAt_greater: $scheduleFrom, airingAt_lesser: $scheduleTo) {
      episode
      airingAt
      media {
        ...MediaFragment
      }
    }
  }
  g1: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre1, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g2: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre2, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g3: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre3, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g4: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre4, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g5: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre5, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g6: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre6, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g7: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre7, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g8: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre8, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g9: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre9, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g10: Page(page: 1, perPage: 15) @include(if: $includeGenres) { media(genre: $genre10, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
}
${MediaFragment}
${GenreMediaFragment}
`;

export const trending = `
query($perPage: Int, $page: Int) {
    Page(page: $page, perPage: $perPage) {
        pageInfo {
            total
            perPage
            currentPage
            lastPage
            hasNextPage
        }
        media (sort :TRENDING_DESC, type : ANIME){
            ...MediaFragment
        }
    }
}
${MediaFragment}
`;

export const popular = `
query($perPage: Int, $page: Int) {
    Page(page: $page, perPage: $perPage) {
        pageInfo {
            total
            perPage
            currentPage
            lastPage
            hasNextPage
        }
        media (sort :POPULARITY_DESC, type : ANIME){
            ...MediaFragment
        }
    }
}
${MediaFragment}
`;

export const top100anime = `
query($perPage: Int, $page: Int) {
    Page(page: $page, perPage: $perPage) {
        pageInfo {
            total
            perPage
            currentPage
            lastPage
            hasNextPage
        }
        media (sort :SCORE_DESC, type : ANIME){
            ...MediaFragment
        }
    }
}
${MediaFragment}
`;

export const seasonal = `
query($perPage: Int, $page: Int) {
    Page(page: $page, perPage: $perPage) {
        pageInfo {
            total
            perPage
            currentPage
            lastPage
            hasNextPage
        }
        media (season: SPRING, seasonYear: 2024,sort :POPULARITY_DESC, type : ANIME){
            ...MediaFragment
        }
    }
}
${MediaFragment}
`;

export const topAnimeByGenreCombined = `
query(
  $perPage: Int = 15,
  $genre1: String,
  $genre2: String,
  $genre3: String,
  $genre4: String,
  $genre5: String,
  $genre6: String,
  $genre7: String,
  $genre8: String,
  $genre9: String,
  $genre10: String
) {
  g1: Page(page: 1, perPage: $perPage) { media(genre: $genre1, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g2: Page(page: 1, perPage: $perPage) { media(genre: $genre2, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g3: Page(page: 1, perPage: $perPage) { media(genre: $genre3, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g4: Page(page: 1, perPage: $perPage) { media(genre: $genre4, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g5: Page(page: 1, perPage: $perPage) { media(genre: $genre5, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g6: Page(page: 1, perPage: $perPage) { media(genre: $genre6, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g7: Page(page: 1, perPage: $perPage) { media(genre: $genre7, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g8: Page(page: 1, perPage: $perPage) { media(genre: $genre8, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g9: Page(page: 1, perPage: $perPage) { media(genre: $genre9, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
  g10: Page(page: 1, perPage: $perPage) { media(genre: $genre10, sort: POPULARITY_DESC, type: ANIME) { ...GenreMediaFragment } }
}
${GenreMediaFragment}
`;
