export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, Cookie, Referer, User-Agent, Accept, Accept-Language, X-Requested-With",
        },
      });
    }

    const url = new URL(request.url);
    const targetUrlString = url.searchParams.get("url");

    if (!targetUrlString) {
      return new Response(JSON.stringify({ error: "Missing 'url' parameter" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    try {
      const targetUrl = new URL(targetUrlString);
      
      // Safety check - only allow animepahe domains
      if (!targetUrl.hostname.includes("animepahe")) {
        return new Response(JSON.stringify({ error: "Domain not allowed" }), {
          status: 403,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        });
      }

      // Clone headers from original request
      const headers = new Headers();
      const headersToProxy = ["cookie", "referer", "user-agent", "accept", "accept-language", "x-requested-with"];
      
      for (const header of headersToProxy) {
        if (request.headers.has(header)) {
          headers.set(header, request.headers.get(header));
        }
      }

      // Fetch from AnimePahe
      const response = await fetch(targetUrl.toString(), {
        method: request.method,
        headers: headers,
        redirect: "follow",
      });

      // Construct response to send back to client
      const responseHeaders = new Headers(response.headers);
      responseHeaders.set("Access-Control-Allow-Origin", "*");
      
      // Some headers shouldn't be proxied back strictly
      responseHeaders.delete("content-encoding");
      
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }
  },
};
