import { SERVER_1_ICON, SERVER_2_ICON, SERVER_3_ICON, SERVER_4_ICON, SERVER_5_ICON, SERVER_6_ICON, SERVER_7_ICON, SERVER_8_ICON, SERVER_9_ICON, SERVER_10_ICON } from "./serverIcons";

function hexToRgb(hex) {
  const normalized = String(hex || "#ef4444").replace("#", "");
  const parsed = parseInt(
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => char + char)
          .join("")
      : normalized,
    16,
  );

  return `${(parsed >> 16) & 255},${(parsed >> 8) & 255},${parsed & 255}`;
}

function envBool(value, fallback = true) {
  if (value === undefined || value === null || value === "") return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  return fallback;
}

function isServerEnabled(envName, fallback = true) {
  const raw = process.env[envName] ?? process.env[`NEXT_PUBLIC_${envName}`];
  return envBool(raw, fallback);
}

export function isZoroEnabled() {
  return isServerEnabled("SERVER_ZORO_ENABLED", false);
}

export function isAnikaiEnabled() {
  return isServerEnabled("SERVER_BELLION_ENABLED", true);
}

export function isBellionEnabled() {
  return isAnikaiEnabled();
}

let cachedAnimePaheKeys = null;

export function getAnimePaheKeys() {
  if (cachedAnimePaheKeys) return cachedAnimePaheKeys;

  cachedAnimePaheKeys = Array.from(
    new Set([
      ...(process.env.ANIMEPAHE_DOMAINS || "")
        .split(/[,\n\r]+/)
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`).replace(/\/$/, "")),
      "https://animepahe.si",
      "https://animepahe.pw",
      "https://animepahe.org",
    ]),
  );

  return cachedAnimePaheKeys;
}

export function getRandomAnimePaheKey() {
  const keys = getAnimePaheKeys();
  return keys[Math.floor(Math.random() * keys.length)];
}

export function getServers() {
  const servers = [];

  if (isServerEnabled("SERVER_IGRIS_ENABLED", true)) {
    const theme = (process.env.NEXT_PUBLIC_SERVER_1_THEME || "#ff0000").replace(/"/g, "");
    const rgb = hexToRgb(theme);
    servers.push({
      name: "Filemoon",
      alias: process.env.NEXT_PUBLIC_SERVER_1_NAME || "Igris",
      type: "aniflix",
      language: "hindi",
      priority: 1,
      icon: SERVER_1_ICON || null,
      theme,
      accentBg: `rgba(${rgb},0.18)`,
      accentBorder: `rgba(${rgb},0.45)`,
      accentText: theme,
      mode: "iframe",
    });
  }

  if (isServerEnabled("SERVER_TANK_ENABLED", true)) {
    const theme = (process.env.NEXT_PUBLIC_SERVER_3_THEME || "#14d0fa").replace(/"/g, "");
    const rgb = hexToRgb(theme);
    servers.push({
      name: "Cloudio",
      alias: "Tank",
      type: "aniflix",
      language: "hindi",
      priority: 2,
      icon: SERVER_3_ICON || null,
      theme,
      accentBg: `rgba(${rgb},0.18)`,
      accentBorder: `rgba(${rgb},0.45)`,
      accentText: theme,
      mode: "iframe",
    });
  }

  if (isServerEnabled("SERVER_TUSK_ENABLED", true)) {
    const theme = (process.env.NEXT_PUBLIC_SERVER_2_THEME || "#30e222").replace(/"/g, "");
    const rgb = hexToRgb(theme);
    servers.push({
      name: "RpmShare",
      alias: process.env.NEXT_PUBLIC_SERVER_2_NAME || "Tusk",
      type: "aniflix",
      language: "hindi",
      priority: 3,
      icon: SERVER_2_ICON || null,
      theme,
      accentBg: `rgba(${rgb},0.18)`,
      accentBorder: `rgba(${rgb},0.45)`,
      accentText: theme,
      mode: "direct",
    });
  }

  if (isServerEnabled("SERVER_DESIDUB_ENABLED", true)) {
    const desidubConfigs = [
      { alias: "Vmoly", icon: SERVER_7_ICON, color: "#4CC9F0", priority: 1.5 },
      { alias: "Mirror", icon: SERVER_8_ICON, color: "#8B5CF6", priority: 3.2 },
      { alias: "Kamish", icon: SERVER_9_ICON, color: "#EF4444", priority: 3.3 },
      { alias: "Jima", icon: SERVER_10_ICON, color: "#14B8A6", priority: 3.4 },
    ];

    for (const config of desidubConfigs) {
      const theme = config.color;
      const rgb = hexToRgb(theme);
      servers.push({
        name: config.alias,
        alias: config.alias,
        type: "aniflix",
        language: "hindi",
        priority: config.priority,
        icon: config.icon || null,
        theme,
        accentBg: `rgba(${rgb},0.18)`,
        accentBorder: `rgba(${rgb},0.45)`,
        accentText: theme,
        mode: "iframe",
      });
    }
  }

  if (isServerEnabled("SERVER_BERU_ENABLED", true)) {
    const theme = (process.env.NEXT_PUBLIC_SERVER_5_THEME || "#a855f7").replace(/"/g, "");
    const rgb = hexToRgb(theme);
    servers.push({
      name: "AnimePahe",
      alias: process.env.NEXT_PUBLIC_SERVER_5_NAME || "Beru",
      type: "animepahe",
      language: "english",
      priority: 4,
      icon: SERVER_5_ICON || null,
      theme,
      accentBg: `rgba(${rgb},0.14)`,
      accentBorder: `rgba(${rgb},0.4)`,
      accentText: theme,
    });
  }

  const theme = (process.env.NEXT_PUBLIC_SERVER_4_THEME || process.env.NEXT_PUBLIC_ZORO_THEME || "#e1a023").replace(
    /"/g,
    "",
  );
  const rgb = hexToRgb(theme);

  servers.push({
    name: "Reanime1",
    alias: "Bellion 1",
    type: "reanime",
    language: "english",
    priority: 5.1,
    icon: SERVER_4_ICON || null,
    theme,
    accentBg: `rgba(${rgb},0.14)`,
    accentBorder: `rgba(${rgb},0.4)`,
    accentText: theme,
  });

  servers.push({
    name: "Reanime2",
    alias: "Bellion 2",
    type: "reanime",
    language: "english",
    priority: 5.2,
    icon: SERVER_4_ICON || null,
    theme,
    accentBg: `rgba(${rgb},0.14)`,
    accentBorder: `rgba(${rgb},0.4)`,
    accentText: theme,
  });
  
  // Anikoto (Iron) - Server 6
  const anikotoTheme = (process.env.NEXT_PUBLIC_SERVER_6_THEME || "#ff0000").replace(/"/g, "");
  const anikotoRgb = hexToRgb(anikotoTheme);
  servers.push({
    name: "Anikoto",
    alias: process.env.NEXT_PUBLIC_SERVER_6_NAME || "Iron",
    type: "aniflix",
    language: "english",
    priority: 5,
    icon: SERVER_6_ICON || null,
    theme: anikotoTheme,
    accentBg: `rgba(${anikotoRgb},0.14)`,
    accentBorder: `rgba(${anikotoRgb},0.4)`,
    accentText: anikotoTheme,
    mode: "iframe",
  });

  return servers;
}

export function getAniflixServers() {
  return getServers()
    .filter((server) => server.type === "aniflix")
    .sort((left, right) => left.priority - right.priority);
}

export function getZoroServer() {
  return getServers().find((server) => server.type === "zoro") || null;
}

export function getAnimePaheServer() {
  return getServers().find((server) => server.type === "animepahe") || null;
}

export const getMyServerAlias = () => process.env.NEXT_PUBLIC_MY_SERVER_ALIAS || "me";

export function recordServerRequest() {
  // Intentionally a no-op. Server health is not tracked on the client.
}

export function getServerHealth() {
  return [
    {
      name: "Bellion",
      info: "Anikai-backed English streaming",
    },
  ];
}
