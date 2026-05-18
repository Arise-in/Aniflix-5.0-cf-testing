import { VmolyExtractor } from './VmolyExtractor';

export class ExtractorFactory {
  static async extract(serverName, url) {
    const serverMap = {
      'vmoly': new VmolyExtractor('Vmoly')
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
