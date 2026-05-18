export class BaseExtractor {
  constructor(serverName) {
    this.serverName = serverName;
  }

  async extract(url) {
    throw new Error('Method "extract" must be implemented.');
  }
}
