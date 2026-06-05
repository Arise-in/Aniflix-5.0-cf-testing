export function isAnimePahePlayableUrl(url) {
  if (!url) return false;
  const v = String(url);
  if (/pahe\.win/i.test(v)) return false;
  if (/https?:\/\/kwik\.[^/]+\/[ef]\//i.test(v)) return false;
  return (
    /\.m3u8($|\?)/i.test(v) ||
    /\.mp4($|\?)/i.test(v) ||
    /\/mp4\//i.test(v) ||
    /owocdn\.top/i.test(v) ||
    /\/api\/player\/frame\b/i.test(v)
  );
}

export function getDirectUrl(entry) {
  if (!entry) return null;
  if (isAnimePahePlayableUrl(entry.embed)) return entry.embed;
  if (isAnimePahePlayableUrl(entry.proxiedUrl)) return entry.proxiedUrl;
  if (isAnimePahePlayableUrl(entry.streamUrl)) return entry.streamUrl;
  if (isAnimePahePlayableUrl(entry.mp4)) return entry.mp4;
  if (isAnimePahePlayableUrl(entry.url)) return entry.url;
  return entry.embed || entry.proxiedUrl || entry.streamUrl || entry.mp4 || entry.url || entry.src || entry.link || entry.file || entry.download || null;
}
