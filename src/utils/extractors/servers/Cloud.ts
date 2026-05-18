import { BaseExtractor } from '../BaseExtractor';
import { ExtractorResult } from '../types';

export class CloudExtractor extends BaseExtractor {
  async extract(url: string): Promise<ExtractorResult> {
    throw new Error("UNSUPPORTED: Cloud/Tank server is disabled for extraction.");
  }
}
