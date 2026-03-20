export function normalizeSkipWindow(skip) {
  const startTime = Number(skip?.startTime);
  const endTime = Number(skip?.endTime);

  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
    return null;
  }

  return {
    text: typeof skip?.text === "string" ? skip.text.trim() : "",
    startTime,
    endTime,
  };
}

export function serializeSkipWindows(skiptimes = []) {
  return (skiptimes || []).map(normalizeSkipWindow).filter(Boolean);
}

export function getActiveSkipWindow(skiptimes = [], currentTime = 0) {
  const time = Number(currentTime);
  if (!Number.isFinite(time)) return null;

  return (
    serializeSkipWindows(skiptimes).find(
      (entry) => time >= entry.startTime && time <= entry.endTime,
    ) || null
  );
}

export function getSkipWindowKey(skip) {
  const normalized = normalizeSkipWindow(skip);
  if (!normalized) return null;

  return `${normalized.text}:${normalized.startTime}:${normalized.endTime}`;
}

export function getSkipLabel(skip) {
  const text = normalizeSkipWindow(skip)?.text;
  if (!text) return "Skip";
  if (/opening|intro/i.test(text)) return "Skip Intro";
  if (/ending|outro/i.test(text)) return "Skip Outro";
  return `Skip ${text}`;
}

export function getSkipKind(skip) {
  const text = normalizeSkipWindow(skip)?.text || "";
  return /ending|outro/i.test(text) ? "outro" : "intro";
}

export function getSkipSegments(skiptimes = [], duration = 0) {
  const totalDuration = Number(duration);
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) return [];

  return serializeSkipWindows(skiptimes)
    .map((skip) => {
      const startTime = Math.max(0, Math.min(skip.startTime, totalDuration));
      const endTime = Math.max(0, Math.min(skip.endTime, totalDuration));
      if (endTime <= startTime) return null;

      return {
        ...skip,
        key: getSkipWindowKey(skip),
        kind: getSkipKind(skip),
        left: (startTime / totalDuration) * 100,
        width: ((endTime - startTime) / totalDuration) * 100,
      };
    })
    .filter(Boolean);
}

export function getSkipStateKey(title = "", skiptimes = []) {
  return `${title || ""}|${serializeSkipWindows(skiptimes)
    .map((skip) => getSkipWindowKey(skip))
    .join("|")}`;
}
