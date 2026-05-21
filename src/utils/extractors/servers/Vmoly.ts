import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class VmolyExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const mirrors = [
      "vidmoly.biz",
      "vidmoly.me",
      "vidmoly.net",
      "vidmoly.to",
    ];
    const parsedInput = new URL(url);
    const candidateUrls = [
      url,
      ...mirrors
        .filter((host) => host !== parsedInput.hostname)
        .map((host) => {
          const next = new URL(url);
          next.hostname = host;
          return next.toString();
        }),
    ];

    const makeHeaders = (targetUrl: string) => ({
      Referer: `${new URL(targetUrl).origin}/`,
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });

    let html = "";
    let resolvedUrl = url;
    let lastError: Error | null = null;

    for (const candidateUrl of candidateUrls) {
      try {
        const htmlRes = await fetch(candidateUrl, {
          headers: makeHeaders(candidateUrl),
          signal: AbortSignal.timeout(12000),
          cache: "no-store",
        });
        if (!htmlRes.ok) {
          throw new Error(`Failed to fetch Vmoly HTML: ${htmlRes.status}`);
        }
        html = await htmlRes.text();
        resolvedUrl = candidateUrl;
        break;
      } catch (error: any) {
        lastError =
          error instanceof Error ? error : new Error(String(error || "Unknown Vmoly fetch error"));
      }
    }

    if (!html) {
      throw lastError || new Error("Failed to fetch Vmoly HTML from any mirror");
    }

    // Unpack any packed javascript blocks in the HTML (Dean Edwards Packer)
    const unpackedHtml = unpackPacker(html);

    // 2. Extract m3u8 link from JS config
    // Usually looks like: file: 'https://gate-1564-an.vmeas.cloud/hls2/04/02342/ljw5gcrwsigr_n/master.m3u8?...'
    const match = unpackedHtml.match(/(?:file|file_link|src|url)\s*:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/i);
    if (!match || !match[1]) {
      throw new Error("Failed to find m3u8 file in Vmoly HTML");
    }

    const streamUrl = match[1];

    // For Vmoly, subtitles are sometimes embedded in the m3u8 directly as tracks or available in HTML.
    // They usually use JWPlayer config. Let's try to extract tracks.
    let subtitles: any[] = [];
    const tracksMatch = unpackedHtml.match(/tracks:\s*(\[[^\]]+\])/);
    if (tracksMatch && tracksMatch[1]) {
      try {
        // Need to carefully parse JS object to JSON
        // We can replace unquoted keys
        const jsonStr = tracksMatch[1]
          .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
          .replace(/'/g, '"');
        const tracks = JSON.parse(jsonStr);
        subtitles = tracks
          .filter((t: any) => t.kind === "captions" || t.kind === "subtitles")
          .map((t: any) => ({
            url: t.file,
            lang: t.label || "Unknown",
          }));
      } catch (e) {
        console.warn("Failed to parse Vmoly tracks", e);
      }
    }

    return {
      serverName: "Vmoly",
      streamUrl,
      isM3U8: true,
      headers: {
        Referer: resolvedUrl,
      },
      qualities: [], // Handled by M3U8
      audios: [], // Handled by M3U8
      subtitles,
      spritesheet: null, // Vmoly usually doesn't have it or we didn't extract it
      skipIntro: null,
      skipOutro: null,
    };
  }
}

/**
 * Unpacks Dean Edwards packed Javascript blocks in the HTML.
 */
function unpackPacker(html: string): string {
  // Regex to find packer code: eval(function(p,a,c,k,e,d)...) or similar variations
  const packerRegex = /eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*.[^)]*\)\s*\{[\s\S]+?return\s+p\s*\}[\s\S]+?\(\s*(['"][\s\S]+?['"])\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"][\s\S]+?['"])\.split\(\s*['"]\|['"]\s*\)\s*,\s*(\d+)\s*,\s*(\{[\s\S]*?\})\s*\)\s*\)/g;

  let unpackedHtml = html;
  let match;

  // Reset regex index
  packerRegex.lastIndex = 0;

  while ((match = packerRegex.exec(html)) !== null) {
    try {
      // Parse params
      const p = eval(match[1]); // packed string
      const a = parseInt(match[2], 10); // base
      const c = parseInt(match[3], 10); // count
      const k = eval(match[4]); // array of words

      // Unpack logic
      let unpacked = p;
      const baseFn = (val: number): string => {
        const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
        if (val < a) return chars[val] || '';
        return baseFn(Math.floor(val / a)) + (chars[val % a] || '');
      };

      for (let i = c - 1; i >= 0; i--) {
        if (k[i]) {
          const word = k[i];
          const code = baseFn(i);
          // Match standard variable word boundary patterns in packer
          unpacked = unpacked.replace(new RegExp('\\b' + code + '\\b', 'g'), word);
        }
      }

      unpackedHtml += "\n/* UNPACKED SOURCE */\n" + unpacked;
    } catch (e) {
      console.error("Failed to unpack a packer block:", e);
    }
  }

  return unpackedHtml;
}
