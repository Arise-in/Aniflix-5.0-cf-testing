import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class VmolyExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const defaultHeaders = {
      Referer: "https://vidmoly.biz/",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    };

    // 1. Fetch initial HTML
    const htmlRes = await fetch(url, { headers: defaultHeaders });
    if (!htmlRes.ok) {
      throw new Error(`Failed to fetch Vmoly HTML: ${htmlRes.status}`);
    }
    const html = await htmlRes.text();

    // 2. Extract m3u8 link from JS config
    // Usually looks like: file: 'https://gate-1564-an.vmeas.cloud/hls2/04/02342/ljw5gcrwsigr_n/master.m3u8?...'
    const match = html.match(/file:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/);
    if (!match || !match[1]) {
      throw new Error("Failed to find m3u8 file in Vmoly HTML");
    }

    const streamUrl = match[1];

    // For Vmoly, subtitles are sometimes embedded in the m3u8 directly as tracks or available in HTML.
    // They usually use JWPlayer config. Let's try to extract tracks.
    let subtitles: any[] = [];
    const tracksMatch = html.match(/tracks:\s*(\[[^\]]+\])/);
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
        Referer: "https://vidmoly.biz/",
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
