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
`;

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
`;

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
`;
