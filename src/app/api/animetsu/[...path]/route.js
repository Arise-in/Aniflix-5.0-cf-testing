import { NextResponse } from "next/server";

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const path = params.path; // Array of path segments (e.g., ["api", "home"])
  const { searchParams } = new URL(request.url);
  const searchParamsStr = searchParams.toString() ? `?${searchParams.toString()}` : '';

  const baseUrl = process.env.NEXT_PUBLIC_ANIMETSU_API_URL || "https://api.aniflix.uno";
  const targetUrl = `${baseUrl}/${path.join('/')}${searchParamsStr}`;

  // Limit server-side proxy fetches to 3 seconds to avoid gateway timeouts
  const timeoutMs = 3000;
  let signal;
  let timer;
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    signal = AbortSignal.timeout(timeoutMs);
  } else {
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), timeoutMs);
    signal = controller.signal;
  }

  try {
    const response = await fetch(targetUrl, {
      signal,
      headers: {
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      }
    });

    if (timer) clearTimeout(timer);

    if (!response.ok) {
      return NextResponse.json(
        { success: false, error: `Animetsu proxy returned status ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      }
    });
  } catch (error) {
    if (timer) clearTimeout(timer);
    console.error(`[Animetsu Proxy Router] Failed to fetch ${targetUrl}:`, error);
    return NextResponse.json(
      { success: false, error: "Animetsu proxy request timeout or connection failure" },
      { status: 504 }
    );
  }
}
