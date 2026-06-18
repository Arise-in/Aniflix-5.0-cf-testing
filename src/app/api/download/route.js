import { NextResponse } from "next/server";
import { isZoroEnabled } from "@/utils/serverConfig";
import { getRandomServer } from "@/utils/serverRuntimeConfig";
import { buildProtectedMediaUrl } from "@/lib/playbackTokens";

export const runtime = 'edge';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const episodeId = searchParams.get('episodeId');
    const category = searchParams.get('category') || 'sub';
    const server = searchParams.get('server') || 'hd-2';
    const filename = searchParams.get('filename') || 'episode';
    const action = searchParams.get('action');

    if (!episodeId) {
        return NextResponse.json({ success: false, message: "Episode ID is required" }, { status: 400 });
    }

    if (!isZoroEnabled()) {
        return NextResponse.json({ success: false, message: "Zoro is currently disabled" }, { status: 503 });
    }

    try {
        const baseUrl = getRandomServer()?.url;
        if (!baseUrl) {
            return NextResponse.json({ success: false, message: "Zoro is currently disabled" }, { status: 503 });
        }
        const url = `${baseUrl}/api/v2/hianime/episode/sources?animeEpisodeId=${encodeURIComponent(episodeId)}&server=${server}&category=${category}`;
        
        const resp = await fetch(url, { 
            cache: 'no-store',
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(30000)
        });
        
        if (!resp.ok) {
            return NextResponse.json({ success: false, message: "Failed to fetch sources" }, { status: 500 });
        }
        
        const jsonResponse = await resp.json();
        const sources = jsonResponse?.data?.sources;
        
        if (!sources || sources.length === 0) {
            return NextResponse.json({ success: false, message: "No sources available" }, { status: 404 });
        }

        const streamUrl = sources.find(s => s.quality === "default" || s.quality === "auto")?.url || 
                         sources.find(s => s.quality === "1080p")?.url ||
                         sources[0]?.url;

        if (!streamUrl) {
            return NextResponse.json({ success: false, message: "No stream URL found" }, { status: 404 });
        }

        const proxiedPath = await buildProtectedMediaUrl(streamUrl, null);
        const proxiedUrl = new URL(proxiedPath, request.url).toString();

        if (action === 'proxy') {
            try {
                const streamResponse = await fetch(proxiedUrl, {
                    headers: {
                        'Accept': '*/*',
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                    },
                    signal: AbortSignal.timeout(30000)
                });

                if (!streamResponse.ok) {
                    return NextResponse.json({ success: false, message: "Failed to fetch stream" }, { status: 500 });
                }

                const contentType = streamResponse.headers.get('content-type') || 'application/vnd.apple.mpegurl';
                
                const headers = new Headers();
                headers.set('Content-Type', contentType);
                headers.set('Content-Disposition', `attachment; filename="${filename}.m3u8"`);
                headers.set('Access-Control-Allow-Origin', '*');

                return new NextResponse(streamResponse.body, { status: 200, headers });
            } catch (proxyError) {
                return NextResponse.json({ 
                    success: true, 
                    type: 'direct',
                    url: proxiedUrl,
                    message: "Use external downloader"
                });
            }
        }

        return NextResponse.json({ 
            success: true, 
            type: 'stream',
            url: proxiedUrl,
            rawUrl: streamUrl,
            message: "HLS stream URL - use video downloader"
        });
    } catch (error) {
        console.error("Download API error:", error);
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
}
