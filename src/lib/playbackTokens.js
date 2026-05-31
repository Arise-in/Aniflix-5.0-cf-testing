import "server-only";

const TOKEN_SECRET =
  process.env.PLAYBACK_TOKEN_SECRET ||
  process.env.ANIME_EPISODE_API_SECRET ||
  process.env.AUTH_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  crypto.randomUUID();

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function isBeruMediaUrl(value) {
  try {
    const hostname = new URL(value).hostname;
    return /kwik|uwucdn|owocdn/i.test(hostname);
  } catch {
    return false;
  }
}

function toBase64(bytes) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }

  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(value, "base64"));
  }

  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toBase64Url(bytes) {
  return toBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const normalized = String(value || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padding =
    normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return fromBase64(`${normalized}${padding}`);
}

async function getSigningKey() {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(TOKEN_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signPayload(payload) {
  const key = await getSigningKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload),
  );
  return toBase64Url(new Uint8Array(signature));
}

async function verifyPayload(payload, signature) {
  const key = await getSigningKey();
  return crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64Url(signature),
    encoder.encode(payload),
  );
}

export async function createSignedPlaybackToken(
  purpose,
  payload,
  ttlSeconds = 900,
) {
  const body = JSON.stringify({
    purpose,
    payload,
    exp: Date.now() + ttlSeconds * 1000,
  });
  const encodedBody = toBase64Url(encoder.encode(body));
  const signature = await signPayload(encodedBody);
  return `${encodedBody}.${signature}`;
}

export async function verifySignedPlaybackToken(token, expectedPurpose) {
  if (!token || typeof token !== "string") return null;
  const [encodedBody, signature] = token.split(".");
  if (!encodedBody || !signature) return null;

  const isValid = await verifyPayload(encodedBody, signature);
  if (!isValid) return null;

  try {
    const decodedBody = decoder.decode(fromBase64Url(encodedBody));
    const parsed = JSON.parse(decodedBody);
    if (parsed?.purpose !== expectedPurpose) return null;
    if (!parsed?.exp || parsed.exp < Date.now()) return null;
    return parsed.payload || null;
  } catch {
    return null;
  }
}

export async function buildProtectedFrameUrl(targetUrl, ttlSeconds = 900) {
  const token = await createSignedPlaybackToken(
    "frame",
    { url: targetUrl },
    ttlSeconds,
  );
  return `/api/player/frame?token=${encodeURIComponent(token)}`;
}

export async function buildProtectedMediaUrl(
  targetUrl,
  referer = null,
  cookie = null,
  headers = null,
  ttlSeconds = 14400,
) {
  const isHls = /\.m3u8($|\?)/i.test(String(targetUrl || ""));
  const token = await createSignedPlaybackToken(
    "media",
    {
      url: targetUrl,
      referer,
      cookie,
      headers,
      mediaType: isHls ? "hls" : "media",
    },
    ttlSeconds,
  );
  if (isBeruMediaUrl(targetUrl)) {
    console.log({
      stage: "media-token-created",
      provider: "animepahe",
      mediaUrl: targetUrl,
      referer,
      tokenCreated: true,
      mediaType: isHls ? "hls" : "media",
    });
  }
  return `/api/hlsproxy?token=${encodeURIComponent(token)}${isHls ? "&type=hls" : ""}`;
}

export async function buildProtectedAnimePaheLink(link, ttlSeconds = 1800) {
  const token = await createSignedPlaybackToken(
    "animepahe-link",
    { link },
    ttlSeconds,
  );
  return `pahetk:${token}`;
}

export async function unwrapProtectedAnimePaheLink(value) {
  const rawValue = String(value || "").trim();
  if (!rawValue) return null;
  if (!rawValue.startsWith("pahetk:")) return rawValue;

  const payload = await verifySignedPlaybackToken(
    rawValue.slice("pahetk:".length),
    "animepahe-link",
  );
  return payload?.link || null;
}
