export function formatWatchMinutes(minutes) {
  if (minutes === null || minutes === undefined) return "0m";
  if (!Number.isFinite(Number(minutes))) return "∞";
  const safeMinutes = Math.max(0, Math.floor(Number(minutes)));
  if (safeMinutes >= 60) {
    const hours = Math.floor(safeMinutes / 60);
    const remainder = safeMinutes % 60;
    return remainder > 0 ? `${hours}h ${remainder}m` : `${hours}h`;
  }
  return `${safeMinutes}m`;
}
