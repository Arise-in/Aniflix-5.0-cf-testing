import "server-only";

import {
  buildProtectedAnimePaheLink,
  buildProtectedFrameUrl,
  buildProtectedMediaUrl,
} from "@/lib/playbackTokens";

const DIRECT_ANIFLIX_FRAME_HOSTS = new Set([
  "bysedikamoum.com",
  "www.bysedikamoum.com",
  "aniflix.rpmvip.com",
  "www.aniflix.rpmvip.com",
  "aniflix.rpmvip.com",
]);

function shouldBypassAniflixFrameProtection(embedUrl) {
  try {
    const hostname = new URL(embedUrl).hostname.toLowerCase();
    return DIRECT_ANIFLIX_FRAME_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

export async function protectAniflixEmbedUrl(embedUrl) {
  if (!embedUrl) return null;
  if (shouldBypassAniflixFrameProtection(embedUrl)) {
    return embedUrl;
  }
  return buildProtectedFrameUrl(embedUrl);
}

export async function protectAnimePaheLinks(links = []) {
  return Promise.all(
    (links || []).filter(Boolean).map((link) => buildProtectedAnimePaheLink(link)),
  );
}

export async function protectAnimePahePayload(payload) {
  if (!payload) return payload;

  const protectSource = async (source = {}) => ({
    ...source,
    pahe: null,
    embed: source?.embed ? await buildProtectedFrameUrl(source.embed) : null,
    url: source?.url ? await buildProtectedMediaUrl(source.url, source.embed || null) : source?.url || null,
    proxiedUrl: source?.proxiedUrl
      ? await buildProtectedMediaUrl(source.proxiedUrl, source.embed || null)
      : source?.proxiedUrl || null,
    download: source?.download
      ? await buildProtectedMediaUrl(source.download, source.embed || null)
      : source?.download || null,
    mp4: source?.mp4 ? await buildProtectedMediaUrl(source.mp4, source.embed || null) : source?.mp4 || null,
    link: source?.link ? await buildProtectedMediaUrl(source.link, source.embed || null) : source?.link || null,
    streamUrl: source?.streamUrl
      ? await buildProtectedMediaUrl(source.streamUrl, source.embed || null)
      : source?.streamUrl || null,
  });

  const protectDownload = async (download = {}) => ({
    ...download,
    pahe: null,
    embed: download?.embed ? await buildProtectedFrameUrl(download.embed) : null,
    download: download?.download
      ? await buildProtectedMediaUrl(download.download, download.embed || null)
      : download?.download || null,
    link: download?.link ? await buildProtectedMediaUrl(download.link, download.embed || null) : download?.link || null,
    mp4: download?.mp4 ? await buildProtectedMediaUrl(download.mp4, download.embed || null) : download?.mp4 || null,
    streamUrl: download?.streamUrl
      ? await buildProtectedMediaUrl(download.streamUrl, download.embed || null)
      : download?.streamUrl || null,
  });

  const sources = {
    eng: await Promise.all((payload?.sources?.eng || []).map(protectSource)),
    jap: await Promise.all((payload?.sources?.jap || []).map(protectSource)),
  };

  const downloads = {
    eng: await Promise.all((payload?.downloads?.eng || []).map(protectDownload)),
    jap: await Promise.all((payload?.downloads?.jap || []).map(protectDownload)),
  };

  const mp4 = {
    eng: await Promise.all((payload?.mp4?.eng || []).map(protectDownload)),
    jap: await Promise.all((payload?.mp4?.jap || []).map(protectDownload)),
  };

  return {
    ...payload,
    link: payload?.link ? await buildProtectedAnimePaheLink(payload.link) : null,
    embed: payload?.embed ? await buildProtectedFrameUrl(payload.embed) : payload?.embed || null,
    src: payload?.src ? await buildProtectedMediaUrl(payload.src, payload.embed || null) : payload?.src || null,
    proxiedSrc: payload?.proxiedSrc
      ? await buildProtectedMediaUrl(payload.proxiedSrc, payload.embed || null)
      : payload?.proxiedSrc || null,
    downloadUrl: payload?.downloadUrl
      ? await buildProtectedMediaUrl(payload.downloadUrl, payload.embed || null)
      : payload?.downloadUrl || null,
    allSources: await Promise.all((payload?.allSources || []).map(protectSource)),
    downloads,
    sources,
    mp4,
  };
}
