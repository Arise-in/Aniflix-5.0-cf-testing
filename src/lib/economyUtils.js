export function coerceDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value?.toDate === 'function') {
    try {
      return value.toDate();
    } catch {
      return null;
    }
  }
  if (typeof value?.seconds === 'number') {
    const d = new Date(value.seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function isUnlimitedActive(until, now = Date.now()) {
  const date = coerceDate(until);
  return Boolean(date && date.getTime() > now);
}

export function formatWatchCountdown(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) {
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  }
  return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

export function formatUnlimitedCountdown(until, now = Date.now()) {
  const date = coerceDate(until);
  if (!date) return null;
  const total = Math.max(0, Math.ceil((date.getTime() - now) / 1000));
  if (total <= 0) return null;

  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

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
