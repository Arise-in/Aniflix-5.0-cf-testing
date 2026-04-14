# Aniflix Split Architecture — Migration Guide

This document explains how to migrate API routes from the original monolithic `/api` folder to the new Cloudflare Workers structure.

## Overview

**Before (Monolithic)**
```
src/app/api/anime/info/route.js
src/app/api/aniflix/search/route.js
src/app/api/ai/route.js
```

**After (Split)**
```
aniflix-pages/src/...  ← UI only, no API routes
aniflix-workers/src/routes/anime/info.js
aniflix-workers/src/routes/aniflix/search.js
aniflix-workers/src/routes/ai/index.js
```

## Step 1: Copy Route Logic to Worker

Take your existing Next.js API route:

```javascript
// OLD: src/app/api/anime/info/route.js
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  
  if (!id) return new Response(JSON.stringify({ error: 'id required' }), { status: 400 });
  
  const data = await fetch(`https://upstream-api.com/info?id=${id}`);
  return Response.json(await data.json());
}
```

## Step 2: Convert to Hono Format

Convert Next.js API route to Hono router:

```javascript
// NEW: aniflix-workers/src/routes/anime/info.js
import { Hono } from 'hono';
import { cachedFetch } from '../../lib/cache.js';
import { CORS_HEADERS } from '../../lib/cors.js';

const app = new Hono();

app.get('/', async (c) => {
  const id = c.req.query('id');
  
  if (!id) {
    return c.json({ error: 'id required' }, 400, CORS_HEADERS);
  }

  try {
    const data = await cachedFetch(
      c.env,
      `info:${id}`,
      async () => {
        const res = await fetch(`https://upstream-api.com/info?id=${id}`);
        if (!res.ok) throw new Error(`API error: ${res.status}`);
        return res.json();
      },
      3600  // Cache TTL: 1 hour
    );

    return c.json(data, 200, {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=60',
      ...CORS_HEADERS,
    });
  } catch (err) {
    console.error(`Error fetching info:`, err.message);
    return c.json(
      { error: 'Failed to fetch anime info', details: err.message },
      502,
      CORS_HEADERS
    );
  }
});

export default app;
```

## Step 3: Key Conversion Points

### Request Parameters
- **Next.js**: `searchParams.get('id')`
- **Hono**: `c.req.query('id')`

### Response
- **Next.js**: `Response.json(...)`
- **Hono**: `c.json(...)`

### Environment Variables
- **Next.js**: `process.env.VARIABLE`
- **Hono/Workers**: `c.env.VARIABLE`

### Method Detection
- **Next.js**: `request.method`
- **Hono**: `c.req.method`

## Step 4: Register Route in index.js

Add to `aniflix-workers/src/index.js`:

```javascript
import animeInfo from './routes/anime/info.js';

// Register the route
app.route('/anime/info', animeInfo);
```

## Step 5: Update Frontend Fetch Calls

Replace all occurrences in `aniflix-pages/`:

```javascript
// BEFORE
const res = await fetch(`/api/anime/info?id=${id}`);

// AFTER
import { fetchAPI } from '@/lib/anifrixAPI';
const res = await fetchAPI('/anime/info', {}, { id });
```

Or use the helper directly:

```javascript
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.aniflix.in';
const res = await fetch(`${API_BASE}/anime/info?id=${id}`);
```

## Route Mapping

### Anime Metadata

| Endpoint | Old Location | New Location | TTL |
|----------|--------------|--------------|-----|
| `/anime/episodes` | `src/app/api/anime/episodes/route.js` | `aniflix-workers/src/routes/anime/episodes.js` | 5 min |
| `/anime/info` | `src/app/api/anime/info/route.js` | `aniflix-workers/src/routes/anime/info.js` | 1 hour |
| `/anime/sources` | `src/app/api/anime/sources/route.js` | `aniflix-workers/src/routes/anime/sources.js` | 1 hour |
| `/anime/logo` | `src/app/api/anime/logo/route.js` | `aniflix-workers/src/routes/anime/logo.js` | 1 hour |
| `/anime/stats` | `src/app/api/anime/stats/route.js` | `aniflix-workers/src/routes/anime/stats.js` | 1 hour |

### Aniflix Internal

| Endpoint | Old Location | New Location | TTL |
|----------|--------------|--------------|-----|
| `/aniflix/latest` | `src/app/api/aniflix/latest/route.js` | `aniflix-workers/src/routes/aniflix/latest.js` | 5 min |
| `/aniflix/new` | `src/app/api/aniflix/new/route.js` | `aniflix-workers/src/routes/aniflix/new.js` | 5 min |
| `/aniflix/search` | `src/app/api/aniflix/search/route.js` | `aniflix-workers/src/routes/aniflix/search.js` | 10 min |
| `/aniflix/match` | `src/app/api/aniflix/match/route.js` | `aniflix-workers/src/routes/aniflix/match.js` | 1 hour |
| `/aniflix/related` | `src/app/api/aniflix/related/route.js` | `aniflix-workers/src/routes/aniflix/related.js` | 1 hour |
| `/aniflix/prefetch` | `src/app/api/aniflix/prefetch/route.js` | `aniflix-workers/src/routes/aniflix/prefetch.js` | 5 min |

### AniList

| Endpoint | Old Location | New Location | TTL |
|----------|--------------|--------------|-----|
| `/anilist/proxy` | `src/app/api/anilist/proxy/route.js` | `aniflix-workers/src/routes/anilist/proxy.js` | 10 min |
| `/anilist/upcoming` | `src/app/api/anilist/upcoming/route.js` | `aniflix-workers/src/routes/anilist/upcoming.js` | 30 min |

### Others

| Endpoint | Old Location | New Location | TTL |
|----------|--------------|--------------|-----|
| `/ai` | `src/app/api/ai/route.js` | `aniflix-workers/src/routes/ai/index.js` | 1 hour |
| `/schedule` | `src/app/api/schedule/route.js` | `aniflix-workers/src/routes/schedule/index.js` | 30 min |
| `/economy/shorten` | `src/app/api/economy/shorten/route.js` | `aniflix-workers/src/routes/economy/shorten.js` | N/A |
| `/aniskip` | `src/app/api/aniskip/route.js` | `aniflix-workers/src/routes/aniskip/index.js` | 1 week |

## Caching Best Practices

### Use `cachedFetch` for external API calls:

```javascript
import { cachedFetch } from '../../lib/cache.js';

// In route handler:
const data = await cachedFetch(
  c.env,                    // Worker environment
  `unique:cache:key`,       // Cache key
  async () => {
    // Actual fetch call
    const res = await fetch('https://external-api.com/data');
    if (!res.ok) throw new Error(`API error: ${res.status}`);
    return res.json();
  },
  300                        // TTL in seconds
);
```

### Cache Key Format

Use descriptive keys to enable flushing specific types:

```javascript
`episodes:${id}:${sub}`        // "episodes:121:sub"
`anilist:${query}:${page}`     // "anilist:bleach:1"
`logo:${id}`                   // "logo:121"
```

### TTL Guidelines

- **Fast-changing data** (episodes, latest): 5 min
- **Metadata** (info, logo): 1 hour  
- **User lists** (schedule, upcoming): 30 min
- **Static data** (historical stats): 24 hours
- **Never cache**: HLS streams (stream directly)

## Testing Locally

1. **Start the worker**:
   ```bash
   cd aniflix-workers
   npm run dev
   ```

2. **Test an endpoint**:
   ```bash
   curl 'http://localhost:8787/anime/info?id=121'
   ```

3. **Start the Pages app**:
   ```bash
   cd aniflix-pages
   npm run dev
   ```

4. **Update `.env.local` in Pages**:
   ```
   NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
   ```

5. **Test from Pages UI**: Navigate and watch for API calls to `http://localhost:8787/*`

## Next.js to Hono Cheat Sheet

| Concept | Next.js | Hono |
|---------|---------|------|
| Router | `app.js` only | `index.js` with sub-routers |
| Create handler | export `GET()`, `POST()` | `app.get()`, `app.post()` |
| Get query param | `searchParams.get()` | `c.req.query()` |
| Get header | `request.headers.get()` | `c.req.header()` |
| Get body | `await request.json()` | `await c.req.json()` |
| Set header | Response constructor | `c.header()` or response object |
| CORS | Explicit middleware | `hono/cors` middleware |
| Caching | Cache-Control header | same + Upstash Redis |
| Errors | `throw Error` → JSON | `c.json(null, 500)` |

## Troubleshooting

### "Module not found" error
- Ensure import paths are relative: `import { foo } from '../../lib/cache.js'`
- Include file extensions: `.js` required for ES modules

### "Not implemented" error (501)
- Route handler exists but upstream logic not written yet
- Check `index.js` — route must be registered: `app.route('/path', handler)`

### Cache not working
- Check if `UPSTASH_REDIS_REST_TOKEN` is set in `.dev.vars` (local) or CF dashboard (production)
- Verify `cachedFetch` is being used, not plain `fetch`

### CORS errors in browser
- All routes should use `CORS_HEADERS` in responses
- Check `index.js` — should have `app.use('*', cors({ origin: '*' }))`

## References

- **Hono docs**: https://hono.dev/api/hono
- **Cloudflare Workers docs**: https://developers.cloudflare.com/workers/runtime-apis/
- **Upstash Redis**: https://upstash.com/docs/redis/sdk/typescript/guide
