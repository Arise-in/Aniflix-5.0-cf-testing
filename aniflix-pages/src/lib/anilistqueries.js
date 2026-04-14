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
}
`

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
`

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
        }
    }
}`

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
            episodes
            status
            duration
            genres
            isAdult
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
        }
    }
}`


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
            episodes
            status
            duration
            genres
            isAdult
            description
            bannerImage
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
        }
    }
}`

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
            episodes
            status
            duration
            genres
            isAdult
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
        }
    }
}`

export const animeinfo = `
query ($id: Int) {
    Media (id: $id) {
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
      type
      seasonYear
      season
      format
      averageScore
      popularity
      countryOfOrigin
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
            id
            name
            siteUrl
          }
        }
          relations {
            edges {
              relationType(version: 2)
              node {
                id
                type
                title {
                  romaji
                  native
                  english
                  userPreferred
                }
                format
                bannerImage
                coverImage{
                  large
                  extraLarge
                }
                episodes
                chapters
                status
                isAdult
                genres
                season
                seasonYear
              }
            }
        }
       recommendations {
       nodes {
           mediaRecommendation {
               id
               title {
                   romaji
                   english
                   userPreferred
               }
               coverImage {
                   extraLarge
                   large
               }
               bannerImage
               episodes
               status
               isAdult
               genres
               format
               season
               seasonYear
               nextAiringEpisode {
                 airingAt
                 timeUntilAiring
                 episode
               }
           }
   }
}
characters {
  edges { 
    id
    role
    node {
      name {
        first
        last
        full
        native
        userPreferred
      }
      image {
        large
      }
    }
    voiceActorRoles {
      voiceActor {
        id
        name {
          first
          middle
          last
          full
          native
          userPreferred
        }
        image {
          large
        }
      }
    }
  }
}
    }
  }
`

export const advancedsearch = `
query ($page: Int = 1, $id: Int, $type: MediaType, $search: String, $format: [MediaFormat], $status: MediaStatus, $countryOfOrigin: CountryCode, $source: MediaSource, $season: MediaSeason, $seasonYear: Int, $year: String, $onList: Boolean, $episodeLesser: Int, $episodeGreater: Int, $genres: [String], $tags: [String], $sort: [MediaSort] = [POPULARITY_DESC, SCORE_DESC]) {
  Page(page: $page, perPage: 20) {
    pageInfo {
      total
      perPage
      currentPage
      lastPage
      hasNextPage
    }
    media(id: $id, type: $type, season: $season, format_in: $format, status: $status, countryOfOrigin: $countryOfOrigin, source: $source, search: $search, onList: $onList, seasonYear: $seasonYear, startDate_like: $year, episodes_lesser: $episodeLesser, episodes_greater: $episodeGreater, genre_in: $genres, tag_in: $tags, sort: $sort) {
      id
      title {
        english
        romaji
        userPreferred
      }
      coverImage {
        extraLarge
        large
        color
      }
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
      bannerImage
      season
      seasonYear
      description
      type
      format
      status(version: 2)
      episodes
      duration
      chapters
      volumes
      genres
      isAdult
      averageScore
      popularity
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
      mediaListEntry {
        id
        status
      }
    }
  }
}`;


export const mediaByIds = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 25) {
    media(id_in: $ids, type: ANIME) {
      id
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
      status
      format
      episodes
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
    }
  }
}
`;

export const notifications = `query ($page: Int) {
  Page(page: $page, perPage: 15) {
    pageInfo {
      total
      perPage
      currentPage
      lastPage
      hasNextPage
    }
    notifications(resetNotificationCount: true) {
			... on AiringNotification {
				id
				type 
				animeId
				episode
				contexts
				createdAt
				media: media {
					id
					title {
             english
          romaji 
        }
					type
					coverImage { large, extraLarge }
		  		}
			}
			... on RelatedMediaAdditionNotification {
				id
				type
				mediaId
				context
				createdAt
				media: media {
					id
					title { 
            english
            romaji
           }
					type
					coverImage { large, extraLarge }
		  		}
			}
			... on MediaDataChangeNotification {
					id
				type
				mediaId
				context
				createdAt
				media: media {
					id
					title { 
            english
            romaji
           }
					type
					coverImage { large, extraLarge }
		  		}
			}
			... on MediaMergeNotification {
        id
				type
				mediaId
				context
				createdAt
				media: media {
					id
					title { 
            english
            romaji
           }
					type
					coverImage { large, extraLarge }
		  		}
			}
			... on MediaDeletionNotification {
        id
				type
				context
				createdAt
        deletedMediaTitle
			}
	  	}
	}
}`

export const playeranimeinfo = `query ($id: Int) {
  Media (id: $id) {
    mediaListEntry {
      progress
      status
    }
    id
    idMal
    title {
      romaji
      english
      native
    }
    status
    format
    genres
    episodes
    bannerImage
    description
    coverImage {
      extraLarge
      color
    }
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
      relations {
        edges {
          relationType(version: 2)
          node {
            id
            type
          }
        }
      }
      recommendations {
      nodes {
        mediaRecommendation {
          id
          title {
            romaji
            english
          }
          coverImage {
            extraLarge
          }
          episodes
          status
          format
          nextAiringEpisode {
            episode
          }
        }
      }
    }
  }
}
`

export const userlists = `
query ($id: Int) {
  Media(id: $id) {
    mediaListEntry {
      id
      status
      score
      progress
      repeat
      notes
      startedAt{
        year 
        month
        day
      }
      completedAt{
        year 
        month
        day
      }
    }
  }
}
`;

export const updatelist = `
mutation (
  $id: Int,
  $mediaId: Int!,
  $progress: Int,
  $status: MediaListStatus,
  $score: Float,
  $notes: String,
  $startedAt: FuzzyDateInput,
  $completedAt: FuzzyDateInput,
  $repeat: Int
) {
  SaveMediaListEntry (
    id: $id,
    mediaId: $mediaId,
    status: $status,
    score: $score,
    progress: $progress,
    notes: $notes,
    startedAt: $startedAt,
    completedAt: $completedAt,
    repeat: $repeat
  ) {
    id
    mediaId
    status
    score
    notes
    startedAt {
      year
      month
      day
    }
    completedAt {
      year
      month
      day
    }
    progress
    repeat
  }
}
`

export const userprofile = `
query ($username: String, $status: MediaListStatus) {
  MediaListCollection(userName: $username, type: ANIME, status: $status, sort: SCORE_DESC) {
    user {
      id
      name
      about (asHtml: true)
      createdAt
      avatar {
          large
      }
      statistics {
        anime {
            count
            episodesWatched
            minutesWatched
            meanScore
        }
    }
      bannerImage
    }
    lists {
      status
      name
      entries {
        id
        mediaId
        status
      score
      progress
      repeat
      notes
      startedAt{
        year 
        month
        day
      }
      completedAt{
        year 
        month
        day
      }
        updatedAt
        media {
          id
          status
          format
          title {
            english
            romaji
          }
          episodes
          bannerImage
          coverImage {
            extraLarge
          }
        }
      }
    }
  }
}
`

export const userFullProfile = `
query ($username: String) {
  User(name: $username) {
    id
    name
    about(asHtml: true)
    avatar {
      large
      medium
    }
    bannerImage
    createdAt
    updatedAt
    isFollowing
    isFollower
    donatorTier
    donatorBadge
    siteUrl
    statistics {
      anime {
        count
        meanScore
        standardDeviation
        minutesWatched
        episodesWatched
        chaptersRead
        volumesRead
        formats {
          count
          meanScore
          minutesWatched
          format
        }
        statuses {
          count
          meanScore
          minutesWatched
          status
        }
        scores {
          count
          meanScore
          minutesWatched
          score
        }
        lengths {
          count
          meanScore
          minutesWatched
          length
        }
        releaseYears {
          count
          meanScore
          minutesWatched
          releaseYear
        }
        genres {
          count
          meanScore
          minutesWatched
          genre
        }
        tags {
          count
          meanScore
          minutesWatched
          tag {
            id
            name
          }
        }
        countries {
          count
          meanScore
          minutesWatched
          country
        }
        voiceActors {
          count
          meanScore
          minutesWatched
          voiceActor {
            id
            name {
              full
            }
          }
        }
        staff {
          count
          meanScore
          minutesWatched
          staff {
            id
            name {
              full
            }
          }
        }
        studios {
          count
          meanScore
          minutesWatched
          studio {
            id
            name
          }
        }
      }
    }
    favourites {
      anime {
        nodes {
          id
          title {
            romaji
            english
          }
          coverImage {
            large
            extraLarge
          }
        }
      }
      characters {
        nodes {
          id
          name {
            full
          }
          image {
            large
          }
        }
      }
    }
  }
  MediaListCollection(userName: $username, type: ANIME, sort: UPDATED_TIME_DESC) {
    lists {
      name
      status
      entries {
        id
        mediaId
        status
        score
        progress
        repeat
        notes
        updatedAt
        startedAt {
          year
          month
          day
        }
        completedAt {
          year
          month
          day
        }
        media {
          id
          status
          format
          episodes
          title {
            english
            romaji
          }
          coverImage {
            extraLarge
            large
          }
          bannerImage
          nextAiringEpisode {
            episode
            airingAt
          }
        }
      }
    }
  }
}
`

export const schedule = ` 
query($page: Int, $perPage: Int, $from: Int, $to: Int){
  Page(page: $page, perPage: $perPage){
    pageInfo{
      hasNextPage
    },
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to){
        episode,
        timeUntilAiring,
        airingAt,
        media{
          id
          title {
            romaji
            english
            native
            userPreferred
          }
          coverImage{
            extraLarge
            large
            medium
            color
          }
          bannerImage
          format,
          status,
          episodes
        }
      }
  }
}`

export const movies = `
query($perPage: Int, $page: Int) {
    Page(page: $page, perPage: $perPage) {
        pageInfo {
            total
            perPage
            currentPage
            lastPage
            hasNextPage
        }
        media (format: MOVIE, sort: POPULARITY_DESC, type: ANIME) {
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
            bannerImage
            episodes
            status
            duration
            genres
            isAdult
            season
            format
            averageScore
            popularity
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
        }
    }
}`

export const topUpcoming = `
query($perPage: Int, $page: Int, $today: FuzzyDateInt) {
  Page(page: $page, perPage: $perPage) {
    pageInfo {
      total
      perPage
      currentPage
      lastPage
      hasNextPage
    }
    media(
      type: ANIME
      status_in: [NOT_YET_RELEASED, RELEASING]
      sort: [POPULARITY_DESC]
      startDate_greater: $today
    ) {
      id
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
      description
      episodes
      status
      format
      genres
      isAdult
      source
      season
      seasonYear
      startDate {
        year
        month
        day
      }
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
      studios(isMain: true) {
        nodes {
          name
        }
      }
    }
  }
}
`

export const recentEpisodeExtrasByIds = `
query($ids: [Int]) {
  Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: ANIME) {
      id
      episodes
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
      season
      seasonYear
      startDate {
        year
        month
        day
      }
      nextAiringEpisode {
        airingAt
        timeUntilAiring
        episode
      }
      bannerImage
      trailer {
        id
        site
        thumbnail
      }
      relations {
        edges {
          relationType(version: 2)
          node {
            id
            type
            format
            episodes
            relations {
              edges {
                relationType(version: 2)
                node {
                  id
                  type
                  format
                  episodes
                  relations {
                    edges {
                      relationType(version: 2)
                      node {
                        id
                        type
                        format
                        episodes
                        relations {
                          edges {
                            relationType(version: 2)
                            node {
                              id
                              type
                              format
                              episodes
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      characters(page: 1, perPage: 1, sort: [ROLE, RELEVANCE]) {
        nodes {
          image {
            large
          }
        }
      }
    }
  }
}
`

export const topAnimeByGenre = `
query($genre: String, $perPage: Int) {
  Page(page: 1, perPage: $perPage) {
    media(
      type: ANIME
      genre: $genre
      isAdult: false
      sort: [POPULARITY_DESC]
    ) {
      id
      title {
        romaji
        english
        userPreferred
      }
      bannerImage
        coverImage {
          large
          extraLarge
          color
        }
      }
    }
  }
}
`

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
`
