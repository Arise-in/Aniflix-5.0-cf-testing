import { BaseExtractor } from "../BaseExtractor";
import { ExtractorResult } from "../types";

export class IgrisExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    throw new Error("IgrisExtractor not implemented yet.");
  }
}
