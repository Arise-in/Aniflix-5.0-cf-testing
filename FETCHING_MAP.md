# Arise / Aniflix Fetching Map

Updated: 2026-03-13
Scope: Every fetch path and internal API route found in this repo.
Notes:
- Secrets and keys are not repeated here.
- "Zoro" refers to the HiAnime API wrapper(s).
- "AnimePahe" refers to animepahe-api wrapper(s).
- "ADATA" refers to the Aniflix anime dataset JSON hosted on GitHub.

## Environment Variables

The table lists variables referenced by code. Values are intentionally omitted. See `.env` and `wrangler.toml` for actual values.

| Variable | Purpose | Used in |
| --- | --- | --- |
| `API_ZORO` | Legacy Zoro API base URL | `src/lib/getData.js`, `src/utils/serverConfig.js` |
| `API_SUB` | Legacy alias (not used in code) | Not referenced |
| `ZORO_URI` | Zoro API base URL fallback | `src/lib/getData.js`, `src/utils/serverConfig.js` |
| `ZORO_KEY_1_URL`..`ZORO_KEY_10_URL` | Zoro API pool, random per request | `src/utils/serverConfig.js` |
| `ANIKAI_KEY_1_URL`..`ANIKAI_KEY_10_URL` | AnimePahe API pool (alt name) | `src/utils/serverConfig.js` |
| `ANIMEPAHE_KEY_1_URL`..`ANIMEPAHE_KEY_10_URL` | AnimePahe API pool | `src/utils/serverConfig.js` |
| `ANIMEPAHE_URI` / `ANIKAI_URI` | AnimePahe single-base fallback | `src/utils/serverConfig.js` |
| `NEXT_PUBLIC_ANIME_DATA_URL` | ADATA source override | `src/utils/aniflixFetcher.js` |
| `ANIFLIX_FILEMOON_AURL` | Filemoon API list endpoint template | `src/utils/serverConfig.js` |
| `ANIFLIX_FILEMOON_EURL` | Filemoon embed URL base | `src/utils/serverConfig.js` |
| `ANIFLIX_FILEMOON_API` | Filemoon API key | `src/utils/serverConfig.js` |
| `ANIFLIX_RPMSHARE_AURL` | RpmShare API list endpoint template | `src/utils/serverConfig.js` |
| `ANIFLIX_RPMSHARE_EURL` | RpmShare embed URL base | `src/utils/serverConfig.js` |
| `ANIFLIX_RPMSHARE_API` | RpmShare API key | `src/utils/serverConfig.js` |
| `ANIFLIX_CLOUDIO_AURL` | Cloudio API list endpoint template | `src/utils/serverConfig.js` |
| `ANIFLIX_CLOUDIO_EURL` | Cloudio embed URL base | `src/utils/serverConfig.js` |
| `MAX_FETCH_PAGES` | Max pages per Aniflix server folder | `src/utils/aniflixFetcher.js` |
| `EPISODES_CACHE_TIME` | Redis TTL for Aniflix episode lists | `src/utils/aniflixFetcher.js` |
| `NEXT_PUBLIC_ZORO_THEME` | Zoro UI color | `src/utils/serverConfig.js` |
| `NEXT_PUBLIC_SERVER_1_NAME`..`5_NAME` | UI server display names | `src/utils/serverConfig.js` |
| `NEXT_PUBLIC_SERVER_1_URL`..`5_URL` | UI server URLs (legacy) | `src/utils/serverConfig.js` |
| `NEXT_PUBLIC_SERVER_1_THEME`..`5_THEME` | UI server theme colors | `src/utils/serverConfig.js` |
| `NEXT_PUBLIC_MY_SERVER_ALIAS` | UI server alias | `src/utils/serverConfig.js` |
| `NEXT_PUBLIC_SHOW_DUBBED` | Feature flag | UI components |
| `NEXT_PUBLIC_SHOW_MANGA` | Feature flag | `src/components/details/AnimeDetailsTop.js` |
| `NEXT_PUBLIC_PROXY_URI` | External HLS proxy base | `src/actions/source.js`, `src/app/api/animepahe/prefetch/route.js`, `src/app/api/hlsproxy/route.js`, `src/app/api/download/route.js` |
| `NEXT_PUBLIC_SITE_URL` | Internal site base (server fetch) | `src/app/anime/watch/[[...watchid]]/page.js` |
| `GRAPHQL_ENDPOINT` | AniList GraphQL endpoint | `src/lib/anilistFetch.js` |
| `ANILIST_CLIENT_ID` | AniList OAuth | `src/auth.config.js` |
| `ANILIST_CLIENT_SECRET` | AniList OAuth | `src/auth.config.js` |
| `NEXTAUTH_SECRET` | NextAuth | NextAuth config |
| `NEXTAUTH_URL` | NextAuth base URL | `src/app/auth/login/page.js` |
| `AUTH_SECRET` | NextAuth v5 | NextAuth config |
| `AUTH_URL` | NextAuth v5 | NextAuth config |
| `AUTH_TRUST_HOST` | NextAuth v5 | NextAuth config |
| `TMDB_API_KEY` | TMDB API | `src/utils/tmdbFallback.js` |
| `NEXT_PUBLIC_GIPHY_API_KEY` | Giphy API | `src/components/comments/GifPicker.js` |
| `UPSTASH_REDIS_REST_URL` | Upstash REST endpoint | `src/lib/rediscache.js`, Cloudflare Worker |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash REST token | `src/lib/rediscache.js`, Cloudflare Worker |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase client config | `src/lib/firebase.js`, Firestore usage |
| `MONGODB_URI` | Legacy (Mongo removed) | `src/mongodb/db.js` (stub) |
| `NODE_ENV` | Runtime flag | `src/auth.config.js`, `src/components/providers/ClientInitializer.js` |

## Internal API Routes (Next.js `src/app/api`)

| Route | Runtime | Inputs | Upstream / Data Source | Cache behavior |
| --- | --- | --- | --- | --- |
| `/api/aniflix/episodes` | edge | `cname`, `cid` | Aniflix server API (Filemoon, RpmShare, Cloudio) via `fetchAniflixEpisodes` | Redis (per folder), per-page fetch revalidate 300s |
| `/api/aniflix/info` | edge | `aid` | ADATA record via `getAniflixDataById` | `Cache-Control: s-maxage=21600, stale-while-revalidate=86400` |
| `/api/aniflix/match` | edge | `name` or `titles[]` or `anilistId` | ADATA match via `aniflixFetcher` | `Cache-Control: s-maxage=21600, stale-while-revalidate=86400` |
| `/api/aniflix/new` | default | `limit`, `offset` | ADATA (reverse list) | `Cache-Control: s-maxage=3600, stale-while-revalidate=7200` |
| `/api/aniflix/prefetch` | edge | `titles[]` or `aid` or `anilistId`, `ep` | ADATA match then `getAniflixEpisodeEmbed` (per server) | `Cache-Control: s-maxage=300, stale-while-revalidate=600` |
| `/api/aniflix/related` | edge | `aid` | ADATA related/similar | `Cache-Control: s-maxage=3600, stale-while-revalidate=7200` |
| `/api/aniflix/search` | edge | `q` | ADATA filter (anilist_id null only) | `Cache-Control: s-maxage=300, stale-while-revalidate=600` |
| `/api/anikai/prefetch` | edge | `titles[]`, `ep`, `anilistId` | AnimePahe API (search -> releases -> play) | `Cache-Control: s-maxage=300, stale-while-revalidate=600` |
| `/api/animepahe/prefetch` | edge | `titles[]`, `ep`, `anilistId` | AnimePahe API (search -> releases -> play) | `Cache-Control: s-maxage=300, stale-while-revalidate=600` |
| `/api/anilist/recently-added` | default | `page`, `perPage` | AniList GraphQL (query missing in `anilistqueries.js`) | `next.revalidate=1800`, `Cache-Control: s-maxage=1800, stale-while-revalidate=3600` |
| `/api/anilist/upcoming` | edge | `page`, `perPage` | AniList GraphQL via `TopUpcomingAnilist` | Cached by KV inside `fetchAnilistJson` |
| `/api/auth` | edge | none | NextAuth `auth()` | No cache |
| `/api/auth/[...nextauth]` | edge | NextAuth | NextAuth handlers | No cache |
| `/api/download` | edge | `episodeId`, `category`, `server`, `filename`, `action` | Zoro sources API; optional stream proxy | No explicit cache |
| `/api/exclusives` | edge | `limit`, `offset`, `filter`, `sort` | ADATA filter by producers | `Cache-Control: max-age=120, s-maxage=1800, stale-while-revalidate=3600` |
| `/api/hlsproxy` | edge | `url`, optional `referer` | Proxies AnimePahe CDN m3u8 and segments | m3u8: `s-maxage=30`; segments: `s-maxage=3600` |
| `/api/imgproxy` | edge | `url` | Proxies images from allowlist | `Cache-Control: max-age=86400, immutable` |
| `/api/og` | edge | `title`, `description`, `image`, etc | Server-side OG image render | No cache headers set |
| `/api/recently-updated` | edge + dynamic | `page` | Zoro recent list + AniList + AniZip enrichment | `Cache-Control: no-store` |
| `/api/schedule` | edge | `date` | AniList schedule | No explicit cache |

## Server Actions and Utilities (Server-side Fetchers)

| File | What it fetches | Notes / cache |
| --- | --- | --- |
| `src/lib/anilistFetch.js` | AniList GraphQL POST | Optional Cloudflare KV cache via `getOptionalRequestContext` |
| `src/lib/Anilistfunctions.js` | AniList combined queries (home, schedule, search, etc) | KV caching with TTLs (1h to 12h) |
| `src/lib/AnilistUser.js` | AniList GraphQL (user data, notifications, list updates) | Uses user token, no cache |
| `src/actions/source.js` | Zoro episode sources, Aniflix embed URLs, AnimePahe sources | In-memory cache 5 min; parallel key racing |
| `src/actions/episode.js` | Zoro search, Zoro episode list, AniZip mapping, TMDB metadata | Redis cache for episodes; TMDB fallback for missing metadata |
| `src/lib/getData.js` | Zoro home, recent, schedule | Short timeouts; retries and fallback to `/home` |
| `src/utils/aniflixFetcher.js` | ADATA from GitHub; Aniflix server episode lists | In-memory + Redis (6h); per-folder TTL for episodes |
| `src/utils/animePaheFetcher.js` | AnimePahe API search, releases, play | Rotates base URLs; timeouts; no cache |
| `src/lib/recentEpisodesEnrichment.js` | Zoro anime info, AniList extras, AniZip mapping | Redis cache for AniZip + slug to AniList ID |
| `src/utils/tmdbFallback.js` | TMDB search, show details, season episodes | In-memory caches and failure backoff |
| `src/lib/partialRender.js` | AniZip mapping | Cached in IndexedDB/localStorage via `cacheManager` |
| `src/lib/rediscache.js` | Upstash REST API | Redis-like get/set/del wrapper |

## Server Component Fetches (App Router)

| File | Fetch target | Purpose |
| --- | --- | --- |
| `src/app/(home)/page.js` | AniList GraphQL + Zoro recent + AniZip + AniList extras | Build home data and cache in Redis |
| `src/app/anime/info/[...infoid]/page.js` | Zoro anime info (slug->AniList ID), AniList info | Resolve ID and fetch details (cache in Redis) |
| `src/app/anime/watch/[[...watchid]]/page.js` | AniZip mapping, Zoro anime info, internal `/api/aniflix/info` | Watch page data and metadata |
| `src/app/auth/login/page.js` | Firestore REST API | Referral metadata for OG |
| `src/app/profile/[username]/layout.js` | Firestore REST API | Profile metadata for OG |

## Client-side Fetches

| File | Fetch target | Purpose |
| --- | --- | --- |
| `src/components/videoplayer/PlayerComponent.js` | `/api/aniflix/prefetch`, `/api/animepahe/prefetch`, `https://api.ani.zip/mappings` | Prefetch servers; fill episode metadata |
| `src/components/videoplayer/PlayerComponentWithCache.js` | `/api/aniflix/prefetch` | Prefetch embeds for adjacent episodes |
| `src/components/home/Herosection.js` | `https://api.ani.zip/mappings` | Fetch clearlogo image for hero |
| `src/components/home/AniflixExclusivesCarousel.js` | `/api/exclusives` | Exclusive carousel data + localStorage cache |
| `src/components/home/GlobalNewlyAdded.js` | `/api/anilist/recently-added` | Infinite scroll for newly added global items |
| `src/components/home/NewOnAniflix.js` | `/api/aniflix/new` | New Aniflix entries |
| `src/components/home/EstimatedSchedule.js` | `/api/schedule?date=...` | Day schedule |
| `src/components/home/RecentEpisodes.js` | `/api/recently-updated`, `https://api.ani.zip/mappings` | Recent episodes list + fill missing AniZip data |
| `src/components/home/TopUpcomingSection.js` | `/api/anilist/upcoming` | Load more upcoming items |
| `src/components/search/Search.js` | `/api/aniflix/search` + `AdvancedSearch` server action | Blend AniList and Aniflix-only search |
| `src/components/AniflixRelatedCards.js` | `/api/aniflix/related` | Related/similar cards |
| `src/components/comments/GifPicker.js` | `https://api.giphy.com/v1/gifs/...` | GIF search/trending |
| `src/components/navbar/Feedbackform.js` | `https://formspree.io/f/mdoqwvbv` | Feedback submission |
| `src/app/profile/[username]/page.js` | `https://graphql.anilist.co` | Avatar list + banner search |

## SDK-based Network Calls (No direct `fetch`)

| Area | SDK | Purpose |
| --- | --- | --- |
| `src/lib/firestoreService.js`, `src/app/profile/...` | Firebase Firestore SDK | Profiles, comments, notifications, watch history, stats |
| `src/lib/firebase.js` | Firebase app config | Auth + Firestore + Storage |

## Cloudflare Worker (Optional Edge Cache Layer)

If deployed, `src/worker/index.ts` sits in front of the origin and caches `/api/*` routes using a two-level cache:
- L1: Cloudflare KV (fast, eventual consistency)
- L2: Upstash Redis (authoritative)

The worker also rate-limits `/api/*` by IP and can warm caches on a cron. See `wrangler.toml` for bindings.

## Cache Layers Summary

| Layer | Where | What it caches |
| --- | --- | --- |
| In-memory | `aniflixFetcher`, `animePaheFetcher`, `tmdbFallback`, `actions/source` | ADATA, AnimePahe sources, TMDB data, Zoro sources |
| Redis (Upstash) | `src/lib/rediscache.js` | ADATA, episode lists, AniZip mappings, AniList info |
| Cloudflare KV | `src/lib/anilistFetch.js`, Worker | AniList GraphQL responses and API routes |
| Next.js revalidate | `fetch(..., { next: { revalidate } })` | AniList, AniZip, Aniflix data |
| Browser sessionStorage | `getAniflixDataClient()` | ADATA client cache |
| Browser IndexedDB/localStorage | `src/lib/cacheManager.js` | Episode data, search results, player state |

## Flow Snapshots (Text Diagrams)

Home page (server):
User -> `/(home)` -> `GetMegaHomePageDataAnilist` -> AniList GraphQL
User -> `/(home)` -> `getRecentEpisodesByPage` -> Zoro `/recently-updated`
User -> `/(home)` -> `enrichRecentEpisodes` -> Zoro anime info -> AniList extras -> AniZip mapping
Result -> Redis cache `homepage_v15` -> Client via `HomeClient`

Search (client):
Search input -> `AdvancedSearch` (server action) -> AniList GraphQL
Search input -> `/api/aniflix/search` -> ADATA filter (aniflix-only)
Merge results -> UI list -> click -> `/anime/info/...`

Anime info (server + client):
Route `/anime/info/[id]`
If slug -> Zoro `/anime/{slug}` -> AniList ID
AniList ID -> `AnimeInfoAnilist` -> AniList GraphQL -> Redis cache
If Aniflix-only -> `getAniflixDataById` -> ADATA -> synthetic AniList-shaped object
Client -> Firestore (list status) -> render Details

Watch page (server + client):
Route `/anime/watch/...`
If Aniflix-only -> internal `/api/aniflix/info` -> ADATA -> synthetic data
Else -> AniList info (cached) + AniZip mapping (cached)
Client Player -> `/api/aniflix/prefetch` (Hindi servers) + `/api/animepahe/prefetch` (Beru) + Zoro sources via server action
If AnimePahe -> `/api/hlsproxy` rewrites m3u8/segments for CORS

Recently updated (client):
UI -> `/api/recently-updated` -> Zoro recent list
Server -> `enrichRecentEpisodes` -> AniList extras + AniZip mapping
Client -> AniZip mapping for missing items

Profile and notifications:
Profile layout (server) -> Firestore REST for OG metadata
Profile page (client) -> Firestore SDK real-time listeners
Notifications (client) -> Firestore SDK + AniList GraphQL (tokened)

## Known Gaps / Risks

1. `src/app/api/anilist/recently-added/route.js` imports `recentlyAdded` from `src/lib/anilistqueries.js`, but that query is not defined in the file. This route will fail at runtime unless the query is added.
2. `API_SUB` is defined in `.env` but not referenced in code.
3. MongoDB has been removed (`src/mongodb/db.js` is a stub) but `MONGODB_URI` remains in `.env`.
