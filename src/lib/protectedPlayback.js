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
  return embedUrl || null;
}

export async function protectAnimePaheLinks(links = []) {
  return Promise.all(
    (links || []).filter(Boolean).map((link) => buildProtectedAnimePaheLink(link)),
  );
}

export const shouldProtectMedia = (value, isPlayable = true) => {
  if (!value) return false;
  if (isPlayable === false) return false;
  const text = String(value);
  if (/pahe\.win/i.test(text)) return false;
  if (/https?:\/\/kwik\.[^/]+\/[ef]\//i.test(text)) return false;
  return true;
};

export const isKwikEmbed = (value) => {
  if (!value) return false;
  return /kwik\.[^/]+\/[ef]\//i.test(String(value));
};

export async function protectAnimePahePayload(payload) {
  if (!payload) return payload;

  const protectSource = async (source = {}) => ({
    ...source,
    pahe: null,
    // kwik.cx blocks iframe embedding (X-Frame-Options), so never wrap
    // kwik embed URLs with buildProtectedFrameUrl – they would just cause
    // a redirect to a URL the browser can't load in an iframe.
    embed: source?.embed ? await buildProtectedFrameUrl(source.embed) : null,
    url: shouldProtectMedia(source?.url, source?.isPlayable) ? await buildProtectedMediaUrl(source.url, source.embed || null) : source?.url || null,
    proxiedUrl: source?.proxiedUrl
      ? shouldProtectMedia(source?.proxiedUrl, source?.isPlayable)
        ? await buildProtectedMediaUrl(source.proxiedUrl, source.embed || null)
        : source?.proxiedUrl || null
      : source?.proxiedUrl || null,
    download: shouldProtectMedia(source?.download, source?.isPlayable)
      ? await buildProtectedMediaUrl(source.download, source.embed || null)
      : source?.download || null,
    mp4: shouldProtectMedia(source?.mp4, source?.isPlayable)
      ? await buildProtectedMediaUrl(source.mp4, source.embed || null)
      : source?.mp4 || null,
    link: shouldProtectMedia(source?.link, source?.isPlayable)
      ? await buildProtectedMediaUrl(source.link, source.embed || null)
      : source?.link || null,
    streamUrl: shouldProtectMedia(source?.streamUrl, source?.isPlayable)
      ? await buildProtectedMediaUrl(source.streamUrl, source.embed || null)
      : source?.streamUrl || null,
  });

  const protectDownload = async (download = {}) => ({
    ...download,
    pahe: null,
    embed: download?.embed ? await buildProtectedFrameUrl(download.embed) : null,
    download: shouldProtectMedia(download?.download, download?.isPlayable)
      ? await buildProtectedMediaUrl(download.download, download.embed || null)
      : download?.download || null,
    link: shouldProtectMedia(download?.link, download?.isPlayable)
      ? await buildProtectedMediaUrl(download.link, download.embed || null)
      : download?.link || null,
    mp4: shouldProtectMedia(download?.mp4, download?.isPlayable)
      ? await buildProtectedMediaUrl(download.mp4, download.embed || null)
      : download?.mp4 || null,
    streamUrl: shouldProtectMedia(download?.streamUrl, download?.isPlayable)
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
    embed: payload?.embed ? await buildProtectedFrameUrl(payload.embed) : null,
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
