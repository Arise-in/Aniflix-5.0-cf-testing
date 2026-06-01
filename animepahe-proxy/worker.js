export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    if (request.method !== "GET") {
      return new Response("Method not allowed", { status: 405 });
    }

    const url = new URL(request.url);
    const targetUrlString = url.searchParams.get("url");

    if (!targetUrlString) {
      return new Response(JSON.stringify({ error: "Missing 'url' parameter" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    const vercelProxyBase = "https://animepahe-proxy-pi.vercel.app";

    // Construct the Vercel proxy URL
    const fetchUrl = `${vercelProxyBase.replace(/\/$/, '')}/?url=${encodeURIComponent(targetUrlString)}`;
    
    // Create a cache key using the exact URL requested
    const cacheUrl = new URL(request.url);
    const cacheKey = new Request(cacheUrl.toString(), request);
    const cache = caches.default;

    try {
      // 1. Check if we have this response cached
      let response = await cache.match(cacheKey);

      if (!response) {
        // 2. Cache MISS: Fetch from Vercel Proxy
        response = await fetch(fetchUrl, {
          method: "GET",
          headers: {
            "Accept": "application/json",
            "User-Agent": request.headers.get("User-Agent") || "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
          }
        });

        // If the Vercel request was successful, cache it!
        if (response.ok) {
          // Reconstruct the response so we can modify the headers
          response = new Response(response.body, response);
          response.headers.set("Access-Control-Allow-Origin", "*");
          
          // Cache in Cloudflare for 5 minutes (300 seconds)
          // This ensures Vercel is only hit once every 5 minutes per unique URL
          response.headers.set("Cache-Control", "public, s-maxage=300, max-age=300");
          
          // Store it in the cache asynchronously so we don't block the response
          ctx.waitUntil(cache.put(cacheKey, response.clone()));
        } else {
          // Pass through Vercel error, don't cache
          response = new Response(response.body, response);
          response.headers.set("Access-Control-Allow-Origin", "*");
        }
      } else {
        // 3. Cache HIT: Just return it, but ensure CORS
        response = new Response(response.body, response);
        response.headers.set("Access-Control-Allow-Origin", "*");
        response.headers.set("X-Proxy-Cache", "HIT");
      }

      return response;
    } catch (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }
  },
};
