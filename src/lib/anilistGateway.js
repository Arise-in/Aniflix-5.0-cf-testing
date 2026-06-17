import { headers } from "next/headers";

const DEFAULT_ANILIST_API = process.env.GRAPHQL_ENDPOINT || "https://graphql.anilist.co";

export async function requestAniList({ query, variables, authorization, signal, revalidateSeconds }) {
  let apiEndpoint = DEFAULT_ANILIST_API;
  try {
    const headersList = headers();
    const host = headersList.get("host") || "";
    if (host.includes("aniflix.uno") && !host.includes("arise.aniflix.uno")) {
      apiEndpoint = "https://arise.aniflix.uno/api/anilist/proxy";
    }
  } catch (error) {
    // Suppress errors if headers() is called outside request context (e.g. static generation)
  }

  const isGet = apiEndpoint.startsWith("http");
  const fetchUrl = isGet
    ? `${apiEndpoint}?query=${encodeURIComponent(query)}&variables=${encodeURIComponent(JSON.stringify(variables || {}))}`
    : apiEndpoint;

  const maxRetries = 3;
  let delay = 300;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(fetchUrl, {
        method: isGet ? "GET" : "POST",
        headers: {
          Accept: "application/json",
          "User-Agent": "AniflixEdgeClient/1.0",
          ...(!isGet && { "Content-Type": "application/json" }),
          ...(authorization ? { Authorization: authorization } : {}),
        },
        ...(!isGet && { body: JSON.stringify({ query, variables }) }),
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
