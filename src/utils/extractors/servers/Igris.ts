import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

const IGRIS_MIRRORS = [
  "bysedikamoum.com",
  "byse.sx",
  "filemoon.xyz",
  "filemoon.sx",
  "filemoon.la",
  "filemoon.work",
  "filemoon.live",
  "filemoon.cc"
];

// In-memory cache for successful mirror discovery
let cachedIgrisOrigin: string | null = null;

export class IgrisExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const startTime = Date.now();
    const parsedInput = new URL(url);

    // 1. Resolve mirror origin candidate chain
    const candidateOrigins: string[] = [];
    if (cachedIgrisOrigin) {
      candidateOrigins.push(cachedIgrisOrigin);
    }
    if (!candidateOrigins.includes(parsedInput.origin)) {
      candidateOrigins.push(parsedInput.origin);
    }
    for (const mirror of IGRIS_MIRRORS) {
      const mirrorOrigin = `https://${mirror}`;
      if (!candidateOrigins.includes(mirrorOrigin) && mirror !== parsedInput.hostname) {
        candidateOrigins.push(mirrorOrigin);
      }
    }

    // Configurable browser-style request headers
    const makeHeaders = (referer: string, origin?: string) => {
      const headers: Record<string, string> = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": referer,
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin",
      };
      if (origin) {
        headers["Origin"] = origin;
      }
      return headers;
    };

    // 2. Extract file code (Supports /e/, /0va0/, /d63/, /olk/ etc.)
    let match = url.match(/\/(?:e|d63|xd0|olk|uyatl|dua0|0va0)\/([a-zA-Z0-9_-]+)/);
    if (!match) {
      // Fallback matching any alphanumeric path segment with a code >= 8 chars
      match = url.match(/\/[a-zA-Z0-9_-]+\/([a-zA-Z0-9_-]{8,})/);
    }

    if (!match || !match[1]) {
      console.error("[IgrisExtractor] FAILED: Could not extract file code from URL", { url });
      return {
        serverName: 'Igris',
        streamUrl: '',
        isM3U8: false,
        headers: {},
        qualities: [],
        audios: [],
        subtitles: [],
        spritesheet: null,
        skipIntro: null,
        skipOutro: null,
        status: 'FAILED',
        errorMessage: 'Invalid Igris embed URL format. Could not find file code.',
        resolutionTimeMs: Date.now() - startTime
      } as any;
    }
    const fileCode = match[1];

    let apiDomain = "";
    let embedFrameUrl = url;
    let detailsData: any = null;
    let lastError: Error | null = null;
    let parserStage = "mirror_discovery";

    // 3. Probing details endpoint to find active rotated domain
    for (const origin of candidateOrigins) {
      try {
        const detailsUrl = `${origin}/api/videos/${fileCode}/embed/details`;
        const res = await fetch(detailsUrl, {
          headers: makeHeaders(url),
          signal: AbortSignal.timeout(5000),
          cache: "no-store"
        });
        if (res.ok) {
          detailsData = await res.json();
          if (detailsData && (detailsData.embed_frame_url || detailsData.code)) {
            apiDomain = origin;
            if (detailsData.embed_frame_url) {
              embedFrameUrl = detailsData.embed_frame_url;
              apiDomain = new URL(embedFrameUrl).origin;
            }
            cachedIgrisOrigin = origin; // Cache discovered mirror
            break;
          }
        }
        throw new Error(`HTTP status ${res.status}`);
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (!apiDomain) {
      const resolutionTime = Date.now() - startTime;
      console.error("[IgrisExtractor] FAILED: Details endpoint failed across mirrors", {
        fileCode,
        duration: resolutionTime,
        reason: lastError?.message
      });
      return {
        serverName: 'Igris',
        streamUrl: '',
        isM3U8: false,
        headers: {},
        qualities: [],
        audios: [],
        subtitles: [],
        spritesheet: null,
        skipIntro: null,
        skipOutro: null,
        status: 'FAILED',
        errorMessage: lastError?.message || 'Failed to fetch embed details',
        resolutionTimeMs: resolutionTime
      } as any;
    }

    // 4. Fetch the playback payload config
    parserStage = "playback_handshake";
    let pbData: any = null;
    try {
      const playbackUrl = `${apiDomain}/api/videos/${fileCode}/embed/playback`;
      const fingerprint = {
        viewer_id: "adb0197dd4784099905c41c8589a1bb6",
        device_id: "adb0197dd4784099905c41c8589a1bb6",
        confidence: 0.6
      };
      
      const playbackHeaders: Record<string, string> = {
        ...makeHeaders(embedFrameUrl, apiDomain),
        "Content-Type": "application/json",
        "x-embed-parent": url
      };

      let pbRes = await fetch(playbackUrl, { 
        method: 'POST',
        headers: playbackHeaders,
        body: JSON.stringify({ fingerprint }),
        signal: AbortSignal.timeout(8000)
      });
      
      if (pbRes.status === 428) {
        console.log("[IgrisExtractor] Playback request returned HTTP 428. Captcha/POW required. Solving...");
        const captchaUrl = `${apiDomain}/api/videos/${fileCode}/embed/captcha`;
        const captchaRes = await fetch(captchaUrl, {
          method: 'POST',
          headers: {
            ...makeHeaders(embedFrameUrl, apiDomain),
            "Content-Type": "application/json",
            "x-embed-parent": url
          },
          body: JSON.stringify({ fingerprint }),
          signal: AbortSignal.timeout(6000)
        });
        if (!captchaRes.ok) {
          throw new Error(`Captcha initialization failed: ${captchaRes.status}`);
        }
        const captchaData = await captchaRes.json();
        
        console.log("[IgrisExtractor] Solving POW challenge...", { difficulty: captchaData.pow_difficulty });
        const solution = await solveIgrisPow(captchaData.pow_nonce, captchaData.pow_difficulty);
        if (!solution) {
          throw new Error("Proof of work solver timeout or failure");
        }
        console.log("[IgrisExtractor] POW solved successfully. Verifying...");
        
        const verifyUrl = `${apiDomain}/api/videos/${fileCode}/embed/captcha/verify`;
        const verifyRes = await fetch(verifyUrl, {
          method: 'POST',
          headers: {
            ...makeHeaders(embedFrameUrl, apiDomain),
            "Content-Type": "application/json",
            "x-embed-parent": url
          },
          body: JSON.stringify({
            pow_token: captchaData.pow_token,
            solution,
            fingerprint
          }),
          signal: AbortSignal.timeout(6000)
        });
        if (!verifyRes.ok) {
          throw new Error(`Captcha verification failed: ${verifyRes.status}`);
        }
        const verifyData = await verifyRes.json();
        if (!verifyData.token) {
          throw new Error("Verification response did not return a token");
        }
        
        console.log("[IgrisExtractor] Captcha verified. Retrying playback handshake...");
        playbackHeaders["X-Captcha-Token"] = verifyData.token;
        pbRes = await fetch(playbackUrl, { 
          method: 'POST',
          headers: playbackHeaders,
          body: JSON.stringify({ fingerprint }),
          signal: AbortSignal.timeout(8000)
        });
      }

      if (!pbRes.ok) {
        throw new Error(`HTTP ${pbRes.status}`);
      }
      pbData = await pbRes.json();
    } catch (err: any) {
      const resolutionTime = Date.now() - startTime;
      console.error("[IgrisExtractor] FAILED: Playback request failed", {
        stage: parserStage,
        duration: resolutionTime,
        reason: err?.message
      });
      return {
        serverName: 'Igris',
        streamUrl: '',
        isM3U8: false,
        headers: {},
        qualities: [],
        audios: [],
        subtitles: [],
        spritesheet: null,
        skipIntro: null,
        skipOutro: null,
        status: 'RETRY',
        errorMessage: `Playback request failed: ${err.message}`,
        resolutionTimeMs: resolutionTime
      } as any;
    }

    if (!pbData || !pbData.playback) {
      const resolutionTime = Date.now() - startTime;
      return {
        serverName: 'Igris',
        streamUrl: '',
        isM3U8: false,
        headers: {},
        qualities: [],
        audios: [],
        subtitles: [],
        spritesheet: null,
        skipIntro: null,
        skipOutro: null,
        status: 'FAILED',
        errorMessage: 'Invalid Igris playback payload from server',
        resolutionTimeMs: resolutionTime
      } as any;
    }

    // 5. Dynamic decryption key derivation (Ga/Qa/Nn algorithms for version 8 and backward compatibility)
    parserStage = "payload_decryption";
    try {
      const { iv, payload, key_parts } = pbData.playback;

      const base64UrlDecode = (str: string): Uint8Array => {
        const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
        const pad = base64.length % 4;
        const padded = pad ? base64 + '='.repeat(4 - pad) : base64;
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
      };

      const Ga = (): Record<string, [number, number]> => {
        const e: Record<string, [number, number]> = {};
        for (let n = 1; n <= 20; n += 1) {
          const o = n ^ 0;
          const a = (31 - n) ^ 0;
          e[String(n)] = [o, a];
        }
        return e;
      };

      const Qa = (version: string, length: number): [number, number] | [] => {
        const t = typeof version === "string" ? version.trim() : "";
        const o = Ga()[t];
        if (!o) return [];
        const [a, s] = o;
        return a < 1 || s < 1 || a > length || s > length ? [] : [a, s];
      };

      const Nn = (playback: any): string[] => {
        const r = Array.isArray(playback.key_parts) ? playback.key_parts : [];
        const t = Qa(playback.version || "", r.length);
        if (t.length === 0) {
          // Fallback to legacy behavior (first 2 parts)
          return [r[0], r[1]];
        }
        return t.map(o => r[o - 1]);
      };

      const parts = Nn(pbData.playback);
      const decodedParts = parts.filter(Boolean).map(base64UrlDecode);
      const totalLen = decodedParts.reduce((acc, b) => acc + b.length, 0);
      const keyBuf = new Uint8Array(totalLen);
      let offset = 0;
      for (const p of decodedParts) {
        keyBuf.set(p, offset);
        offset += p.length;
      }

      if (keyBuf.length !== 32) {
        throw new Error(`Invalid decryption key length: ${keyBuf.length}`);
      }

      const ivBuf = base64UrlDecode(iv);
      const payloadBuf = base64UrlDecode(payload);

      const cryptoKey = await globalThis.crypto.subtle.importKey(
        "raw",
        keyBuf,
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );

      const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: ivBuf as any,
          tagLength: 128
        },
        cryptoKey,
        payloadBuf as any
      );

      const decryptedText = new TextDecoder().decode(decryptedBuffer);
      const decrypted = JSON.parse(decryptedText);

      if (!decrypted.sources || decrypted.sources.length === 0) {
        throw new Error("No sources found in decrypted playback payload");
      }

      const streamUrl = decrypted.sources[0].url;

      // Fetch timeslider for spritesheets
      let spritesheet = null;
      try {
        const tsUrl = `${apiDomain}/api/videos/${fileCode}/embed/timeslider`;
        const tsRes = await fetch(tsUrl, { headers: makeHeaders(url), signal: AbortSignal.timeout(3000), cache: "no-store" });
        if (tsRes.ok) {
          spritesheet = tsUrl;
        }
      } catch (e) {}

      const resolutionTime = Date.now() - startTime;
      console.log("[IgrisExtractor] RESOLVED: Playback successfully extracted", {
        host: "Igris/Filemoon",
        domain: apiDomain,
        version: pbData.playback.version,
        stage: parserStage,
        duration: resolutionTime
      });

      return {
        serverName: 'Igris',
        streamUrl,
        isM3U8: streamUrl.includes('.m3u8'),
        headers: {
          "Referer": embedFrameUrl,
        },
        qualities: decrypted.sources.map((s: any) => ({
          url: s.url,
          quality: s.label || s.quality || '1080p'
        })),
        audios: [],
        subtitles: (decrypted.tracks || []).map((t: any) => ({
          url: t.url,
          lang: t.label || t.lang || 'Unknown'
        })),
        spritesheet,
        skipIntro: null,
        skipOutro: null,
        status: 'RESOLVED',
        resolutionTimeMs: resolutionTime
      } as any;

    } catch (err: any) {
      const resolutionTime = Date.now() - startTime;
      console.error("[IgrisExtractor] FAILED: Decryption failed", {
        stage: parserStage,
        duration: resolutionTime,
        reason: err?.message
      });
      return {
        serverName: 'Igris',
        streamUrl: '',
        isM3U8: false,
        headers: {},
        qualities: [],
        audios: [],
        subtitles: [],
        spritesheet: null,
        skipIntro: null,
        skipOutro: null,
        status: 'FAILED',
        errorMessage: `Decryption error: ${err.message}`,
        resolutionTimeMs: resolutionTime
      } as any;
    }
  }
}

// ── PROOF OF WORK HELPER FUNCTIONS ──
const POW_BE = 512;
const POW_LT = POW_BE - 1;
const POW_DR = 2;
const POW_LR = 2654435761;
const POW_HR = 2246822519;

const powRe = (t: number, e: number) => (t << e | t >>> 32 - e) >>> 0;
const powHt = (t: number, e: number) => Math.imul(t, e) >>> 0;

function powYe(t: Uint32Array) {
  t[0] = (t[0] + t[1]) >>> 0;
  t[3] = powRe(t[3] ^ t[0], 16);
  t[2] = (t[2] + t[3]) >>> 0;
  t[1] = powRe(t[1] ^ t[2], 12);
  t[0] = (t[0] + t[1]) >>> 0;
  t[3] = powRe(t[3] ^ t[0], 8);
  t[2] = (t[2] + t[3]) >>> 0;
  t[1] = powRe(t[1] ^ t[2], 7);
}

function powGr(t: Uint8Array): Uint32Array {
  const e = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762]);
  for (let i = 0; i < t.length; i++) {
    e[0] = (e[0] + t[i]) >>> 0;
    e[0] = powRe(e[0], 7);
    powYe(e);
  }
  for (let i = 0; i < 8; i++) {
    powYe(e);
  }
  const r = new Uint32Array(POW_BE);
  for (let i = 0; i < POW_BE; i++) {
    powYe(e);
    r[i] = (e[0] ^ e[2]) >>> 0;
  }
  for (let i = 0; i < POW_DR; i++) {
    for (let s = 0; s < POW_BE; s++) {
      const a = r[s] & POW_LT;
      let c = (r[s] + r[a]) >>> 0;
      c = powRe(c, 13);
      c = (c ^ powHt(r[(s + 1) & POW_LT], POW_LR)) >>> 0;
      r[s] = c;
      e[0] = (e[0] ^ c) >>> 0;
      powYe(e);
    }
  }
  const n = new Uint32Array(8);
  const o = POW_BE / 8;
  for (let i = 0; i < 8; i++) {
    powYe(e);
    let s = e[0];
    const a = i * o;
    for (let c = 0; c < o; c++) {
      const d = r[a + c];
      s = (s + d) >>> 0;
      s = powRe(s, 5);
      s = (s ^ powHt(d, POW_HR)) >>> 0;
    }
    n[i] = (s ^ e[2]) >>> 0;
  }
  return n;
}

function powWr(t: Uint32Array): number {
  let e = 0;
  for (let r = 0; r < t.length; r++) {
    const n = t[r];
    if (n === 0) {
      e += 32;
      continue;
    }
    return e + Math.clz32(n);
  }
  return e;
}

function powYr(t: string): Uint8Array {
  const e = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) {
    e[r] = t.charCodeAt(r) & 255;
  }
  return e;
}

async function solveIgrisPow(nonce: string, difficulty: number, timeout = 20000): Promise<string | null> {
  if (difficulty <= 0) return "0";
  const o = nonce + ":";
  const i = Date.now();
  let s = 0;
  const a = 1024;
  for (;;) {
    for (let c = 0; c < a; c++) {
      const d = powGr(powYr(o + s));
      if (powWr(d) >= difficulty) {
        return String(s);
      }
      s++;
    }
    if (Date.now() - i > timeout) return null;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}
