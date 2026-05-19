import { BaseExtractor } from '../BaseExtractor';
import { ExtractorResult } from '../types';

export class AniflixExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    throw new Error("UNSUPPORTED: Tusk/RpmShare server is disabled for extraction.");
  }
}
