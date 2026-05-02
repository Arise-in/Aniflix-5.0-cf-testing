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
`;

export const playeranimeinfo = `
query ($id: Int) {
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
`;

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
