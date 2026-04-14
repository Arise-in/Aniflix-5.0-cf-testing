# Aniflix Split Architecture — Local Setup Guide

This guide walks you through setting up both the Pages (UI) and Workers (API) projects locally for development.

## Prerequisites

- **Node.js 18+**: https://nodejs.org
- **Wrangler CLI**: `npm install -g wrangler`
- **Git**: For version control
- **Upstash account** (free tier works): https://upstash.com
- **Cloudflare account**: https://dash.cloudflare.com

## Project Structure

```
Arise/
├── aniflix-pages/        ← Next.js UI (Cloudflare Pages)
├── aniflix-workers/      ← API microservice (CloudflareWorkers + Hono)
├── src/                  ← Original root-level files (being phased out)
└── SETUP.md              ← This file
```

## Part 1: Setup Upstash Redis (Cache Backend)

The workers use Upstash Redis for caching episode data, anime metadata, and AniList responses.

### 1.1 Create Upstash Redis database

1. Go to https://console.upstash.com
2. Click "Create Database"
3. Select **Redis**:
   - **Region**: Choose closest to your deployment (e.g., `us-east-1` for US)
   - **Database name**: `aniflix-cache`
   - **Eviction Policy**: `Allkeys-LRU`
4. Click "Create"
5. Go to the database details
6. Click "REST API" tab
7. Copy the following:
   - `UPSTASH_REDIS_REST_URL` (e.g., `https://...upstash.io`)
   - `UPSTASH_REDIS_REST_TOKEN` (the auth token)

**Keep these values safe — you'll need them in the next steps.**

## Part 2: Setup aniflix-workers (Local Development)

### 2.1 Install and configure

```bash
cd aniflix-workers
npm install
```

### 2.2 Create `.dev.vars` file (local secrets)

This file is **NEVER committed** to git. It holds your secrets for local development.

```bash
cat > .dev.vars << 'EOF'
# Upstash Redis
UPSTASH_REDIS_REST_URL=https://your-db-url-from-upstash.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-token-here

# External APIs (get these from the respective platforms)
TMDB_API_KEY=
ANIFLIX_FILEMOON_API=
GPLINKS_API_TOKEN=
ADRINO_API_TOKEN=
ANIFLIX_RPMSHARE_API=
ANIME_EPISODE_API_SECRET=
EOF
```

Replace the values with actual keys. If you don't have certain keys, leave them empty (`KEY=`) — routes will handle missing env vars gracefully.

### 2.3 Run locally

```bash
npm run dev
# Output:
# ⛅ wrangler (version X.X.X)
# ▲ [wrangler] Listening at http://localhost:8787/
```

The worker is now running at `http://localhost:8787`.

### 2.4 Test it

```bash
# Health check
curl http://localhost:8787/

# Expected response:
# {"status":"ok","service":"aniflix-api","version":"2.0.0","timestamp":"..."}

# Test HLS proxy (will fail if URL is invalid, but shows the handler works)
curl 'http://localhost:8787/hls?url=https://example.com/stream.m3u8'

# Test image proxy
curl 'http://localhost:8787/img?url=https://example.com/image.jpg'
```

**✅ Workers setup complete!**

---

## Part 3: Setup aniflix-pages (Local Development)

### 3.1 Install dependencies

```bash
cd aniflix-pages
npm install
```

### 3.2 Create `.env.local` file

```bash
cp .env.example .env.local
```

### 3.3 Configure environment

Edit `.env.local` and set:

```bash
# Point to local worker (from Part 2)
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
NEXT_PUBLIC_PROXY_URI=http://localhost:8787/hls?url=
NEXT_PUBLIC_IMAGE_PROXY_URL=http://localhost:8787/img?url=

# Feature flags (adjust to your needs)
NEXT_PUBLIC_ENABLE_HINDI_DUBS=true
NEXT_PUBLIC_ENABLE_ANIMEPAHE=true
NEXT_PUBLIC_ENABLE_AI_FEATURES=false

# Add any other env vars from .env.example
AUTH_URL=http://localhost:3000
NEXTAUTH_URL=http://localhost:3000
```

### 3.4 Run locally

**Important: Keep the worker running in another terminal!**

```bash
npm run dev
# Output:
# ➜ Local: http://localhost:3000
```

Open http://localhost:3000 in your browser.

### 3.5 Test the full flow

1. Navigate to any page that fetches data (e.g., anime search, episodes)
2. Open DevTools → Network tab
3. Verify requests go to `http://localhost:8787/*` (not `http://localhost:3000/api/*`)
4. Check the worker terminal for cache hits (`✅ Cache HIT: ...`) and misses

**✅ Pages setup complete!**

---

## Part 4: Running Both Together

### Terminal Layout

**Terminal 1 — Worker API**
```bash
cd aniflix-workers
npm run dev
# Runs at http://localhost:8787
```

**Terminal 2 — Next.js Pages**
```bash
cd aniflix-pages
npm run dev
# Runs at http://localhost:3000
```

With both running:
- Pages UI: http://localhost:3000
- API Backend: http://localhost:8787
- Cache Backend: Upstash (production-grade, free tier)

---

## Part 5: Common Tasks

### Add a New Environment Variable

1. Add to `BOTH` `.env.example` files (in both folders)
2. For local dev:
   - **Workers**: Add to `.dev.vars`
   - **Pages**: Add to `.env.local`
3. For production:
   - **Workers**: `wrangler secret put VAR_NAME`
   - **Pages**: Add in Cloudflare Pages dashboard

### Test a New Worker Route

```bash
# With worker running...
curl 'http://localhost:8787/your/endpoint?param=value'

# Check cache behavior
curl 'http://localhost:8787/your/endpoint?param=value' # Second call
# Check worker logs for "✅ Cache HIT"
```

### View Live Worker Logs

```bash
cd aniflix-workers
npm run tail
# Shows real-time logs from deployed worker
```

### Build for Cloudflare Pages

```bash
cd aniflix-pages
npm run build:cf
# Creates .vercel/output/static/ directory
```

### Debug Cache Issues

Worker logs show which cache keys are being used:

```bash
# In worker logs you'll see:
# "⚠️ Cache MISS: episodes:121:sub — fetching fresh"
# "✅ Cache HIT: episodes:121:sub"
```

To manually flush a cache entry:

```bash
# Connect to Upstash Redis (via dashboard console)
DEL episodes:121:sub
```

---

## Part 6: Deployment (Production)

### Deploy Worker

```bash
cd aniflix-workers

# First time: set all secrets
wrangler secret put TMDB_API_KEY
wrangler secret put UPSTASH_REDIS_REST_URL
wrangler secret put UPSTASH_REDIS_REST_TOKEN
# ... etc for all secrets

# Deploy
npm run deploy
```

### Deploy Pages

```bash
cd aniflix-pages
npm run deploy
# Prompts for Cloudflare Pages project name (e.g., `aniflix-pages`)
```

### Configure DNS

In Cloudflare → DNS for `aniflix.in`:

```
Type    Name     Content
-----   ----     -------
CNAME   arise    aniflix-pages.pages.dev
CNAME   api      (auto-created by wrangler)
CNAME   proxy    (auto-created by wrangler)
```

---

## Part 7: Troubleshooting

### Worker won't start

```bash
cd aniflix-workers
npm run dev
# Check for syntax errors or missing dependencies
npm list
```

### "Redis not configured" warning

- Check `.dev.vars` exists and has `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`
- Verify the Upstash REST endpoint is correct
- Caching will be disabled if Redis is unavailable, but app continues to work

### Pages can't reach Worker

- Verify worker is running: `curl http://localhost:8787/`
- Check Pages `.env.local`: `NEXT_PUBLIC_API_BASE_URL=http://localhost:8787`
- Check browser DevTools → Network: Are requests going to `:8787`?

### API calls still going to `/api/*`

- Some components might not be updated yet
- Replace:
  ```js
  // OLD
  fetch('/api/anime/info')
  
  // NEW
  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.aniflix.in';
  fetch(`${API_BASE}/anime/info`)
  ```

### "Module not found" errors in worker

- Ensure files have `.js` extension: `import x from './file.js'` (not `./file`)
- Check relative paths in imports (use `../../lib/cache.js`)

### 502 errors from proxies

- **HLS proxy**: Check if stream URL is valid
- **Image proxy**: Check if image URL has CORS enabled or try different image

---

## Next Steps

1. **Migrate existing API routes** from `src/app/api/*` to `aniflix-workers/src/routes/*`
   - See `MIGRATION_GUIDE.md` in `aniflix-workers/` for detailed instructions

2. **Update all fetch calls** in Pages to use the new API base URL
   - Use `NEXT_PUBLIC_API_BASE_URL` environment variable

3. **Test thoroughly** in local dev before deploying to production

4. **Set up CI/CD** (optional but recommended) to auto-deploy on git push

---

## Support & Documentation

- **Hono**: https://hono.dev
- **Cloudflare Workers**: https://developers.cloudflare.com/workers/
- **Next.js**: https://nextjs.org/docs
- **Upstash Redis**: https://upstash.com/docs
- **This project**: See `README.md` in respective folders
