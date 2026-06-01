export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: "Missing 'url' parameter" });
  }

  try {
    const targetUrl = new URL(url);
    
    if (!targetUrl.hostname.includes("animepahe")) {
      return res.status(403).json({ error: "Domain not allowed" });
    }

    // Generate fake DDOS-Guard cookies to bypass edge firewall
    const fakeDdgCookie = `__ddg2_=${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 14)}`;
    
    const headers = new Headers();
    headers.set("Cookie", fakeDdgCookie);
    
    // Use common browser headers
    headers.set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36");
    headers.set("Accept", "application/json, text/javascript, */*; q=0.01");
    headers.set("Accept-Language", "en-US,en;q=0.9");
    headers.set("Referer", `https://${targetUrl.hostname}/`);
    headers.set("X-Requested-With", "XMLHttpRequest");
    headers.set("DNT", "1");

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
