import "server-only";

import {
  buildProtectedFrameUrl,
  buildProtectedMediaUrl,
} from "@/lib/playbackTokens";

const DIRECT_ANIFLIX_FRAME_HOSTS = new Set([
  "bysedikamoum.com",
  "www.bysedikamoum.com",
  "aniflix.rpmvip.com",
  "www.aniflix.rpmvip.com",
  "aniflix.rpmvip.com",
]);

function shouldBypassAniflixFrameProtection(embedUrl) {
  try {
    const hostname = new URL(embedUrl).hostname.toLowerCase();
    return DIRECT_ANIFLIX_FRAME_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

export async function protectAniflixEmbedUrl(embedUrl) {
  return embedUrl || null;
}

export const shouldProtectMedia = (value, isPlayable = true) => {
  if (!value) return false;
  if (isPlayable === false) return false;
  const text = String(value);
  if (/pahe\.win/i.test(text)) return false;
  if (/https?:\/\/kwik\.[^/]+\/[ef]\//i.test(text)) return false;
  return true;
};

export const isKwikEmbed = (value) => {
  if (!value) return false;
  return /kwik\.[^/]+\/[ef]\//i.test(String(value));
};
