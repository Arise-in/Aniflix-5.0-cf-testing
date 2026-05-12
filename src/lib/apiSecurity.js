import { NextResponse } from "next/server";

import { APP_DISPLAY_DOMAIN, getAppHost } from "@/lib/appIdentity";

export const INSPECTION_BLOCK_MESSAGE = "\u012A kokoromidatta ne, baka.";

function collectAllowedHosts(host) {
  const allowedHosts = new Set();
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.SITE_URL,
    process.env.ORIGIN_URL,
    process.env.NEXTAUTH_URL,
    process.env.AUTH_URL,
    process.env.ANIFLIX_DOMAIN ? `https://${process.env.ANIFLIX_DOMAIN}` : null,
    process.env.ARISE_DOMAIN ? `https://${process.env.ARISE_DOMAIN}` : null,
  ].filter(Boolean);

  for (const value of candidates) {
    try {
      allowedHosts.add(normalizeHost(new URL(value).host));
    } catch {
      allowedHosts.add(
        normalizeHost(
          String(value).replace(/^https?:\/\//i, "").replace(/\/.*$/, ""),
        ),
      );
    }
  }

  if (host) allowedHosts.add(normalizeHost(host));
  allowedHosts.add(normalizeHost(getAppHost()));
  allowedHosts.add(normalizeHost(APP_DISPLAY_DOMAIN));

  return allowedHosts;
}

export function extractHost(value) {
  if (!value) return null;
  try {
    return normalizeHost(new URL(value).host);
  } catch {
    return null;
  }
}

function normalizeHost(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
}

function isLoopbackHost(host) {
  const normalized = normalizeHost(host);
  if (!normalized) return false;
  const hostname = normalized.replace(/:\d+$/, "");
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

export function isAuthorizedRequest(req) {
  const secret = process.env.ANIME_EPISODE_API_SECRET || process.env.EPISODE_API_SECRET || "";
  const headerSecret = req.headers.get("x-aniflix-secret") || "";
  if (secret && headerSecret && secret === headerSecret) return true;

  const host = normalizeHost(req.headers.get("host"));
  const allowedHosts = collectAllowedHosts(host);
  const originHost = extractHost(req.headers.get("origin"));
  const refererHost = extractHost(req.headers.get("referer"));
  const secFetchSite = String(req.headers.get("sec-fetch-site") || "")
    .trim()
    .toLowerCase();

  // Local project usage often hits protected routes directly on localhost
  // without origin/referer headers. Allow those loopback requests while
  // keeping production locked to explicit origin/referer or secret auth.
  if (
    host &&
    allowedHosts.has(host) &&
    isLoopbackHost(host) &&
    process.env.NODE_ENV !== "production"
  ) {
    return true;
  }

  // Same-origin browser requests from the app remain valid even when the
  // page intentionally suppresses the Referer header for media privacy.
  if (
    host &&
    allowedHosts.has(host) &&
    (secFetchSite === "same-origin" || secFetchSite === "same-site")
  ) {
    return true;
  }

  return Boolean(
    (originHost && allowedHosts.has(originHost)) ||
      (refererHost && allowedHosts.has(refererHost)),
  );
}

export function blockedInspectionResponse(status = 403) {
  return new NextResponse(INSPECTION_BLOCK_MESSAGE, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
