import { BaseExtractor } from './BaseExtractor';

export class VmolyExtractor extends BaseExtractor {
  async extract(url) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36',
          'Referer': 'https://vidmoly.biz/'
        }
      });

      const html = await response.text();
      const match = html.match(/sources:\s*\[\{\s*file:\s*['"]([^'"]+)['"]/);

      if (match && match[1]) {
        return {
          serverName: this.serverName,
          streamUrl: match[1],
          isM3U8: match[1].includes('.m3u8'),
          headers: {
            'Referer': 'https://vidmoly.biz/',
            'Origin': 'https://vidmoly.biz'
          }
        };
      }

      return null;
    } catch (error) {
      console.error(`[VmolyExtractor] Error extracting stream:`, error);
      return null;
    }
  }
}
