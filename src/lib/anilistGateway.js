const ANILIST_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";

export async function requestAniList({ query, variables, authorization, signal, revalidateSeconds, endpoint }) {
  const apiUrl = endpoint || ANILIST_API;
  const maxRetries = 3;
  let delay = 300;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Origin": "https://anilist.co",
          "Referer": "https://anilist.co/",
          ...(authorization ? { Authorization: authorization } : {}),
        },
        body: JSON.stringify({ query, variables }),
        signal,
        ...(revalidateSeconds ? { next: { revalidate: revalidateSeconds } } : {}),
      });

      // If response is successful, or it's a client error (other than 429), return the response.
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }

      console.warn(`[AniList Proxy] Attempt ${attempt} failed with status ${response.status}. Retrying...`);
    } catch (error) {
      if (attempt === maxRetries) {
        console.error(`[AniList Proxy] All ${maxRetries} attempts failed:`, error);
        throw error;
      }
      console.warn(`[AniList Proxy] Attempt ${attempt} failed with error: ${error.message}. Retrying...`);
    }

    if (attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

export async function requestAniListJson(args) {
  const response = await requestAniList(args);
  const text = await response.text();
  let json = null;

  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    text,
    json,
    contentType: response.headers.get("content-type") || "application/json",
  };
}
