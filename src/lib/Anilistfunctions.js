// Centralized proxy for modular AniList functions.

// This file acts as a centralized hub for AniList functions.
// We use explicit re-exports here because Next.js prohibits the use of 'export *' 
// in files marked with "use server".

export { 
    GetMegaHomePageDataAnilist,
    TrendingAnilist,
    PopularAnilist,
    Top100Anilist,
    SeasonalAnilist,
    MoviesAnilist,
    TopUpcomingAnilist
} from "./anilist/home";

export { AnimeInfoAnilist } from "./anilist/watch";

export { 
    AdvancedSearchAnilist,
    AdvancedSearchAnilist as AdvancedSearch // Alias for backward compatibility
} from "./anilist/search";

export { 
    GetUserProfileAnilist, 
    GetUserFullProfileAnilist, 
    UpdateMediaListEntryAnilist 
} from "./anilist/profile";

export { 
    GetScheduleAnilist, 
    GetRecentEpisodeExtrasAnilist, 
    GetRecentEpisodeExtrasByIdsAnilist,
    GetNotificationsAnilist 
} from "./anilist/misc";

// Common utilities
export { filterContentList, sanitizeAnilistMedia } from "./contentFilter";
