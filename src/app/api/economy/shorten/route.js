export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";

const PROVIDERS = {
  gplinks: {
    label: "GPlinks",
    endpoint: "https://api.gplinks.com/api",
    tokenEnv: "GPLINKS_API_TOKEN",
  },
  adrino: {
    label: "AdRINo Links",
    endpoint: "https://adrinolinks.in/api",
    tokenEnv: "ADRINO_API_TOKEN",
  },
};

function normalizeProvider(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeBaseUrl(request) {
  const fromEnv =
    process.env.ORIGIN_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "";
  const origin = String(fromEnv || request.headers.get("origin") || new URL(request.url).origin)
    .trim()
    .replace(/\/$/, "");
  return origin;
}

function normalizeShortUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const unwrapped = raw.replace(/^"+|"+$/g, "");
  return unwrapped || null;
}

async function fetchShortUrl(providerKey, destinationUrl, alias = null) {
  const provider = PROVIDERS[providerKey];
  if (!provider) {
    throw new Error("Unsupported shortener provider");
  }

  const token = String(process.env[provider.tokenEnv] || "").trim();
  if (!token) {
    throw new Error(`${provider.label} is not configured in environment`);
  }

  const endpoint = new URL(provider.endpoint);
  endpoint.searchParams.set("api", token);
  endpoint.searchParams.set("url", destinationUrl);
  if (alias) endpoint.searchParams.set("alias", alias);
  // Default is JSON, which is better for error checking

  const response = await fetch(endpoint.toString(), {
    method: "GET",
    cache: "no-store",
  });

  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    // If it's not JSON, it might be raw text (though we didn't ask for format=text)
    payload = null;
  }

  // Handle error status in JSON
  if (payload?.status === "error" || payload?.status === "fail") {
    throw new Error(`${provider.label} error: ${payload.message || "Unknown error"}`);
  }

  const shortenedUrl = normalizeShortUrl(
    payload?.shortenedUrl ||
      payload?.shortUrl ||
      payload?.result ||
      (typeof payload === "string" ? payload : null) ||
      text,
  );

  if (!response.ok || !shortenedUrl || shortenedUrl.includes("error")) {
    throw new Error(
      `Shortener request failed (${provider.label})${text ? `: ${text.slice(0, 160)}` : ""}`,
    );
  }

  return {
    shortenedUrl,
    status: payload?.status || "success",
  };
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const providerKey = normalizeProvider(body?.provider || "gplinks");
    const provider = PROVIDERS[providerKey];

    if (!provider) {
      return NextResponse.json(
        { ok: false, error: "Unsupported shortener provider." },
        { status: 400 },
      );
    }

    const path = String(body?.path || "").trim();
    if (!path.startsWith("/economy/bridge")) {
      return NextResponse.json(
        { ok: false, error: "Only economy bridge URLs can be shortened." },
        { status: 400 },
      );
    }

    const baseUrl = normalizeBaseUrl(request);
    const destinationUrl = new URL(path, baseUrl).toString();
    const alias = typeof body?.alias === "string" ? body.alias.trim() : "";

    const result = await fetchShortUrl(providerKey, destinationUrl, alias || null);

    return NextResponse.json(
      {
        ok: true,
        provider: providerKey,
        providerLabel: provider.label,
        destinationUrl,
        shortenedUrl: result.shortenedUrl,
        status: result.status,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("[api/economy/shorten]", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unable to shorten link.",
      },
      {
        status: 502,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
