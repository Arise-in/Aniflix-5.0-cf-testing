import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";
import { solveIgrisPow } from "./igrisPow";

const IGRIS_MIRRORS = [
  "bysedikamoum.com",
  "bysekoze.com",
  "byse.sx",
  "filemoon.xyz",
  "filemoon.sx",
  "filemoon.la",
  "filemoon.work",
  "filemoon.live",
  "filemoon.cc",
  "filemoon.org"
];

// In-memory cache for successful mirror discovery
let cachedIgrisOrigin: string | null = null;

// Helper function to generate a random 32-character hex fingerprint string
function generateFingerprintId(): string {
  const chars = "abcdef0123456789";
  let result = "";
  for (let i = 0; i < 32; i++) {
    result += chars[Math.floor(Math.random() * 16)];
  }
  return result;
}

export class IgrisExtractor extends BaseExtractor {
  async extract(url: string, options?: {
    solution?: string;
    pow_token?: string;
    apiDomain?: string;
    fileCode?: string;
    fingerprint?: any;
    delegateCaptcha?: boolean;
  }): Promise<ExtractorResult> {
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
    const fileCode = options?.fileCode || match[1];

    let apiDomain = options?.apiDomain || "";
    let embedFrameUrl = url;
    let detailsData: any = null;
    let lastError: Error | null = null;
    let parserStage = "mirror_discovery";

    // 3. Probing details endpoint to find active rotated domain concurrently (if not provided)
    if (!apiDomain) {
      try {
        const detailsResult = await Promise.any(
          candidateOrigins.map(async (origin) => {
            const detailsUrl = `${origin}/api/videos/${fileCode}/embed/details`;
            const res = await fetch(detailsUrl, {
              headers: makeHeaders(url),
              signal: AbortSignal.timeout(4000),
              cache: "no-store"
            });
            if (!res.ok) {
              throw new Error(`HTTP status ${res.status}`);
            }
            const data = await res.json();
            if (data && (data.embed_frame_url || data.code)) {
              return { data, origin };
            }
            throw new Error("Invalid details data structure");
          })
        );
        detailsData = detailsResult.data;
        apiDomain = detailsResult.origin;
        if (detailsData.embed_frame_url) {
          embedFrameUrl = detailsData.embed_frame_url;
          apiDomain = new URL(embedFrameUrl).origin;
        }
        cachedIgrisOrigin = detailsResult.origin; // Cache discovered mirror
      } catch (err: any) {
        lastError = err instanceof AggregateError ? err.errors[0] : err;
      }

      if (!apiDomain) {
        const resolutionTime = Date.now() - startTime;
        console.error("[IgrisExtractor] FAILED: Details endpoint failed across mirrors concurrently", {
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
    } else {
      // Re-construct embedFrameUrl from fileCode and apiDomain if not provided
      embedFrameUrl = `${apiDomain}/e/${fileCode}`;
    }

    // 4. Fetch the playback payload config
    parserStage = "playback_handshake";
    let pbData: any = null;
    try {
      const playbackUrl = `${apiDomain}/api/videos/${fileCode}/embed/playback`;
      const fingerprint = options?.fingerprint || {
        viewer_id: generateFingerprintId(),
        device_id: generateFingerprintId(),
        confidence: 0.6
      };
      
      const playbackHeaders: Record<string, string> = {
        ...makeHeaders(embedFrameUrl, apiDomain),
        "Content-Type": "application/json",
        "x-embed-parent": url
      };

      let pbRes: Response | null = null;

      // If solution is already pre-solved by the client, verify it immediately
      if (options?.solution && options?.pow_token) {
        console.log("[IgrisExtractor] Using client-provided POW solution. Verifying...");
        const verifyUrl = `${apiDomain}/api/videos/${fileCode}/embed/captcha/verify`;
        const verifyRes = await fetch(verifyUrl, {
          method: 'POST',
          headers: {
            ...makeHeaders(embedFrameUrl, apiDomain),
            "Content-Type": "application/json",
            "x-embed-parent": url
          },
          body: JSON.stringify({
            pow_token: options.pow_token,
            solution: options.solution,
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
        
        playbackHeaders["X-Captcha-Token"] = verifyData.token;
        pbRes = await fetch(playbackUrl, { 
          method: 'POST',
          headers: playbackHeaders,
          body: JSON.stringify({ fingerprint }),
          signal: AbortSignal.timeout(8000)
        });
      } else {
        // Normal playback request
        pbRes = await fetch(playbackUrl, { 
          method: 'POST',
          headers: playbackHeaders,
          body: JSON.stringify({ fingerprint }),
          signal: AbortSignal.timeout(8000)
        });

        if (pbRes.status === 428) {
          console.log("[IgrisExtractor] Playback request returned HTTP 428. Captcha/POW required.");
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

          // If delegated solving is requested, return challenge details to the client
          if (options?.delegateCaptcha) {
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
              status: 'CAPTCHA_REQUIRED',
              errorMessage: 'POW challenge verification required',
              resolutionTimeMs: resolutionTime,
              // extra metadata for delegation
              pow_nonce: captchaData.pow_nonce,
              pow_difficulty: captchaData.pow_difficulty,
              pow_token: captchaData.pow_token,
              apiDomain,
              fileCode,
              fingerprint
            } as any;
          }

          console.log("[IgrisExtractor] Solving POW challenge on-server...", { difficulty: captchaData.pow_difficulty });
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
