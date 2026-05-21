import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class IgrisExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const defaultHeaders = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Referer": url,
    };

    // 1. Extract the file code from the embed URL
    // Supports /e/filecode, /d63/filecode, /xd0/filecode, /olk/filecode, /uyatl/filecode
    const match = url.match(/\/(?:e|d63|xd0|olk|uyatl|dua0)\/([a-zA-Z0-9_-]{12})/);
    if (!match || !match[1]) {
        throw new Error("Invalid Igris embed URL format. Could not find file code.");
    }
    const fileCode = match[1];
    const urlObj = new URL(url);

    // 2. Fetch the details endpoint to resolve the rotated player domain
    let apiDomain = urlObj.origin;
    let embedFrameUrl = url;

    try {
        const detailsUrl = `${urlObj.origin}/api/videos/${fileCode}/embed/details`;
        const detailsRes = await fetch(detailsUrl, { headers: defaultHeaders, cache: "no-store" });
        if (detailsRes.ok) {
            const details = await detailsRes.json();
            if (details.embed_frame_url) {
                embedFrameUrl = details.embed_frame_url;
                apiDomain = new URL(embedFrameUrl).origin;
            }
        }
    } catch (e) {
        console.warn("[IgrisExtractor] Failed to fetch details, falling back to original origin:", e);
    }

    // 3. Fetch the playback config with fingerprint details and proper headers
    const playbackUrl = `${apiDomain}/api/videos/${fileCode}/embed/playback`;
    const pbRes = await fetch(playbackUrl, { 
      method: 'POST',
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Content-Type": "application/json",
        "Accept": "*/*",
        "Referer": embedFrameUrl,
        "Origin": apiDomain,
        "x-embed-parent": url
      },
      body: JSON.stringify({
        fingerprint: {
          viewer_id: "11ebe1422c374cfca5ed041e56287cff",
          device_id: "adb0197dd4784099905c41c8589a1bb6",
          confidence: 0.91
        }
      })
    });
    
    if (!pbRes.ok) {
        throw new Error(`Failed to fetch Igris playback data: ${pbRes.status}`);
    }
    const pbData = await pbRes.json();
    if (!pbData.playback) {
        throw new Error("Invalid Igris playback payload");
    }

    // 4. Decrypt the payload using Web Crypto APIs (fully compatible with Edge and Node runtimes)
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

    const ivBuf = base64UrlDecode(iv);
    const payloadBuf = base64UrlDecode(payload);
    
    const part1 = base64UrlDecode(key_parts[0]);
    const part2 = base64UrlDecode(key_parts[1]);
    
    const keyBuf = new Uint8Array(part1.length + part2.length);
    keyBuf.set(part1, 0);
    keyBuf.set(part2, part1.length);

    if (keyBuf.length !== 32) {
        throw new Error("Invalid Igris decryption key length");
    }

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
        iv: ivBuf,
        tagLength: 128
      },
      cryptoKey,
      payloadBuf
    );

    const decryptedText = new TextDecoder().decode(decryptedBuffer);
    const decrypted = JSON.parse(decryptedText);
    
    if (!decrypted.sources || decrypted.sources.length === 0) {
        throw new Error("No sources found in decrypted Igris payload");
    }

    const streamUrl = decrypted.sources[0].url;

    // 5. Fetch timeslider for sprites
    let spritesheet = null;
    try {
        const tsUrl = `${apiDomain}/api/videos/${fileCode}/embed/timeslider`;
        const tsRes = await fetch(tsUrl, { headers: defaultHeaders, cache: "no-store" });
        if (tsRes.ok) {
            spritesheet = tsUrl;
        }
    } catch (e) {}

    return {
      serverName: 'Igris',
      streamUrl,
      isM3U8: streamUrl.includes('.m3u8'),
      headers: {
          "Referer": embedFrameUrl,
      },
      qualities: decrypted.sources.map((s: any) => ({
          url: s.url,
          quality: s.label
      })),
      audios: [], // Embedded in HLS
      subtitles: (decrypted.tracks || []).map((t: any) => ({
          url: t.url,
          lang: t.label || 'Unknown'
      })),
      spritesheet,
      skipIntro: null,
      skipOutro: null
    };
  }
}
