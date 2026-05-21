import { BaseExtractor } from "./BaseExtractor";
import { IronExtractor } from "./servers/Iron";
import { VmolyExtractor } from "./servers/Vmoly";
import { MirrorExtractor } from "./servers/Mirror";
import { CloudExtractor } from "./servers/Cloud";
import { IgrisExtractor } from "./servers/Igris";
import { AniflixExtractor } from "./servers/Aniflix";
import { ReanimeExtractor } from "./servers/Reanime";

export class ExtractorFactory {
  static getExtractor(alias: string): BaseExtractor | null {
    switch (alias.toLowerCase()) {
      case "iron":
      case "anikoto":
        return new IronExtractor();
      case "reanime":
        return new ReanimeExtractor();
      case "vmoly":
        return new VmolyExtractor();
      case "mirror":
        return new MirrorExtractor();
      case "cloud":
      case "cloudio":
      case "tank":
        return new CloudExtractor();
      case "igris":
      case "filemoon":
        return new IgrisExtractor();
      case "aniflix":
      case "beru":
      case "animepahe":
      case "tusk":
      case "rpmshare":
        return new AniflixExtractor(); // Fallback for other implemented servers
      default:
        return null;
    }
  }
}
