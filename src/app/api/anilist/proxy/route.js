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

async function handleProxyRequest(request, query, variables) {
  const corsHeaders = getCorsHeaders(request);

  if (!query) {
    return NextResponse.json({ error: "Missing AniList query" }, { status: 400, headers: corsHeaders });
  }

  const authHeader = request.headers.get("authorization");
  try {
    const res = await requestAniList({
      query,
      variables,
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

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("query");
  const variablesStr = searchParams.get("variables");

  let variables = null;
  if (variablesStr) {
    try {
      variables = JSON.parse(variablesStr);
    } catch {
      variables = null;
    }
  }

  return handleProxyRequest(request, query, variables);
}

export async function POST(request) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  return handleProxyRequest(request, body?.query, body?.variables);
}
