export interface ServerEntry {
  server_name?: string;
  server_alias?: string;
  name?: string;
  alias?: string;
  stream_provider?: string;
  link?: string;
  prefetch_api?: string;
  is_embed?: boolean;
}

export interface ResolvedServer {
  provider: string;
  name: string;
  type: string;
  alias: string;
  icon: string | null;
  language: string;
  prefetchApi: string | null;
  available: boolean;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  originalName: string;
  rawPayload: ServerEntry;
}

const SERVER_DEFINITIONS: Record<string, Partial<ResolvedServer>> = {
  AnimePahe: {
    alias: "Beru",
    accentText: "#60a5fa",
    accentBg: "rgba(96, 165, 250, 0.15)",
    accentBorder: "rgba(96, 165, 250, 0.3)",
    icon: "beru",
  },
  Anikoto: {
    alias: "Iron",
    accentText: "#94a3b8",
    accentBg: "rgba(148, 163, 184, 0.15)",
    accentBorder: "rgba(148, 163, 184, 0.3)",
    icon: "iron",
  },
  AnimeKai: {
    alias: "Bellion",
    accentText: "#f87171",
    accentBg: "rgba(248, 113, 113, 0.15)",
    accentBorder: "rgba(248, 113, 113, 0.3)",
    icon: "bellion",
  },
  Reanime: {
    alias: "Bellion",
    accentText: "#f87171",
    accentBg: "rgba(248, 113, 113, 0.15)",
    accentBorder: "rgba(248, 113, 113, 0.3)",
    icon: "bellion",
  },
  Bellion: {
    alias: "Bellion",
    accentText: "#f87171",
    accentBg: "rgba(248, 113, 113, 0.15)",
    accentBorder: "rgba(248, 113, 113, 0.3)",
    icon: "bellion",
  },
  Filemoon: {
    alias: "Igris",
    accentText: "#c084fc",
    accentBg: "rgba(192, 132, 252, 0.15)",
    accentBorder: "rgba(192, 132, 252, 0.3)",
    icon: "igris",
  },
  Cloudio: {
    alias: "Tank",
    accentText: "#fb923c",
    accentBg: "rgba(251, 146, 60, 0.15)",
    accentBorder: "rgba(251, 146, 60, 0.3)",
    icon: "tank",
  },
  RpmShare: {
    alias: "Tusk",
    accentText: "#4ade80",
    accentBg: "rgba(74, 222, 128, 0.15)",
    accentBorder: "rgba(74, 222, 128, 0.3)",
    icon: "tusk",
  },
  Vmoly: {
    alias: "Vmoly",
    accentText: "#22d3ee",
    accentBg: "rgba(34, 211, 238, 0.15)",
    accentBorder: "rgba(34, 211, 238, 0.3)",
    icon: "vmoly",
  },
  Mirror: {
    alias: "Mirror",
    accentText: "#c084fc",
    accentBg: "rgba(192, 132, 252, 0.15)",
    accentBorder: "rgba(192, 132, 252, 0.3)",
    icon: "mirror",
  },
  Kamish: {
    alias: "Kamish",
    accentText: "#ef4444",
    accentBg: "rgba(239, 68, 68, 0.15)",
    accentBorder: "rgba(239, 68, 68, 0.3)",
    icon: "kamish",
  },
  Jima: {
    alias: "Jima",
    accentText: "#14b8a6",
    accentBg: "rgba(20, 184, 166, 0.15)",
    accentBorder: "rgba(20, 184, 166, 0.3)",
    icon: "jima",
  },
  Zoro: {
    alias: "Zoro",
    accentText: "#fcd34d",
    accentBg: "rgba(252, 211, 77, 0.15)",
    accentBorder: "rgba(252, 211, 77, 0.3)",
    icon: "zoro",
  },
};

export class ServerAliasResolver {
  static resolve(
    server: ServerEntry,
    languageCategory: "eng" | "sub" | "hindi",
  ): ResolvedServer {
    const rawName =
      server.server_name || server.name || server.stream_provider || "Unknown";
    const mapped =
      SERVER_DEFINITIONS[rawName] ||
      Object.values(SERVER_DEFINITIONS).find(
        (def) => def.alias?.toLowerCase() === rawName.toLowerCase(),
      ) ||
      {};

    const alias = mapped.alias || rawName;
    const provider = rawName;

    const type = [
      "AnimePahe",
      "Zoro",
      "Anikoto",
      "AnimeKai",
      "Bellion",
      "Reanime",
    ].includes(rawName)
      ? ["animekai", "bellion", "reanime"].includes(rawName.toLowerCase())
        ? "reanime"
        : rawName.toLowerCase()
      : "aniflix";

    return {
      provider,
      name: rawName,
      alias,
      type,
      originalName: rawName,
      icon: mapped.icon || null,
      language: languageCategory,
      prefetchApi: server.prefetch_api || null,
      available: true, // If it's in the payload, it's available
      accentText: mapped.accentText || "#ffffff",
      accentBg: mapped.accentBg || "rgba(255, 255, 255, 0.15)",
      accentBorder: mapped.accentBorder || "rgba(255, 255, 255, 0.3)",
      rawPayload: server,
    };
  }
}
