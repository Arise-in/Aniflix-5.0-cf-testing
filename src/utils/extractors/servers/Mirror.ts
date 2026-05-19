import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class MirrorExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    throw new Error("UNSUPPORTED: Mirror server is disabled for extraction.");
  }
}
