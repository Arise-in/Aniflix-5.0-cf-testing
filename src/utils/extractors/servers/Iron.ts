import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class IronExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const defaultHeaders = {
      Referer: "https://aniflix.cc/",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    };

    // 1. Fetch initial HTML to get data-id
    const htmlRes = await fetch(url, { headers: defaultHeaders, cache: "no-store" });
    if (!htmlRes.ok) {
      throw new Error(`Failed to fetch Iron HTML: ${htmlRes.status}`);
    }
    const html = await htmlRes.text();
    const idMatch = html.match(/data-id="([^"]+)"/);
    if (!idMatch) {
      throw new Error("Failed to find data-id in Iron HTML");
    }
    const id = idMatch[1];

    // 2. Fetch getSources
    const sourcesUrl = new URL(url);
    const getSourcesUrl = `${sourcesUrl.origin}/stream/getSources?id=${id}&id=${id}`;

    const sourceRes = await fetch(getSourcesUrl, {
      headers: {
        ...defaultHeaders,
        Referer: url,
        "X-Requested-With": "XMLHttpRequest",
      },
      cache: "no-store",
    });

    if (!sourceRes.ok) {
      throw new Error(`Failed to fetch Iron sources: ${sourceRes.status}`);
    }

    const data = await sourceRes.json();

    if (!data.sources || !data.sources.file) {
      throw new Error("No video file found in Iron response");
    }

    const streamUrl = data.sources.file;

    // Process subtitles
    const subtitles = (data.tracks || [])
      .filter((t: any) => t.kind === "captions")
      .map((t: any) => ({
        url: t.file,
        lang: t.label || "Unknown",
      }));

    // Process thumbnails/spritesheet (vtt)
    const thumbnailsTrack = (data.tracks || []).find(
      (t: any) => t.kind === "thumbnails",
    );
    const spritesheet = thumbnailsTrack ? thumbnailsTrack.file : null;

    return {
      serverName: "Iron",
      streamUrl,
      isM3U8: streamUrl.includes(".m3u8"),
      headers: {
        Referer: sourcesUrl.origin + "/",
      },
      qualities: [], // Can be populated later from m3u8 parsing if needed
      audios: [],
      subtitles,
      spritesheet,
      skipIntro:
        data.intro && data.intro.start !== undefined
          ? { start: data.intro.start, end: data.intro.end }
          : null,
      skipOutro:
        data.outro && data.outro.start !== undefined
          ? { start: data.outro.start, end: data.outro.end }
          : null,
    };
  }
}
