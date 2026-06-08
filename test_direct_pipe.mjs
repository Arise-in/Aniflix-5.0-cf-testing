import { gunzipSync } from "fflate";

const MIRURO_PIPE_URL = "https://www.miruro.bz/api/secure/pipe";

const PIPE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
  Referer: "https://www.miruro.bz/",
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + (normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4)));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function encodePipeRequest(payload) {
  return toBase64Url(encoder.encode(JSON.stringify(payload)));
}

async function decodePipeResponse(encoded) {
  const bytes = fromBase64Url(encoded);
  const decompressed = gunzipSync(bytes);
  return JSON.parse(decoder.decode(decompressed));
}

async function fetchPipe(path, query) {
  const encoded = encodePipeRequest({
    path,
    method: "GET",
    query,
    body: null,
    version: "0.1.0",
  });
  console.log("Encoded request:", encoded);
  const response = await fetch(`${MIRURO_PIPE_URL}?e=${encoded}`, {
    headers: PIPE_HEADERS,
    cache: "no-store",
  });
  console.log("Response status:", response.status);
  if (!response.ok) {
    throw new Error(`Miruro pipe failed: ${response.status}`);
  }
  const text = await response.text();
  console.log("Response text length:", text.length);
  return decodePipeResponse(text.trim());
}

async function run() {
  const cases = [
    { provider: 'ally', episodeId: 'allmanga:Gcou36nB8su3KWXrr:1', category: 'dub', anilistId: 182300 },
    { provider: 'pewe', episodeId: 'anidbapp:6105:37778', category: 'sub', anilistId: 182300 },
    { provider: 'kiwi', episodeId: 'animepahe:6639:75650:1', category: 'dub', anilistId: 182300 }
  ];

  for (const c of cases) {
    console.log(`\n======================================`);
    console.log(`FETCHING PROVIDER: ${c.provider}`);
    console.log(`======================================`);
    const encodedEpisodeId = toBase64Url(encoder.encode(String(c.episodeId)));
    try {
      const result = await fetchPipe("sources", {
        episodeId: encodedEpisodeId,
        provider: c.provider,
        category: c.category,
        anilistId: c.anilistId,
      });
      console.log("Keys:", Object.keys(result));
      console.log("Sources:", JSON.stringify(result.streams || result, null, 2));
    } catch (err) {
      console.error(`Error for ${c.provider}:`, err);
    }
  }
}

run();

