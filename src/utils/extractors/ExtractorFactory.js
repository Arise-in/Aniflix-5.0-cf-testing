import { VmolyExtractor } from './VmolyExtractor';
import { JimaExtractor } from './JimaExtractor';

export class ExtractorFactory {
  static async extract(serverName, url) {
    const serverMap = {
      'vmoly': new VmolyExtractor('Vmoly'),
      'jima': new JimaExtractor('Jima')
    };

    const extractor = serverMap[serverName.toLowerCase()];
    if (!extractor) {
      console.warn(`[ExtractorFactory] No extractor found for server: ${serverName}`);
      return null;
    }

    try {
      return await extractor.extract(url);
    } catch (error) {
      console.error(`[ExtractorFactory] Extraction failed for ${serverName}:`, error);
      return null;
    }
  }
}
