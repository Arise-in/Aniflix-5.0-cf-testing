export const MIRURO_SERVER_ALIASES: Record<string, string> = {
  kiwi: "Eclipse",
  bee: "Phantom",
  bonk: "Titan",
  bun: "Nexus",
  ally: "Zenith",
  nun: "Vortex",
  twin: "Nova",
};

export const MIRURO_SERVER_ICONS = ["△", "○", "⬡", "⬟", "◇", "✦", "⬢"];

export function getMiruroServerAlias(provider: string): string {
  const key = String(provider || "").trim();
  if (MIRURO_SERVER_ALIASES[key]) return MIRURO_SERVER_ALIASES[key];
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function getMiruroServerIcon(provider: string): string {
  const key = String(provider || "").trim();
  const index = Math.abs(
    [...key].reduce((total, char) => total + char.charCodeAt(0), 0),
  ) % MIRURO_SERVER_ICONS.length;
  return MIRURO_SERVER_ICONS[index];
}
