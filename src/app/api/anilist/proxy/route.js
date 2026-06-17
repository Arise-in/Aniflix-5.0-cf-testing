import { NextResponse } from "next/server";
import { requestAniList } from "@/lib/anilistGateway";

export const runtime = "edge";

function getCorsHeaders(request) {
  const origin = request.headers.get("origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept",
    "Access-Control-Max-Age": "86400",
  };
}

export async function OPTIONS(request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function POST(request) {
  const corsHeaders = getCorsHeaders(request);
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  if (!body?.query) {
    return NextResponse.json({ error: "Missing AniList query" }, { status: 400, headers: corsHeaders });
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
      headers: { 
        "Content-Type": contentType,
        ...corsHeaders,
      },
    });
  } catch (error) {
    console.error("AniList proxy request failed:", error);
    return NextResponse.json(
      { error: "Failed to connect to AniList API", details: error.message },
      { status: 502, headers: corsHeaders }
    );
  }
}
