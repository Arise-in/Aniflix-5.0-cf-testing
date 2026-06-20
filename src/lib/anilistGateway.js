const ANILIST_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";
const ANILIST_PROXY_URL = process.env.ANILIST_PROXY_URL || "";

async function executeFetch(endpoint, { query, variables, authorization, signal }) {
  return await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "AniflixEdgeClient/1.0",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify({ query, variables }),
    signal,
    cache: "no-store",
  });
}

export async function requestAniList({ query, variables, authorization, signal }) {
  const maxRetries = 2;
  let delay = 300;
  const primaryUrl = ANILIST_PROXY_URL || ANILIST_API;

  let lastResponse = null;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await executeFetch(primaryUrl, { query, variables, authorization, signal });
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }
      lastResponse = response;
      console.warn(`[AniList Gateway] Attempt ${attempt} returned status ${response.status}.`);
    } catch (error) {
      lastError = error;
      console.warn(`[AniList Gateway] Attempt ${attempt} network error: ${error.message}`);
    }

    if (attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }

  if (lastResponse) return lastResponse;
  if (lastError) throw lastError;
  throw new Error("[AniList Gateway] Unknown failure: no response or error recorded");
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
