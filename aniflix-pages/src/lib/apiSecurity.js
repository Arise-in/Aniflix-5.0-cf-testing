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
      allowedHosts.add(new URL(value).host);
    } catch {
      allowedHosts.add(String(value).replace(/^https?:\/\//i, "").replace(/\/.*$/, ""));
    }
  }

  if (host) allowedHosts.add(host);
  allowedHosts.add(getAppHost());
  allowedHosts.add(APP_DISPLAY_DOMAIN);

  return allowedHosts;
}

function extractHost(value) {
  if (!value) return null;
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

export function isAuthorizedRequest(req) {
  const secret = process.env.ANIME_EPISODE_API_SECRET || process.env.EPISODE_API_SECRET || "";
  const headerSecret = req.headers.get("x-aniflix-secret") || "";
  if (secret && headerSecret && secret === headerSecret) return true;

  const host = req.headers.get("host");
  const allowedHosts = collectAllowedHosts(host);
  const originHost = extractHost(req.headers.get("origin"));
  const refererHost = extractHost(req.headers.get("referer"));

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
