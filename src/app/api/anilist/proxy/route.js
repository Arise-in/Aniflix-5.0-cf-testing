import { NextResponse } from "next/server";
import { requestAniList } from "@/lib/anilistGateway";

export const runtime = "edge";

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

  const authHeader = request.headers.get("authorization");
  try {
    const res = await requestAniList({
      query: body.query,
      variables: body.variables,
      authorization: authHeader || null,
    });

    const text = await res.text();
    const contentType = res.headers.get("content-type") || "application/json";

    return new NextResponse(text, {
      status: res.status,
      headers: { "Content-Type": contentType },
    });
  } catch (error) {
    console.error("AniList proxy request failed:", error);
    return NextResponse.json(
      { error: "Failed to connect to AniList API", details: error.message },
      { status: 502 }
    );
  }
}
