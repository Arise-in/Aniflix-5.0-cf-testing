import { BaseExtractor } from "./BaseExtractor";
import { IronExtractor } from "./servers/Iron";
import { VmolyExtractor } from "./servers/Vmoly";
import { IgrisExtractor } from "./servers/Igris";

export class ExtractorFactory {
  static getExtractor(alias: string): BaseExtractor | null {
    switch (alias.toLowerCase()) {
      case "iron":
      case "anikoto":
        return new IronExtractor();
      case "vmoly":
        return new VmolyExtractor();
      case "igris":
      case "filemoon":
        return new IgrisExtractor();
      default:
        return null;
    }
  }
}
