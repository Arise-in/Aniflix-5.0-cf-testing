# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `yarn dev` - Start development server (Next.js 14 App Router)
- `yarn test` - Run tests using Node.js test runner (`node --test 'src/**/*.test.js'`)
- `yarn build` - Build for production
- `yarn build:cf` - Build and prepare for Cloudflare Pages deployment
- `yarn preview:cf` - Preview Cloudflare Pages deployment locally
- ESLint: Built into Next.js (`eslint-config-next`)

## Code Architecture & Structure

### High-Level Architecture
Arise follows a layered architecture for anime streaming with multi-provider fallback:

1. **App & UI Layer** (`src/app/`, `src/components/`)
   - Next.js 14 App Router for routing and layouts
   - React components for UI, Vidstack-based player
   - Route groups: `(home)`, `anime/`, `admin/`, `api/`

2. **Internal API Layer** (`src/app/api/`)
   - Normalized endpoints aggregating data from multiple providers:
     - `/api/anime/episodes` - Episode bundle (AniZip, Aniflix, HiAnime/Zoro, AnimePahe)
     - `/api/anime/sources` - Playable sources and downloads
     - Provider-specific routes: `/api/aniflix/*`, `/api/animepahe/*`
     - Proxy routes: HLS, image, OG generation, download forwarding
     - Auth routes: NextAuth integration (`/api/auth/*`)

3. **Provider Layer**
   - **HiAnime/Zoro**: English/sub-oriented sources (`src/lib/getData.js`)
   - **Aniflix**: Hindi sources via ADATA dataset (`src/utils/aniflixFetcher.js`)
   - **AnimePahe**: Local client (`src/lib/pahe/index.js`) with adapter (`src/utils/animePaheFetcher.js`)
   - No external worker dependency - playback logic is entirely client-side

4. **State & Cache Layer** (`src/lib/`)
   - Zustand store (`store.js`) for watch/player state
   - Browser cache abstraction (`cacheManager.js`, `episodeBundleClient.js`)
   - Upstash Redis helper (`rediscache.js`) for server-side caching
   - Client routers, bundle utilities, enrichment logic

5. **Playback Layer** (`src/components/videoplayer/`)
   - Main player with caching and prefetching (`PlayerComponentWithCache.js`)
   - Provider selection, source switching, progress persistence (`PlayerComponent.js`)
   - Vidstack implementation with custom controls

### Key Technical Details
- **TypeScript** with path mapping: `@/*` → `src/*`
- **Styling**: Tailwind CSS with module CSS fallback
- **Environment**: Provider endpoints, Firebase/Upstash/TMDB keys, NextAuth secrets
- **Testing**: Node.js native test runner with `.test.js` files (see `src/lib/*.test.js`)
- **Build**: Next.js with PWA via `@ducanh2912/next-pwa`, Cloudflare integration via `@cloudflare/next-on-pages`

### Provider Fallback System
The app guarantees availability through cascading provider fallback:
1. English sources: HiAnime → Zoro
2. Hindi sources: Aniflix ADATA → Filemoon/RpmShare/Cloudio
3. Local AnimePahe engine: Direct MP4 resolution, no external worker
4. Metadata enrichment: AniZip + TMDB for canonical data

This architecture allows the UI to consume only normalized data from internal APIs while providers handle complexity behind the scenes.