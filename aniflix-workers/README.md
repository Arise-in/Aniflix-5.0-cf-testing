# Aniflix — Workers (API + Proxy)

Cloudflare Workers project using Hono. Handles all API routes and HLS/image proxies for Aniflix.

**Deployed to:**
- `api.aniflix.in` — All API endpoints
- `proxy.aniflix.in/hls` — HLS stream proxy
- `proxy.aniflix.in/img` — Image proxy with CF edge caching

## Architecture

- **Framework**: Hono (lightweight router for Workers)
- **Cache**: Upstash Redis (5 min for episodes, 1 hour for metadata, 10 min for AniList)
- **Deploy Target**: Cloudflare Workers
- **No database queries** — all external APIs cached

## Local Development

### Prerequisites

- Node.js 18+
- Cloudflare Wrangler CLI (`npm install -g wrangler`)
- Upstash Redis account (free tier works)

### Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.dev.vars` for local secrets (never commit this):
   ```bash
   cp .env.example .dev.vars
   ```

3. Fill in `.dev.vars` with real values:
   ```
   TMDB_API_KEY=your_actual_key
   UPSTASH_REDIS_REST_URL=https://...
   UPSTASH_REDIS_REST_TOKEN=your_token
   ANIFLIX_FILEMOON_API=your_key
   GPLINKS_API_TOKEN=your_token
   ADRINO_API_TOKEN=your_token
   ANIFLIX_RPMSHARE_API=your_key
   ANIME_EPISODE_API_SECRET=your_secret
   ```

4. Add `.dev.vars` to `.gitignore` (already done):
   ```bash
   echo ".dev.vars" >> .gitignore
   ```

5. Run locally:
   ```bash
   npm run dev
   # Starts at http://localhost:8787
   ```

### Test locally

```bash
# Health check
curl http://localhost:8787/

# Test HLS proxy (returns 404 if URL is invalid, but shows it works)
curl 'http://localhost:8787/hls?url=https://example.com/stream.m3u8'

# Test image proxy
curl 'http://localhost:8787/img?url=https://example.com/image.jpg'
```

## Deploy to Cloudflare

### First-time setup (one terminal session)

```bash
# Login to Cloudflare
wrangler login

# Set secrets (wrangler will prompt for each value — copy-paste each one)
wrangler secret put TMDB_API_KEY
wrangler secret put UPSTASH_REDIS_REST_URL
wrangler secret put UPSTASH_REDIS_REST_TOKEN
wrangler secret put ANIFLIX_FILEMOON_API
wrangler secret put GPLINKS_API_TOKEN
wrangler secret put ADRINO_API_TOKEN
wrangler secret put ANIFLIX_RPMSHARE_API
wrangler secret put ANIME_EPISODE_API_SECRET
# (repeat for any other secrets in wrangler.toml [vars])
```

### Deploy

```bash
npm run deploy
```

This publishes the worker to Cloudflare and routes it to the DNS names configured in `wrangler.toml`.

### Monitor live logs

```bash
npm run tail
```

## Caching Strategy

| Endpoint | Cache TTL | Where |
|----------|-----------|-------|
| Episode lists | 5 min | Upstash Redis |
| Anime metadata | 1 hour | Upstash Redis |
| AniList GraphQL | 10 min | Upstash Redis |
| Schedule/upcoming | 30 min | Upstash Redis |
| Images | 24 hours | Cloudflare Edge |
| HLS streams | never | stream passthrough |
| OG images | 1 hour | CF Edge |

Cache keys use format: `{route}:{param1}:{param2}` (e.g., `episodes:123:sub`)

## API Routes

### Anime Metadata
- `GET /anime/episodes?id=123` — Episode list for anime ID
- `GET /anime/info?id=123` — Full anime metadata
- `GET /anime/sources?id=123` — Available source links
- `GET /anime/logo?id=123` — Logo image URL
- `GET /anime/stats?id=123` — View/rating stats

### Aniflix Internal
- `GET /aniflix/latest` — Latest Hindi dubbed releases
- `GET /aniflix/new` — New this week
- `GET /aniflix/search?q=bleach` — Search anime
- `GET /aniflix/match?name=Attack%20on%20Titan` — Fuzzy match to AniList ID
- `GET /aniflix/related?id=123` — Related anime
- `GET /aniflix/prefetch?id=123` — Pre-load episode data

### AniList Integration
- `POST /anilist/proxy` — GraphQL proxy to AniList (with caching)
- `GET /anilist/upcoming` — Upcoming anime
- `GET /anilist/recently-added` — Recently added Hindi dubs

### External Sources
- `GET /animepahe/prefetch?id=123` — Fetch from AnimePahe

### Utilities
- `GET /ai` — AI features
- `GET /schedule` — Release schedule
- `GET /download` — Download management
- `GET /og` — Open Graph image generation
- `GET /aniskip` — Skip intro/outro data
- `GET /watch-bundle` — Watch history + progress bundle
- `GET /economy/shorten` — URL shortening (GPLinks)

### Proxies
- `GET /hls?url=...` — HLS stream proxy (no cache, streams directly)
- `GET /img?url=...` — Image proxy (24h CF edge cache)

## Adding a New Route

1. Create route file in `src/routes/yourroute/index.js`:
   ```js
   import { Hono } from 'hono';
   import { cachedFetch } from '../../lib/cache.js';
   import { CORS_HEADERS } from '../../lib/cors.js';

   const app = new Hono();

   app.get('/', async (c) => {
     const param = c.req.query('param');
     if (!param) return c.json({ error: 'param required' }, 400);

     const data = await cachedFetch(
       c.env,
       `yourroute:${param}`,
       async () => {
         const res = await fetch(`https://api.example.com/data?param=${param}`);
         if (!res.ok) throw new Error(`API error: ${res.status}`);
         return res.json();
       },
       300  // TTL in seconds
     );

     return c.json(data, 200, {
       'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
       ...CORS_HEADERS,
     });
   });

   export default app;
   ```

2. Register in `src/index.js`:
   ```js
   import yourRoute from './routes/yourroute/index.js';
   app.route('/yourroute', yourRoute);
   ```

3. Test locally: `curl http://localhost:8787/yourroute?param=value`

## Environment Variables

Required secrets (set via `wrangler secret put`):
- `TMDB_API_KEY`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `ANIFLIX_FILEMOON_API`
- `GPLINKS_API_TOKEN`
- `ADRINO_API_TOKEN`
- `ANIFLIX_RPMSHARE_API`
- `ANIME_EPISODE_API_SECRET`

Available in code via `c.env.SECRET_NAME`.

For local dev, these are read from `.dev.vars` (never commit).

## Security Notes

- ✅ Secrets never in code or wrangler.toml
- ✅ CORS headers allow `*` (proxies must validate on client side)
- ✅ HLS proxy streams directly (no buffering)
- ✅ Image proxy uses 24h cache with revalidation
- ⚠️ GitHub Actions should use GitHub Secrets for deployment

## Troubleshooting

### Worker not starting
```bash
npm run dev
# Check output for syntax errors
```

### Cache hits not working
1. Check Redis connection: `c.env.UPSTASH_REDIS_REST_URL` is set?
2. Check TTL values in route files
3. Manually check cache: `wrangler redis get key-name` (future: need CLI support)

### 502 errors from proxy
- HLS: Check if upstream URL is valid
- Images: Check CORS on origin server

## Support

- **Pages issues**: See `../aniflix-pages/README.md`
- **Cloudflare docs**: https://developers.cloudflare.com/workers/
- **Hono docs**: https://hono.dev/
- **Upstash docs**: https://upstash.com/docs
