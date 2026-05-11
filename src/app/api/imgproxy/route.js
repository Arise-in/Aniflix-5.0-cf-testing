import { NextResponse } from "next/server";

export const runtime = 'edge';

// Allowed domains for security
const ALLOWED_HOSTS = [
  "s4.anilist.co",
  "artworks.thetvdb.com",
  "media.kitsu.io",
  "media.kitsu.app",
  "image.tmdb.org",
  "cdn.noitatnemucod.net",
  "img.flawlessfiles.com",
  "lh3.googleusercontent.com",
  "firebasestorage.googleapis.com",
  "i.pravatar.cc",
  "api.dicebear.com",
  "cdn.myanimelist.net",
  "i.ytimg.com",
  "a.storyblok.com",
  "img.ani.zip",
  "ani.zip",
  "ani-zip.com",
  "iili.io",
  "i.animepahe.si",
  "i.animepahe.pw",
  "freeimage.host",
  "i.ibb.co",
  "cdn.anime-planet.com",
];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");

  if (!url) return new NextResponse("Missing url", { status: 400 });

  try {
    const parsed = new URL(url);
    if (!ALLOWED_HOSTS.includes(parsed.hostname)) {
      return new NextResponse("Forbidden host", { status: 403 });
    }

    const upstreamHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache",
        "Sec-Ch-Ua": '"Not(A:Brand";v="24", "Chromium";v="122", "Google Chrome";v="122"',
        "Sec-Ch-Ua-Mobile": "?0",
        "Sec-Ch-Ua-Platform": '"Windows"',
        "Sec-Fetch-Dest": "image",
        "Sec-Fetch-Mode": "no-cors",
        "Sec-Fetch-Site": "cross-site",
    };
    if (parsed.hostname.includes("animepahe")) {
      // AnimePahe snapshots often prefer their primary domain as Referer
      upstreamHeaders.Referer = "https://animepahe.pw/";
    }

    let res = await fetch(url, {
      headers: upstreamHeaders,
      next: { revalidate: 86400 },
    });

    // Fallback for AnimePahe via DuckDuckGo proxy if direct fetch fails (often 403)
    if (!res.ok && res.status === 403 && parsed.hostname.includes("animepahe")) {
      const ddgProxyUrl = `https://external-content.duckduckgo.com/iu/?u=${encodeURIComponent(url)}`;
      res = await fetch(ddgProxyUrl, {
        headers: { "User-Agent": upstreamHeaders["User-Agent"] },
        next: { revalidate: 86400 },
      });
    }

    if (!res.ok) return new NextResponse("Upstream error", { status: res.status });

    const buffer = await res.arrayBuffer();
    const contentType = res.headers.get("content-type") || "image/jpeg";

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return new NextResponse("Proxy error", { status: 500 });
  }
}
