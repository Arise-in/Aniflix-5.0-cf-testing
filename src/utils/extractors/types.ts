export interface ExtractorResult {
  serverName: string;
  streamUrl: string;
  isM3U8: boolean;
  headers: Record<string, string>;
  qualities: any[];
  audios: any[];
  subtitles: any[];
  spritesheet: string | null;
  skipIntro: { start: number; end: number } | null;
  skipOutro: { start: number; end: number } | null;
  thumbnails?: any;
  duration?: number;
}
