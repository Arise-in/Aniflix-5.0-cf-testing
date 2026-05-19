import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class Streamp2pExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    // Streamp2p uses WebRTC (p2p-media-loader-core) and AES encrypted info payloads.
    // The master playlist is built client-side.
    throw new Error("UNSUPPORTED: Streamp2p server uses WebRTC P2P and requires client-side execution.");
  }
}
