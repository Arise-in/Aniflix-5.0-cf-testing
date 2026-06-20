const ANILIST_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";
const ANILIST_PROXY_URL = process.env.ANILIST_PROXY_URL || "";

async function executeFetch(endpoint, { query, variables, authorization, signal, revalidateSeconds }) {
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
    ...(revalidateSeconds ? { next: { revalidate: revalidateSeconds } } : {}),
  });
}

export async function requestAniList({ query, variables, authorization, signal, revalidateSeconds }) {
  const maxRetries = 1;
  let delay = 300;

  // Use the configured proxy endpoint if specified, otherwise the direct AniList API
  const primaryUrl = ANILIST_PROXY_URL || ANILIST_API;

  let lastResponse = null;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    let response = null;
    let fetchError = null;

    try {
      response = await executeFetch(primaryUrl, { query, variables, authorization, signal, revalidateSeconds });
    } catch (error) {
      fetchError = error;
    }

    // Check if we got blocked or request failed, and we don't have a custom proxy configured yet
    const gotBlocked = response && (response.status === 403 || response.status === 401 || response.status === 503);
    const gotNetworkError = !response && fetchError;

    if ((gotBlocked || gotNetworkError) && !ANILIST_PROXY_URL) {
      const reason = gotBlocked ? `HTTP ${response.status} Forbidden` : fetchError?.message || "Network error";
      console.warn(`[AniList Proxy] Direct request failed (${reason}). Retrying via public CORS proxy fallback...`);
      
      try {
        const proxyUrl = `https://corsproxy.io/?url=${encodeURIComponent(ANILIST_API)}`;
        const proxyResponse = await executeFetch(proxyUrl, { query, variables, authorization, signal, revalidateSeconds });
        
        if (proxyResponse.ok || (proxyResponse.status >= 400 && proxyResponse.status < 500 && proxyResponse.status !== 429)) {
          console.log(`[AniList Proxy] Public CORS proxy fallback succeeded!`);
          return proxyResponse;
        }
        
        response = proxyResponse;
      } catch (proxyError) {
        console.error(`[AniList Proxy] Public CORS proxy fallback failed:`, proxyError.message);
        if (gotNetworkError) {
          lastError = fetchError;
        }
      }
    }

    if (response) {
      lastResponse = response;
      // If response is successful, or it's a client error (other than 429), return the response.
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }
      
      console.warn(`[AniList Proxy] Attempt ${attempt} failed with status ${response.status}. Retrying...`);
    } else if (fetchError) {
      lastError = fetchError;
      if (attempt === maxRetries) {
        console.error(`[AniList Proxy] All ${maxRetries} attempts failed:`, fetchError);
        throw fetchError;
      }
    }

    if (attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }

  // Ensure we never return undefined
  if (lastResponse) {
    return lastResponse;
  }
  if (lastError) {
    throw lastError;
  }
  throw new Error("[AniList Proxy] Unknown failure: no response or error recorded");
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
