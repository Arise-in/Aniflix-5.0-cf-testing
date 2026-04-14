const ANILIST_API = process.env.GRAPHQL_ENDPOINT || "https://wtf.arise22k.workers.dev";

export async function requestAniList({ query, variables, authorization, signal, revalidateSeconds }) {
  return fetch(ANILIST_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify({ query, variables }),
    signal,
    ...(revalidateSeconds ? { next: { revalidate: revalidateSeconds } } : {}),
  });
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
