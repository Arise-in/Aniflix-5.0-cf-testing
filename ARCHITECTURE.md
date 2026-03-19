# Arise Architecture

## Overview

Arise is a Next.js 14 App Router application for anime discovery and playback. The app combines multiple upstream providers behind internal API routes so the UI only consumes normalized data.

The current source of truth for AnimePahe is the local library at `src/lib/pahe/index.js`. The app no longer relies on the old external AnimePahe worker API for normal playback.

## Runtime Layers

### App and UI

- `src/app`
  App Router pages, layouts, loading states, route handlers, and metadata.
- `src/components`
  Home page sections, player UI, catalog/search, auth/profile, and provider bootstrapping.

### Internal API Layer

- `src/app/api/anime/episodes/route.js`
  Aggregates episode data from AniZip, Aniflix, HiAnime/Zoro, and AnimePahe.
- `src/app/api/anime/sources/route.js`
  Resolves normalized playable sources and downloads for one episode.
- `src/app/api/watch-bundle/route.js`
  Watch-page bundle endpoint.
- `src/app/api/aniflix/*`
  ADATA search, match, metadata, episode listing, related titles, and prefetch helpers.
- `src/app/api/animepahe/prefetch/route.js`
  AnimePahe prefetch endpoint.
- `src/app/api/recently-updated/route.js`
  Recent episode feed.
- `src/app/api/schedule/route.js`
  Schedule endpoint.
- `src/app/api/download/route.js`
  Provider-backed download/source forwarding.
- `src/app/api/hlsproxy/route.js`
  HLS proxy.
- `src/app/api/imgproxy/route.js`
  Remote image proxy.
- `src/app/api/og/route.js`
  Dynamic OG image generation.
- `src/app/api/auth/*`
  Session and NextAuth routes.

### Provider Layer

- `src/lib/pahe/index.js`
  Local AnimePahe client. Handles search, release pages, pahe links, kwik resolution, direct mp4 links, and derived m3u8 links.
- `src/utils/animePaheFetcher.js`
  App-facing AnimePahe adapter that preserves the shape expected elsewhere in the app.
- `src/utils/aniflixFetcher.js`
  Loads the ADATA dataset and fetches Filemoon, RpmShare, and Cloudio episode folders.
- `src/lib/getData.js`
  Home/schedule/recent fetching from HiAnime/Zoro.
- `src/actions/source.js`
  Server-side source resolution for watch/player flows.
- `src/actions/episode.js`
  Server-side episode helpers and provider lookups.
- `src/utils/tmdbFallback.js`
  Metadata fallback for missing episode-level data.

### State and Cache Layer

- `src/lib/store.js`
  Zustand store for watch/player state.
- `src/lib/cacheManager.js`
  Browser-side cache abstraction for bundles, episode data, search, and player state.
- `src/lib/episodeBundleClient.js`
  Client fetch/cache wrapper for `/api/anime/episodes`.
- `src/lib/watchBundle.js`
  Bundle shaping utilities.
- `src/lib/rediscache.js`
  Upstash Redis helper used by server routes.
- `src/lib/recentEpisodesEnrichment.js`
  AniZip/AniList enrichment for recent episode cards.
- `src/lib/clientRouter.js`
  Client-side route helpers for watch navigation.
- `src/lib/partialRender.js`
  Partial rendering helpers for fast episode switching.

### Playback Layer

- `src/components/videoplayer/PlayerComponentWithCache.js`
  Main watch-page wrapper for caching, bundle prefetching, and route state.
- `src/components/videoplayer/PlayerComponent.js`
  Provider selection, source switching, metadata sync, and watch progress persistence.
- `src/components/videoplayer/VidstackPlayer/*`
  Vidstack player implementation and controls.

## Request Flow

### Home

1. Home page fetches AniList data and recent episode data.
2. Recent items are enriched with AniZip metadata and provider mappings.
3. UI renders from normalized internal data.

### Watch

1. Watch route resolves anime identity and initial metadata.
2. Client requests `/api/anime/episodes` for the episode bundle.
3. Bundle merges AniZip, Aniflix, HiAnime/Zoro, and AnimePahe episode data.
4. Player requests `/api/anime/sources` for the selected episode.
5. `/api/anime/sources` returns grouped streams, direct downloads, and mp4 mirrors by language.

### AnimePahe

1. Title matching and session discovery happen inside `src/lib/pahe/index.js`.
2. Episode links are built as `pahe://episode?...`.
3. Play/download pages are parsed directly inside the app.
4. Kwik access resolution returns direct mp4 links.
5. m3u8 links are derived from the resolved vault path when available.

## Provider Model

### HiAnime / Zoro

- Used for English/sub-oriented episode lists and sources.
- Configured through `ZORO_KEY_*_URL`.
- Episode lookup now deduplicates titles and resolves candidate title searches in parallel so one bad title no longer blocks the whole lookup path.

### Aniflix

- Dataset source is ADATA.
- Hindi providers are split into `Filemoon`, `RpmShare`, and `Cloudio`.
- Folder IDs are resolved from the matched ADATA entry, then episodes are fetched per provider.

### AnimePahe

- Uses the local `pahe` library only.
- Fallback domains come from `ANIMEPAHE_DOMAINS` plus built-in defaults such as `animepahe.si`, `animepahe.com`, and `animepahe.org`.

## Cache Model

- Redis caches server-side bundle and provider responses.
- Browser cache stores watch bundles, episode data, and player state for fast switching.
- Watch navigation prefetches nearby episodes to reduce repeat source resolution work.
- Proxy routes use short-lived cache headers for HLS and longer-lived headers for static media.

## Configuration

Main env groups:

- Provider endpoints:
  `ZORO_KEY_*_URL`, `ANIFLIX_*`, `ANIMEPAHE_DOMAINS`
- Site/auth:
  `NEXT_PUBLIC_SITE_URL`, `NEXTAUTH_*`, `AUTH_*`
- Cache:
  `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- Metadata:
  `ANILIST_CLIENT_ID`, `ANILIST_CLIENT_SECRET`, `TMDB_API_KEY`
- Firebase:
  `NEXT_PUBLIC_FIREBASE_*`

## Cloudflare Runtime

- `wrangler.toml`
  Root Cloudflare Pages and edge cache configuration.
- `src/worker/`
  Worker-related source that still belongs to the current app runtime.

The old standalone `worker/` AnimePahe project has been removed. AnimePahe playback logic now lives in `src/lib/pahe/index.js`.
