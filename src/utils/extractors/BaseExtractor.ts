import { ExtractorResult } from "./types";

export abstract class BaseExtractor {
  abstract extract(url: string, ...args: any[]): Promise<ExtractorResult>;
}
