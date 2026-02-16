import { getSchedule } from "@/lib/getData";
import { getRandomServer } from "@/utils/serverConfig";
import { NextResponse } from "next/server";

export const runtime = 'edge';

async function resolveAnimeInfo(slug) {
    const baseUrl = getRandomServer().url;
    const url = `${baseUrl}/api/v2/hianime/anime/${slug}`;
    try {
        const resp = await fetch(url, { next: { revalidate: 3600 } });
        const json = await resp.json();
        return {
            anilistId: json?.data?.anime?.info?.anilistId || null,
            poster: json?.data?.anime?.info?.poster || null
        };
    } catch (err) {
        return { anilistId: null, poster: null };
    }
}

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const date = searchParams.get('date');

    if (!date) {
        return NextResponse.json({ success: false, message: "Date is required" }, { status: 400 });
    }

    try {
        const data = await getSchedule(date);
        
        if (data?.scheduledAnimes) {
            const enrichedAnimes = await Promise.all(
                data.scheduledAnimes.map(async (anime) => {
                    const { anilistId, poster } = await resolveAnimeInfo(anime.id);
                    return {
                        ...anime,
                        anilistId,
                        poster
                    };
                })
            );
            data.scheduledAnimes = enrichedAnimes;
        }
        
        return NextResponse.json({ success: true, data });
    } catch (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
}
