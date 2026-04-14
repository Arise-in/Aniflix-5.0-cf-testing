/**
 * GET /aniflix/search?q=bleach
 * Search anime by title (integrates with AniList)
 */

import { Hono } from 'hono';
import { cachedFetch, hashQuery } from '../../lib/cache.js';
import { CORS_HEADERS } from '../../lib/cors.js';

const app = new Hono();

app.get('/', async (c) => {
  const query = c.req.query('q');
  const page = parseInt(c.req.query('page') || '1');

  if (!query) {
    return c.json({ error: 'q (query) parameter required' }, 400, CORS_HEADERS);
  }

  try {
    const cacheKey = `search:${query}:${page}`;
    const TTL = 600; // 10 minutes

    const data = await cachedFetch(
      c.env,
      cacheKey,
      async () => {
        // Call upstream search API (could be AniList, custom DB, etc.)
        // This is a placeholder
        const response = await fetch(
          `https://your-search-api.com/search?query=${encodeURIComponent(query)}&page=${page}`,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0',
            },
          }
        );

        if (!response.ok) {
          throw new Error(`Search API error: ${response.status}`);
        }

        return response.json();
      },
      TTL
    );

    return c.json(data, 200, {
      'Cache-Control': `public, s-maxage=${TTL}, stale-while-revalidate=60`,
      ...CORS_HEADERS,
    });
  } catch (err) {
    console.error('Search error:', err.message);
    return c.json(
      { error: 'Search failed', details: err.message },
      502,
      CORS_HEADERS
    );
  }
});

export default app;
