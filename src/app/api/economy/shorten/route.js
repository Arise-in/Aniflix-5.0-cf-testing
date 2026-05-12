export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { createToken } from "@/lib/crypto";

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
  return String(value || "")
    .trim()
    .toLowerCase();
}

function normalizeBaseUrl(request) {
  const fromEnv =
    process.env.ORIGIN_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "";
  const origin = String(
    fromEnv || request.headers.get("origin") || new URL(request.url).origin,
  )
    .trim()
    .replace(/\/$/, "");
  return origin;
}

function normalizeShortUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const unwrapped = raw.replace(/^"+|"+$/g, "");
  if (unwrapped.startsWith("http://") || unwrapped.startsWith("https://")) {
    return unwrapped;
  }
  return null;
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

  // We use format=text as a reliable fallback/alternative if JSON is finicky
  const endpoint = new URL(provider.endpoint);
  endpoint.searchParams.set("api", token);
  endpoint.searchParams.set("url", destinationUrl);
  if (alias) endpoint.searchParams.set("alias", alias);
  endpoint.searchParams.set("format", "text");

  try {
    const response = await fetch(endpoint.toString(), {
      method: "GET",
      cache: "no-store",
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${provider.label} HTTP error: ${response.status}`);
    }

    const shortenedUrl = normalizeShortUrl(text);

    if (!shortenedUrl || shortenedUrl.toLowerCase().includes("error")) {
      // Try JSON if text format failed or returned something weird
      endpoint.searchParams.delete("format");
      const jsonResp = await fetch(endpoint.toString(), {
        method: "GET",
        cache: "no-store",
      });
      const jsonPayload = await jsonResp.json().catch(() => ({}));

      const jsonShortUrl = normalizeShortUrl(
        jsonPayload?.shortenedUrl ||
          jsonPayload?.shortUrl ||
          jsonPayload?.result,
      );

      if (jsonShortUrl && !jsonShortUrl.toLowerCase().includes("error")) {
        return { shortenedUrl: jsonShortUrl, provider: providerKey };
      }

      throw new Error(
        `${provider.label} failed: ${jsonPayload?.message || text.slice(0, 100)}`,
      );
    }

    return {
      shortenedUrl,
      provider: providerKey,
    };
  } catch (error) {
    throw error;
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const primaryProvider = normalizeProvider(body?.provider || "gplinks");

    const path = String(body?.path || "").trim();
    if (!path.startsWith("/economy/bridge")) {
      return NextResponse.json(
        { ok: false, error: "Only economy bridge URLs can be shortened." },
        { status: 400 },
      );
    }

    // Generate a secure verification token for the bridge
    const verificationToken = await createToken(
      {
        type: "economy_verification",
        provider: primaryProvider,
        timestamp: Date.now(),
      },
      15 * 60 * 1000,
    ); // 15 minute expiry

    const baseUrl = normalizeBaseUrl(request);

    // Construct the destination URL with the signed token
    const destinationObj = new URL(path, baseUrl);
    destinationObj.searchParams.set("vToken", verificationToken);
    const destinationUrl = destinationObj.toString();

    const alias = typeof body?.alias === "string" ? body.alias.trim() : "";

    // Try primary provider, then fallback
    let result = null;
    let lastError = null;

    const providersToTry = [primaryProvider];
    if (primaryProvider === "gplinks") providersToTry.push("adrino");
    else if (primaryProvider === "adrino") providersToTry.push("gplinks");

    try {
      const promises = providersToTry
        .filter((pKey) => PROVIDERS[pKey])
        .map(async (pKey) => {
          try {
            const res = await fetchShortUrl(
              pKey,
              destinationUrl,
              alias || null,
            );
            if (!res) throw new Error("No result returned");
            return res;
          } catch (err) {
            console.error(`[shorten] ${pKey} failed:`, err.message);
            throw err;
          }
        });

      if (promises.length > 0) {
        result = await Promise.any(promises);
      }
    } catch (aggregateError) {
      if (aggregateError instanceof AggregateError) {
        lastError = aggregateError.errors[aggregateError.errors.length - 1];
      } else {
        lastError = aggregateError;
      }
    }

    if (!result) {
      return NextResponse.json(
        {
          ok: false,
          error: lastError?.message || "All shortener providers failed.",
          fallbackUrl: destinationUrl, // Allow the client to use the direct bridge if shortening fails
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        provider: result.provider,
        providerLabel: PROVIDERS[result.provider].label,
        destinationUrl,
        shortenedUrl: result.shortenedUrl,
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
        error:
          error instanceof Error ? error.message : "Unable to shorten link.",
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
