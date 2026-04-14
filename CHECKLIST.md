# Aniflix Split Architecture — Implementation Checklist

This checklist tracks the migration from monolithic `/api` to split Cloudflare architecture.

## ✅ Completed (By Copilot)

- [x] **Secrets security** — Updated `.gitignore`, created `.env.example`, removed .env tracking
- [x] **Folder structure** — Created `aniflix-pages/` and `aniflix-workers/` with proper configs
- [x] **Workers core setup** — Hono router, CORS, Redis cache library, proxy routes
- [x] **Pages config** — Removed `/api` folder, created `wrangler.toml` and build scripts
- [x] **Documentation** — SETUP.md, MIGRATION_GUIDE.md, README files for both projects
- [x] **API utility** — Created `anifrixAPI.js` helper for Pages
- [x] **Canvas fallback** — Updated `extractDominantColor` to handle Edge runtime
- [x] **Example routes** — Created `/anime/episodes` and `/aniflix/search` patterns
- [x] **Local dev scripts** — Package.json scripts for dev, build, deploy

---

## 🔲 TODO — Route Migration (Major Task)

### Prerequisite: Test Local Setup
**Before starting route migration, test the basic setup:**

```bash
# Terminal 1
cd aniflix-workers && npm install && npm run dev
# Should see: ⛅ wrangler ... Listening at http://localhost:8787/

# Terminal 2
cd aniflix-pages && npm install
cat > .env.local << 'EOF'
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
NEXT_PUBLIC_PROXY_URI=http://localhost:8787/hls?url=
NEXT_PUBLIC_IMAGE_PROXY_URL=http://localhost:8787/img?url=
NEXT_PUBLIC_ENABLE_HINDI_DUBS=true
NEXT_PUBLIC_ENABLE_ANIMEPAHE=true
EOF
npm run dev
# Should see Pages at http://localhost:3000
```

**Status**: [ ] Local setup working

---

### Route Migration Tasks

Using docs at: `aniflix-workers/MIGRATION_GUIDE.md`

#### Phase 1: Core Anime Routes (High Priority)

- [ ] **Migrate `/anime/episodes`**
  - [ ] Copy logic from `src/app/api/anime/episodes/route.js` 
  - [ ] Create `aniflix-workers/src/routes/anime/episodes.js` (template exists)
  - [ ] Register in `aniflix-workers/src/index.js`
  - [ ] Update Pages fetch calls: `grep -r '/api/anime/episodes' aniflix-pages/src`
  - [ ] Test: `curl http://localhost:8787/anime/episodes?id=123`

- [ ] **Migrate `/anime/info`**
  - [ ] Create `aniflix-workers/src/routes/anime/info.js`
  - [ ] Add cache logic (TTL: 1 hour)
  - [ ] Update Pages file: `aniflix-pages/src/app/anime/info/[...infoid]/DetailsContainer.js` (line 145)

- [ ] **Migrate `/anime/sources`**
  - [ ] Create `aniflix-workers/src/routes/anime/sources.js`
  - [ ] Cache TTL: 1 hour

- [ ] **Migrate `/anime/logo`**
  - [ ] Create `aniflix-workers/src/routes/anime/logo.js`
  - [ ] Found in: `aniflix-pages/src/components/home/Herosection.js` (line 305)

- [ ] **Migrate `/anime/stats`**
  - [ ] Create `aniflix-workers/src/routes/anime/stats.js`
  - [ ] Cache TTL: 1 hour

#### Phase 2: Aniflix Internal Routes (Medium Priority)

- [ ] **Migrate `/aniflix/latest`**
  - [ ] Create route with cache TTL: 5 min
  - [ ] Update: `aniflix-pages/src/components/home/NewOnAniflix.js` (line 151)

- [ ] **Migrate `/aniflix/new`**
  - [ ] Create route with cache TTL: 5 min

- [ ] **Migrate `/aniflix/search`** (template exists)
  - [ ] Copy logic from original `/api/aniflix/search`
  - [ ] Cache TTL: 10 min

- [ ] **Migrate `/aniflix/match`**
  - [ ] Create route with cache TTL: 1 hour

- [ ] **Migrate `/aniflix/related`**
  - [ ] Create route with cache TTL: 1 hour

- [ ] **Migrate `/aniflix/prefetch`**
  - [ ] Create route with cache TTL: 5 min
  - [ ] Update: `aniflix-pages/src/components/videoplayer/PlayerComponent.js` (line 333)

#### Phase 3: AniList Integration (Medium Priority)

- [ ] **Migrate `/anilist/proxy`** (GraphQL proxy)
  - [ ] Create `aniflix-workers/src/routes/anilist/proxy.js`
  - [ ] Use `hashQuery()` helper for cache keys
  - [ ] Cache TTL: 10 min
  - [ ] Update: `aniflix-pages/src/app/profile/[username]/page.js` (lines 635, 686, 742)

- [ ] **Migrate `/anilist/upcoming`**
  - [ ] Create route with cache TTL: 30 min
  - [ ] Update: `aniflix-pages/src/components/home/TopUpcomingSection.js` (line 117)

- [ ] **Migrate `/anilist/recently-added`**
  - [ ] Create route with cache TTL: 30 min

#### Phase 4: Utility Routes (Lower Priority)

- [ ] **Migrate `/animepahe/prefetch`**
  - [ ] Create route (keep in workers per PRD)
  - [ ] Cache TTL: 5 min
  - [ ] Update: `aniflix-pages/src/components/videoplayer/PlayerComponent.js` (line 411)

- [ ] **Migrate `/ai`**
  - [ ] Create `aniflix-workers/src/routes/ai/index.js`
  - [ ] Update: `aniflix-pages/src/components/ai/AIConsole.js` (line 176)
  - [ ] Update: `aniflix-pages/src/components/ai/AIPage.jsx` (line 548)

- [ ] **Migrate `/schedule`**
  - [ ] Create route with cache TTL: 30 min
  - [ ] Update: `aniflix-pages/src/components/home/EstimatedSchedule.js` (line 49)

- [ ] **Migrate `/aniskip`**
  - [ ] Create route with cache TTL: 1 week
  - [ ] Update: `aniflix-pages/src/components/videoplayer/PlayerComponent.js` (line 784)

- [ ] **Migrate `/download`**
  - [ ] Create route

- [ ] **Migrate `/og`** (OG image generation)
  - [ ] Create route with cache TTL: 1 hour

- [ ] **Migrate `/watch-bundle`**
  - [ ] Create route

- [ ] **Migrate `/economy/shorten`**
  - [ ] Create route (no caching — direct API pass-through)
  - [ ] Update: `aniflix-pages/src/app/economy/page.js` (line 180)

#### Phase 5: Special Cases (Lower Priority)

- [ ] **Migrate `/beru/player-frame`**
  - [ ] Status: Check if still needed
  - [ ] Update: `aniflix-pages/src/components/videoplayer/BeruFramePlayer.js` (line 255)

- [ ] **Migrate `/home/section`**
  - [ ] Status: Check if needed
  - [ ] Update: `aniflix-pages/src/components/home/MovieCards.js` (line 42)
  - [ ] Update: `aniflix-pages/src/components/home/SegmentedAnimeSection.js` (line 80)

- [ ] **Migrate `/recently-updated`**
  - [ ] Status: Check if needed
  - [ ] Update: `aniflix-pages/src/components/home/RecentEpisodes.js` (lines 945, 994)

- [ ] **Migrate `/exclusives`**
  - [ ] Status: Check if needed
  - [ ] Update: `aniflix-pages/src/app/profile/[username]/page.js` (line 351)

- [ ] **Migrate `/uploads/image`**
  - [ ] Status: Might be server-side only
  - [ ] Update: `aniflix-pages/src/lib/firestoreService.js` (line 279)

---

## 🔲 TODO — Pages App Updates

### Update All Fetch Calls

Use the new API base URL throughout Pages:

```bash
# Search for all internal API calls still using /api/
grep -r 'fetch.*\/api\/' aniflix-pages/src --include="*.js" --include="*.tsx" --include="*.jsx" -l

# For each file found, replace:
# OLD: fetch('/api/anime/info?...')
# NEW: const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.aniflix.in';
#      fetch(`${API}/anime/info?...`)
```

**Key files to update:**
1. [x] `aniflix-pages/src/lib/anifrixAPI.js` — Helper created
2. [ ] All component files using `/api/` calls (20+ files from grep results)

**Status**: [ ] All fetch calls updated

### Canvas/Edge Runtime Compatibility

- [x] Updated `EpImgContent.js` with canvas fallback
- [ ] Test other canvas usages:
  - [ ] `NewOnAniflix.js` — Line 81 (canvas.getContext)
  - [ ] `RecentEpisodes.js` — Line 349 (canvas.getContext)
  - [ ] `WatchInfoSection.js` — Lines 1735, 1737 (canvas.getContext)
  - [ ] `WatchAnimeInfo.js` — Lines 368, 370 (canvas.getContext)
  - [ ] `JwAmbientCanvas.js` — Line 427 (canvas.getContext)

**Status**: [ ] All canvas code handles Edge runtime

---

## 🔲 TODO — Testing & QA

- [ ] **Local Development Test**
  - [ ] Both worker and pages running
  - [ ] Pages loads at `http://localhost:3000`
  - [ ] API calls go to `http://localhost:8787/*`
  - [ ] Cache hits show in worker logs
  - [ ] No CORS errors in browser console

- [ ] **Route Testing** (per phase)
  - [ ] [ ] Phase 1 routes working
  - [ ] [ ] Phase 2 routes working
  - [ ] [ ] Phase 3 routes working
  - [ ] [ ] Phase 4 routes working
  - [ ] [ ] Phase 5 routes working

- [ ] **Cache Validation**
  - [ ] Cache keys are unique per request
  - [ ] TTLs are appropriate
  - [ ] Cache hits reduce API calls
  - [ ] Stale-while-revalidate working

- [ ] **Error Handling**
  - [ ] API errors handled gracefully
  - [ ] Missing env vars don't crash worker
  - [ ] Network timeouts handled
  - [ ] CORS errors checked

---

## 🔲 TODO — Production Deployment

### Secrets Setup

- [ ] Rotate all leaked tokens (see .env.example for list)
- [ ] Create Cloudflare Wrangler secrets:
  ```bash
  wrangler secret put TMDB_API_KEY
  wrangler secret put UPSTASH_REDIS_REST_URL
  wrangler secret put UPSTASH_REDIS_REST_TOKEN
  # ... etc for all secrets
  ```

### Deployment

- [ ] **Deploy Workers**
  ```bash
  cd aniflix-workers && npm run deploy
  ```
  
- [ ] **Deploy Pages**
  ```bash
  cd aniflix-pages && npm run deploy
  ```

- [ ] **Configure DNS**
  - [ ] Add CNAME records in Cloudflare DNS
  - [ ] Test: `arise.aniflix.in`, `api.aniflix.in`, `proxy.aniflix.in`

- [ ] **Verify Production**
  - [ ] Pages loads at `https://arise.aniflix.in`
  - [ ] API works at `https://api.aniflix.in`
  - [ ] Proxy works at `https://proxy.aniflix.in/hls?url=...`
  - [ ] Cache is functional
  - [ ] No errors in Cloudflare logs

---

## 📊 Progress Breakdown

```
Completed:       ████████░░░░░░░░░░ ~40%
Route Migration: ░░░░░░░░░░░░░░░░░░  0%
Testing:         ░░░░░░░░░░░░░░░░░░  0%
Deployment:      ░░░░░░░░░░░░░░░░░░  0%
```

---

## 🎯 Recommended Order

1. **Start**: Local setup test (ensure both run)
2. **Core**: Migrate Phase 1 routes (anime metadata)
3. **API**: Migrate Phase 2-3 (Aniflix + AniList)
4. **Utilities**: Migrate Phase 4-5 as needed
5. **Pages**: Update all remaining fetch calls
6. **Testing**: Full local test cycle
7. **Deploy**: Create secrets and deploy to production

---

## 📝 Notes

- **Keep local setup running** during migration — test each route as you complete it
- **Use MIGRATION_GUIDE.md** as reference for route conversion pattern
- **Check SETUP.md** if local dev breaks
- **Monitor cache behavior** in worker logs (`npm run tail` when deployed)
- **Don't commit `.dev.vars`** — add to `.gitignore` if not already there

---

## Questions?

Refer to:
- **SETUP.md** — Local development setup
- **MIGRATION_GUIDE.md** — Route conversion details
- **README.md** (in each folder) — Project-specific info
