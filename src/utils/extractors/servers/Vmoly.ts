import JSON5 from "json5";
import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

const VMOLY_MIRRORS = [
  "vidmoly.biz",
  "vidmoly.me",
  "vidmoly.net",
  "vidmoly.to",
];

// In-memory cache for successful Vmoly mirror domain
let cachedVmolyMirror: string | null = null;

export class VmolyExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const startTime = Date.now();
    const parsedInput = new URL(url);

    // 1. Resolve mirror origin candidates
    const candidateUrls: string[] = [];
    if (cachedVmolyMirror) {
      const next = new URL(url);
      next.hostname = cachedVmolyMirror;
      candidateUrls.push(next.toString());
    }
    candidateUrls.push(url);
    for (const host of VMOLY_MIRRORS) {
      if (host !== parsedInput.hostname && host !== cachedVmolyMirror) {
        const next = new URL(url);
        next.hostname = host;
        candidateUrls.push(next.toString());
      }
    }

    const makeHeaders = (targetUrl: string) => ({
      Referer: `${new URL(targetUrl).origin}/`,
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    });

    let resolvedUrl = url;
    let lastError: Error | null = null;
    let finalResult: any = null;

    // 2. Fetch HTML from mirror chain concurrently and parse stream
    try {
      finalResult = await Promise.any(
        candidateUrls.map(async (candidateUrl) => {
          const htmlRes = await fetch(candidateUrl, {
            headers: makeHeaders(candidateUrl),
            signal: AbortSignal.timeout(8000),
            cache: "no-store",
          });
          if (!htmlRes.ok) {
            throw new Error(`HTTP status ${htmlRes.status}`);
          }
          const text = await htmlRes.text();
          if (!text) {
            throw new Error("Empty response body");
          }

          let streamUrl = "";
          let subtitles: any[] = [];
          let qualities: any[] = [];
          let parserStage = "mirror_discovery";

          const tryParseStream = (htmlText: string): boolean => {
            // Priority 1: Direct .m3u8 match
            const m3u8Match = htmlText.match(
              /(?:file|file_link|src|url)\s*:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/i,
            );
            if (m3u8Match && m3u8Match[1]) {
              streamUrl = m3u8Match[1];
              return true;
            }

            // Priority 2: Direct .mp4 match
            const mp4Match = htmlText.match(
              /(?:file|file_link|src|url)\s*:\s*['"]([^'"]+\.mp4[^'"]*)['"]/i,
            );
            if (mp4Match && mp4Match[1]) {
              streamUrl = mp4Match[1];
              return true;
            }

            // Priority 3: JWPlayer configuration or inline JSON parser
            const setupMatch = htmlText.match(/setup\s*\(\s*(\{[\s\S]+?\})\s*\)/i);
            if (setupMatch && setupMatch[1]) {
              try {
                const configText = setupMatch[1]
                  .replace(/([\{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
                  .replace(/'/g, '"');
                const config = JSON.parse(configText);
                if (config.file || config.file_link) {
                  streamUrl = config.file || config.file_link;
                  return true;
                }
                if (
                  config.sources &&
                  Array.isArray(config.sources) &&
                  config.sources[0]
                ) {
                  streamUrl =
                    config.sources[0].file ||
                    config.sources[0].src ||
                    config.sources[0].url;
                  qualities = config.sources.map((s: any) => ({
                    url: s.file || s.src || s.url,
                    quality: s.label || s.type || '1080p'
                  }));
                  return true;
                }
              } catch (e) {}
            }

            // Priority 4: Inline sources list
            const sourcesMatch = htmlText.match(/sources\s*:\s*(\[[\s\S]+?\])/i);
            if (sourcesMatch && sourcesMatch[1]) {
              try {
                const sourcesText = sourcesMatch[1]
                  .replace(/([\{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
                  .replace(/'/g, '"');
                const sources = JSON.parse(sourcesText);
                if (Array.isArray(sources) && sources[0]) {
                  streamUrl = sources[0].file || sources[0].src || sources[0].url;
                  qualities = sources.map((s: any) => ({
                    url: s.file || s.src || s.url,
                    quality: s.label || s.type || '1080p'
                  }));
                  return true;
                }
              } catch (e) {}
            }

            return false;
          };

          // First try on the raw HTML
          if (tryParseStream(text)) {
            parserStage = "direct_unpacked_match";
          } else {
            // Try relaxed Dean Edwards Packer unpacking
            parserStage = "dean_edwards_unpacking";
            const unpackedHtml = unpackPacker(text);
            if (tryParseStream(unpackedHtml)) {
              parserStage = "dean_edwards_unpacked_match";
            }
          }

          if (!streamUrl) {
            throw new Error("No stream URL found in mirror");
          }

          // Extract subtitles (JWPlayer tracks) from raw or unpacked HTML
          const extractSubtitles = (htmlText: string) => {
            const tracksMatch = htmlText.match(/tracks:\s*(\[[^\]]+\])/);
            if (tracksMatch && tracksMatch[1]) {
              try {
                const jsonStr = tracksMatch[1]
                  .replace(/([\{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
                  .replace(/'/g, '"');
                const tracks = JSON.parse(jsonStr);
                subtitles = tracks
                  .filter((t: any) => t.kind === "captions" || t.kind === "subtitles")
                  .map((t: any) => ({
                    url: t.file,
                    lang: t.label || t.lang || "Unknown",
                  }));
              } catch (e) {
                console.warn("[VmolyExtractor] Failed to parse tracks", e);
              }
            }
          };

          extractSubtitles(text);
          if (subtitles.length === 0) {
            const unpacked = unpackPacker(text);
            extractSubtitles(unpacked);
          }

          return { streamUrl, subtitles, qualities, url: candidateUrl, parserStage };
        })
      );

      resolvedUrl = finalResult.url;
      cachedVmolyMirror = new URL(resolvedUrl).hostname; // Cache working mirror

    } catch (error: any) {
      if (error instanceof AggregateError) {
        lastError =
          error.errors[error.errors.length - 1] ||
          new Error("All Vmoly mirror fetches failed");
      } else {
        lastError =
          error instanceof Error
            ? error
            : new Error(String(error || "Unknown Vmoly fetch error"));
      }
    }

    const duration = Date.now() - startTime;

    if (!finalResult || !finalResult.streamUrl) {
      console.error("[VmolyExtractor] FAILED: Could not parse stream URL from any mirror", {
        duration,
        reason: lastError?.message,
      });
      return {
        serverName: "Vmoly",
        streamUrl: "",
        isM3U8: true,
        headers: {},
        qualities: [],
        audios: [],
        subtitles: [],
        spritesheet: null,
        skipIntro: null,
        skipOutro: null,
        status: "FAILED",
        errorMessage:
          lastError?.message || "Failed to find stream URL in Vmoly HTML or unpacked JS payload",
        resolutionTimeMs: duration,
      } as any;
    }

    console.log("[VmolyExtractor] RESOLVED: Playback successfully extracted", {
      host: "Vmoly",
      domain: new URL(resolvedUrl).hostname,
      stage: finalResult.parserStage,
      duration,
    });

    return {
      serverName: "Vmoly",
      streamUrl: finalResult.streamUrl,
      isM3U8: finalResult.streamUrl.includes(".m3u8"),
      headers: {
        Referer: resolvedUrl,
      },
      qualities: finalResult.qualities,
      audios: [],
      subtitles: finalResult.subtitles,
      spritesheet: null,
      skipIntro: null,
      skipOutro: null,
      status: "RESOLVED",
      resolutionTimeMs: duration,
    } as any;
  }
}

/**
 * Unpacks Dean Edwards packed Javascript blocks in the HTML with relaxed matching rules.
 */
function unpackPacker(html: string): string {
  // Balanced regex to safely match the tail call of the eval block without getting tripped by internals
  const packerRegex =
    /eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[^{]+\)\s*\{[\s\S]+?return\s+p;?\s*\}[\s\S]*?\(\s*((?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"))\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*((?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"))\.split\(\s*['"]\|['"]\s*\)/gi;

  let unpackedHtml = html;
  let match;

  packerRegex.lastIndex = 0;

  while ((match = packerRegex.exec(html)) !== null) {
    try {
      const p = JSON5.parse(match[1]); // packed string
      const a = parseInt(match[2], 10); // base
      const c = parseInt(match[3], 10); // count
      const k = JSON5.parse(match[4]).split('|'); // array of words

      let unpacked = p;
      const baseFn = (val: number): string => {
        const chars =
          "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
        if (val < a) return chars[val] || "";
        return baseFn(Math.floor(val / a)) + (chars[val % a] || "");
      };

      for (let i = c - 1; i >= 0; i--) {
        if (k[i]) {
          const word = k[i];
          const code = baseFn(i);
          unpacked = unpacked.replace(
            new RegExp("\\b" + code + "\\b", "g"),
            word,
          );
        }
      }

      unpackedHtml += "\n/* UNPACKED SOURCE */\n" + unpacked;
    } catch (e) {
      console.error("[VmolyExtractor] Failed to unpack packer block:", e);
    }
  }

  return unpackedHtml;
}
