const TOKEN_SECRET = "qaFXrKnv49g4gtoJIoAL0R/H8FAGuPV8KfucnfIwUNQ=";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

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

async function createSignedPlaybackToken(purpose, payload, ttlSeconds = 900) {
  const body = JSON.stringify({
    purpose,
    payload,
    exp: Date.now() + ttlSeconds * 1000,
  });
  const encodedBody = toBase64Url(encoder.encode(body));
  const signature = await signPayload(encodedBody);
  return `${encodedBody}.${signature}`;
}

async function testProxyUrl(targetUrl, referer, isHls) {
  console.log(`\nSigning token for: ${targetUrl}`);
  const token = await createSignedPlaybackToken(
    "media",
    {
      url: targetUrl,
      referer,
      cookie: null,
      headers: { Referer: referer },
      mediaType: isHls ? "hls" : "media",
    },
    14400,
  );

  const proxyUrl = `http://localhost:3000/api/hlsproxy?token=${encodeURIComponent(token)}${isHls ? "&type=hls" : ""}`;
  console.log(`Proxy URL: ${proxyUrl}`);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const start = Date.now();
    const res = await fetch(proxyUrl, {
      signal: controller.signal
    });
    console.log(`Connected in ${Date.now() - start}ms`);
    console.log(`Status: ${res.status}`);
    console.log(`Content-Type: ${res.headers.get('content-type')}`);
    console.log(`Content-Length: ${res.headers.get('content-length')}`);
    if (res.status === 200) {
      if (isHls) {
        const text = await res.text();
        console.log(`Proxy response start (first 300 chars):\n`, text.substring(0, 300));
      } else {
        console.log(`Skipped reading direct media body (MP4)`);
      }
    } else {
      const errText = await res.text();
      console.log(`Error Response:`, errText);
    }
  } catch (err) {
    console.error(`Error:`, err.message || err);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function run() {
  // 1. Zenith - tools.fast4speed.rsvp (mp4)
  const urlFast4Speed = "https://tools.fast4speed.rsvp/media9/videos/Gcou36nB8su3KWXrr/dub/1_1777195455967?Authorization=3_20260607000304_b6f2fd627c2abad0e6d11c09_01e29ec82fadb9dab9258dc4a5554b005b6f5865_000_20260610000304_0055_dnld";
  await testProxyUrl(urlFast4Speed, "https://allmanga.to/", false);

  // 2. Pewe - hls.anidb.app (m3u8)
  const urlAniDb = "https://hls.anidb.app/stream/Le3csn_mDSH_BQDUM1Q6hvTmjQfB1s41IHF12T5adJ6NzI-2Uzx62n18ajoWI4m5/master.m3u8";
  await testProxyUrl(urlAniDb, "https://anidb.app/", true);

  // 3. Eclipse - vault-16.owocdn.top (m3u8)
  const urlOwoCdn = "https://vault-16.owocdn.top/stream/16/09/24af453213da43f59e27b6a3f5b21cb68c3ace1f949f5af15876d4136bd89feb/uwu.m3u8";
  await testProxyUrl(urlOwoCdn, "https://kwik.cx/", true);
}

run();
