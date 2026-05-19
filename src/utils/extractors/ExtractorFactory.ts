import { BaseExtractor } from "./BaseExtractor";
import { IronExtractor } from "./servers/Iron";
import { VmolyExtractor } from "./servers/Vmoly";
import { IgrisExtractor } from "./servers/Igris";
import { AbyssExtractor } from "./servers/Abyss";
import { Streamp2pExtractor } from "./servers/Streamp2p";
import { MirrorExtractor } from "./servers/Mirror";
import { CloudExtractor } from "./servers/Cloud";
import { AniflixExtractor } from "./servers/Aniflix";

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
      case "abyss":
        return new AbyssExtractor();
      case "streamp2p":
        return new Streamp2pExtractor();
      case "mirror":
        return new MirrorExtractor();
      case "cloud":
      case "cloudio":
      case "tank":
        return new CloudExtractor();
      case "aniflix":
      case "beru":
      case "animepahe":
      case "tusk":
      case "rpmshare":
        return new AniflixExtractor(); // Fallback
      default:
        return null;
    }
  }
}
