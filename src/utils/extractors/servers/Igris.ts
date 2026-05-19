import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class IgrisExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    const defaultHeaders = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Referer": url,
    };

    // 1. Extract the file code from the embed URL
    const match = url.match(/\/e\/([^/]+)/);
    if (!match || !match[1]) {
        throw new Error("Invalid Igris embed URL format. Could not find file code.");
    }
    const fileCode = match[1];
    const urlObj = new URL(url);

    // 2. Fetch the playback config
    const playbackUrl = `${urlObj.origin}/api/videos/${fileCode}/embed/playback`;
    const pbRes = await fetch(playbackUrl, {
      method: 'POST',
      headers: defaultHeaders,
      // Need an empty body usually for these POSTs
      body: "{}"
    });

    // Some require no body, some require Origin. Let's try empty string or just no body first
    if (!pbRes.ok) {
        throw new Error(`Failed to fetch Igris playback data: ${pbRes.status}`);
    }
    const pbData = await pbRes.json();
    if (!pbData.playback) {
        throw new Error("Invalid Igris playback payload");
    }

    // 3. Decrypt the payload
    const { iv, payload, key_parts } = pbData.playback;

    // We assume Node environment where crypto is available globally or we can use webcrypto
    const base64UrlDecode = (str: string) => Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const crypto = await import('crypto');

    const ivBuf = base64UrlDecode(iv);
    const payloadBuf = base64UrlDecode(payload);

    const part1 = base64UrlDecode(key_parts[0]);
    const part2 = base64UrlDecode(key_parts[1]);
    const keyBuf = Buffer.concat([part1, part2]);

    if (keyBuf.length !== 32) {
        throw new Error("Invalid Igris decryption key length");
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, ivBuf);
    const authTag = payloadBuf.subarray(payloadBuf.length - 16);
    const data = payloadBuf.subarray(0, payloadBuf.length - 16);

    decipher.setAuthTag(authTag);
    let decryptedBuf = decipher.update(data);
    decryptedBuf = Buffer.concat([decryptedBuf, decipher.final()]);

    const decrypted = JSON.parse(decryptedBuf.toString());

    if (!decrypted.sources || decrypted.sources.length === 0) {
        throw new Error("No sources found in decrypted Igris payload");
    }

    // Usually the sources list provides quality variants but they all point to the same master.m3u8
    // We just take the highest quality or first one.
    const streamUrl = decrypted.sources[0].url;

    // 4. Fetch timeslider for sprites
    let spritesheet = null;
    try {
        const tsUrl = `${urlObj.origin}/api/videos/${fileCode}/embed/timeslider`;
        const tsRes = await fetch(tsUrl, { headers: defaultHeaders });
        if (tsRes.ok) {
            // It's a VTT file! We can return a pseudo-VTT URL if it was a file,
            // but we might need to proxy it or just return the tsUrl since it responds with VTT.
            spritesheet = tsUrl;
        }
    } catch (e) {}

    return {
      serverName: 'Igris',
      streamUrl,
      isM3U8: streamUrl.includes('.m3u8'),
      headers: {
          "Referer": urlObj.origin + "/"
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
