import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";
import JSON5 from "json5";

export class ReanimeExtractor extends BaseExtractor {
  private async sha256hex(s: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(s);
    const hash = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  private rt(b64: string): Uint8Array {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  private async le(seed: string) {
    let e = seed;
    for (let i = 0; i < 3; i++) e = await this.sha256hex(e + i);
    let l = e;
    for (let i = 0; i < 3; i++) l = await this.sha256hex(l + i);
    return {
      keyField: "kf_" + e.substring(8, 16),
      ivField: "ivf_" + e.substring(16, 24),
      containerName: "cd_" + e.substring(24, 32),
      arrayName: "ad_" + e.substring(32, 40),
      objectName: "od_" + e.substring(40, 48),
      tokenField: e.substring(48, 64) + "_" + e.substring(56, 64),
      keyFrag2Field: l.substring(0, 16) + "_" + l.substring(16, 24),
    };
  }

  private async runWasm(
    wasmB64: string,
    frag1: Uint8Array,
    kf2: Uint8Array,
    T_bytes: Uint8Array,
    seedInt: number,
  ) {
    // Note: Cloudflare Edge workers typically disable dynamic `WebAssembly.instantiate` from arbitrary bytes.
    // However, the prompt specifies "The WASM is executed via Node.js WebAssembly.instantiate using the binary embedded in the page"
    // and asks to port it. If it fails on Cloudflare, it will need a reverse-engineered JS equivalent of:
    // out[i] = ((frag1[i] ^ kf2[i] ^ T[i]) * 2 + 16) & 0xFF) ^ ((i * 35 + seed_int) & 0xFF)

    // We will attempt the exact Javascript equivalent of the WASM to bypass Cloudflare `unsafe-eval` completely.
    const len = frag1.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        // Reverse-engineered formula from `reanimereadme.md`
        out[i] = (((frag1[i] ^ kf2[i] ^ T_bytes[i]) * 2 + 16) & 0xFF) ^ ((i * 35 + seedInt) & 0xFF);
    }
    return out;
  }

  private extractSsrObj(html: string) {
    const m = html.match(/\{type:"data",data:(\{)/);
    if (!m) throw new Error("SSR data block not found");
    let depth = 0;
    const start = html.indexOf("{", m.index! + m[0].length - 1);
    for (let i = start; i < html.length; i++) {
      if (html[i] === "{") depth++;
      else if (html[i] === "}") {
        if (--depth === 0) return html.slice(start, i + 1);
      }
    }
    throw new Error("SSR brace matching failed");
  }

  async extract(url: string, ...args: any[]): Promise<ExtractorResult> {
    const embedHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      Referer: "https://reanime.to/",
    };

    const response = await fetch(url, { headers: embedHeaders });
    if (!response.ok) {
      throw new Error(`Reanime HTTP ${response.status} from ${url}`);
    }

    const html = await response.text();
    const ssrString = this.extractSsrObj(html);

    // Use JSON5 to safely parse the JavaScript object literal string instead of `eval()` or `new Function()`.
    // This avoids Remote Code Execution (RCE) vulnerabilities.
    const data = JSON5.parse(ssrString);

    const seed = data.obfuscation_seed;
    const fields = await this.le(seed);
    const ocd = data.obfuscated_crypto_data;
    const obj =
      ocd[fields.containerName][fields.arrayName][0][fields.objectName];

    const frag1 = this.rt(obj[fields.keyField]);
    const iv = this.rt(obj[fields.ivField]);
    const kf2 = this.rt(data[fields.keyFrag2Field]);
    const token = data[fields.tokenField];

    if (!token) throw new Error("Token field missing from embed data");

    const tokRes = await fetch(`https://flixcloud.cc/api/m3u8/${token}`, {
      headers: embedHeaders,
    });
    if (!tokRes.ok) throw new Error(`Token API HTTP ${tokRes.status}`);
    const tokData = await tokRes.json();

    const vidKeyHash = await this.sha256hex(token + "vid");
    const keyKeyHash = await this.sha256hex(token + "key");
    const vidKey = vidKeyHash.substring(0, 10);
    const keyKey = keyKeyHash.substring(0, 10);

    const v_bytes = this.rt(tokData[vidKey]);
    const T_bytes = this.rt(tokData[keyKey]);

    if (!v_bytes.length || !T_bytes.length)
      throw new Error(`Token missing fields`);

    const wasmOut = await this.runWasm(
      data.w_payload,
      frag1,
      kf2,
      T_bytes,
      parseInt(seed.substring(0, 8), 16),
    );

    // PBKDF2 using WebCrypto
    const encoder = new TextEncoder();
    const importedKey = await crypto.subtle.importKey(
      "raw",
      wasmOut,
      { name: "PBKDF2" },
      false,
      ["deriveBits"],
    );
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: encoder.encode(seed),
        iterations: 1000,
        hash: "SHA-256",
      },
      importedKey,
      32 * 8,
    );

    const r = new Uint8Array(derivedBits);
    for (let i = 0; i < 32; i++) {
      r[i] ^= seed.charCodeAt(i % seed.length);
    }

    const aesKeyHash = await crypto.subtle.digest("SHA-256", r);

    // AES-256-CBC Decryption using WebCrypto
    const aesKey = await crypto.subtle.importKey(
      "raw",
      aesKeyHash,
      { name: "AES-CBC" },
      false,
      ["decrypt"],
    );

    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv: iv },
      aesKey,
      v_bytes,
    );

    const streamUrl = new TextDecoder().decode(decryptedBuffer).trim();
    if (!streamUrl.startsWith("http")) {
      throw new Error(`Unexpected URL: ${streamUrl}`);
    }

    const subtitles = (data.subtitles ?? []).map((s: any) => ({
      url: s.url,
      lang: s.language || "Unknown",
      label: s.language || "Unknown",
    }));

    return {
      serverName: "Reanime",
      streamUrl: streamUrl,
      isM3U8: true,
      subtitles: subtitles,
      headers: { Referer: "https://flixcloud.cc/" },
      skipIntro: data.intro_chapter
        ? { start: data.intro_chapter.start, end: data.intro_chapter.end }
        : undefined,
      skipOutro: data.outro_chapter
        ? { start: data.outro_chapter.start, end: data.outro_chapter.end }
        : undefined,
    };
  }
}
