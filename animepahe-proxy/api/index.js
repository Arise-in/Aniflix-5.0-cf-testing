export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Cookie, Referer");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: "Missing 'url' parameter" });
  }

  try {
    const targetUrl = new URL(url);
    
    // Safety check - only allow animepahe domains
    if (!targetUrl.hostname.includes("animepahe")) {
      return res.status(403).json({ error: "Domain not allowed" });
    }

    const headers = new Headers();
    if (req.headers.cookie) headers.set("Cookie", req.headers.cookie);
    if (req.headers.referer) headers.set("Referer", req.headers.referer);
    if (req.headers["user-agent"]) headers.set("User-Agent", req.headers["user-agent"]);
    if (req.headers.accept) headers.set("Accept", req.headers.accept);
    if (req.headers["accept-language"]) headers.set("Accept-Language", req.headers["accept-language"]);
    if (req.headers["x-requested-with"]) headers.set("X-Requested-With", req.headers["x-requested-with"]);

    const response = await fetch(targetUrl.toString(), {
      method: req.method,
      headers: headers,
    });

    const body = await response.text();
    
    // Proxy headers back
    res.setHeader("Content-Type", response.headers.get("content-type") || "text/html");
    res.status(response.status).send(body);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
