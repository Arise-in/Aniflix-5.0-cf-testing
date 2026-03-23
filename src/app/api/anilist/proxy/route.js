import { NextResponse } from "next/server";

const ANILIST_API = "https://graphql.anilist.co";

export async function POST(request) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  if (!body?.query) {
    return NextResponse.json({ error: "Missing AniList query" }, { status: 400 });
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  const res = await fetch(ANILIST_API, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const text = await res.text();
  const contentType = res.headers.get("content-type") || "application/json";

  return new NextResponse(text, {
    status: res.status,
    headers: { "Content-Type": contentType },
  });
}
