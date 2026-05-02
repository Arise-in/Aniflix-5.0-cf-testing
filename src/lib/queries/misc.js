import { MediaFragment } from "./fragments";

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
}
`;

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
`;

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
}
`;
