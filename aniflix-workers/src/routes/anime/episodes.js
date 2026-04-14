/**
 * GET /anime/episodes?id=123
 * Returns episode list for an anime from Aniflix database
 */

import { Hono } from 'hono';
import { cachedFetch } from '../../lib/cache.js';
import { CORS_HEADERS } from '../../lib/cors.js';

const app = new Hono();

app.get('/', async (c) => {
  const id = c.req.query('id');
  const sub = c.req.query('sub') || 'both';

  if (!id) {
    return c.json({ error: 'id query parameter required' }, 400, CORS_HEADERS);
  }

  try {
    const cacheKey = `episodes:${id}:${sub}`;
    const TTL = parseInt(c.env.EPISODES_CACHE_TIME || '300'); // 5 min default

    const data = await cachedFetch(
      c.env,
      cacheKey,
      async () => {
        // Replace with your actual upstream API call
        // This is a placeholder showing the pattern
        const response = await fetch(
          `https://your-upstream-api.com/episodes?id=${id}&sub=${sub}`,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0',
            },
          }
        );

        if (!response.ok) {
          throw new Error(`Upstream error: ${response.status}`);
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
    console.error('Episodes endpoint error:', err.message);
    return c.json(
      { error: 'Failed to fetch episodes', details: err.message },
      502,
      CORS_HEADERS
    );
  }
});

export default app;
