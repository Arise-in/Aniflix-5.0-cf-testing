import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { CORS_HEADERS, handleOptions } from './lib/cors.js';

// Initialize Hono app
const app = new Hono();

// CORS middleware for all routes
app.use('*', cors({ origin: '*' }));
app.options('*', () => new Response(null, { status: 204, headers: CORS_HEADERS }));

// ============================================================================
// PLACEHOLDER ROUTES — Import and register real handler files as they're created
// ============================================================================

// Anime info routes (api.aniflix.in/anime/*)
app.get('/anime/episodes', async (c) => {
  return c.json({ error: 'not implemented', route: '/anime/episodes' }, 501);
});

app.get('/anime/info', async (c) => {
  return c.json({ error: 'not implemented', route: '/anime/info' }, 501);
});

app.get('/anime/sources', async (c) => {
  return c.json({ error: 'not implemented', route: '/anime/sources' }, 501);
});

app.get('/anime/logo', async (c) => {
  return c.json({ error: 'not implemented', route: '/anime/logo' }, 501);
});

app.get('/anime/stats', async (c) => {
  return c.json({ error: 'not implemented', route: '/anime/stats' }, 501);
});

// Aniflix internal routes (api.aniflix.in/aniflix/*)
app.get('/aniflix/latest', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/latest' }, 501);
});

app.get('/aniflix/new', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/new' }, 501);
});

app.get('/aniflix/match', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/match' }, 501);
});

app.get('/aniflix/search', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/search' }, 501);
});

app.get('/aniflix/related', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/related' }, 501);
});

app.get('/aniflix/prefetch', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/prefetch' }, 501);
});

app.get('/aniflix/episodes', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/episodes' }, 501);
});

app.get('/aniflix/info', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniflix/info' }, 501);
});

// AniList proxy routes (api.aniflix.in/anilist/*)
app.post('/anilist/proxy', async (c) => {
  return c.json({ error: 'not implemented', route: '/anilist/proxy' }, 501);
});

app.get('/anilist/upcoming', async (c) => {
  return c.json({ error: 'not implemented', route: '/anilist/upcoming' }, 501);
});

app.get('/anilist/recently-added', async (c) => {
  return c.json({ error: 'not implemented', route: '/anilist/recently-added' }, 501);
});

// Other routes
app.get('/animepahe/prefetch', async (c) => {
  return c.json({ error: 'not implemented', route: '/animepahe/prefetch' }, 501);
});

app.get('/ai', async (c) => {
  return c.json({ error: 'not implemented', route: '/ai' }, 501);
});

app.get('/schedule', async (c) => {
  return c.json({ error: 'not implemented', route: '/schedule' }, 501);
});

app.get('/download', async (c) => {
  return c.json({ error: 'not implemented', route: '/download' }, 501);
});

app.get('/og', async (c) => {
  return c.json({ error: 'not implemented', route: '/og' }, 501);
});

app.get('/aniskip', async (c) => {
  return c.json({ error: 'not implemented', route: '/aniskip' }, 501);
});

app.get('/watch-bundle', async (c) => {
  return c.json({ error: 'not implemented', route: '/watch-bundle' }, 501);
});

app.get('/economy/shorten', async (c) => {
  return c.json({ error: 'not implemented', route: '/economy/shorten' }, 501);
});

// ============================================================================
// PROXY ROUTES (proxy.aniflix.in/*)
// ============================================================================

// HLS proxy − streams never cached
app.get('/hls', async (c) => {
  const url = c.req.query('url');
  if (!url) {
    return c.json({ error: 'url query parameter required' }, 400, CORS_HEADERS);
  }

  try {
    const upstream = await fetch(decodeURIComponent(url), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': new URL(url).origin,
      },
    });

    // Stream directly — never buffer HLS in memory
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/vnd.apple.mpegurl',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('HLS proxy error:', err.message);
    return c.json({ error: 'Failed to proxy HLS stream', details: err.message }, 502, CORS_HEADERS);
  }
});

// Image proxy − cached at CF edge
app.get('/img', async (c) => {
  const url = c.req.query('url');
  if (!url) {
    return c.json({ error: 'url query parameter required' }, 400, CORS_HEADERS);
  }

  try {
    const upstream = await fetch(decodeURIComponent(url), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cf: { cacheEverything: true, cacheTtl: 86400 }, // CF edge cache: 24h
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=3600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('Image proxy error:', err.message);
    return c.json({ error: 'Failed to proxy image', details: err.message }, 502, CORS_HEADERS);
  }
});

// ============================================================================
// HEALTH CHECK
// ============================================================================

app.get('/', (c) => {
  return c.json({
    status: 'ok',
    service: 'aniflix-api',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ============================================================================
// CATCH-ALL 404
// ============================================================================

app.all('*', (c) => {
  return c.json(
    {
      error: 'Not found',
      path: c.req.path,
      method: c.req.method,
    },
    404,
    CORS_HEADERS
  );
});

// ============================================================================
// EXPORT FOR CLOUDFLARE
// ============================================================================

export default app;
