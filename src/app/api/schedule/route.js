import { GetScheduleAnilist } from "@/lib/Anilistfunctions";
import { NextResponse } from "next/server";

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const date = searchParams.get('date');
    const tzOffset = Number.parseInt(searchParams.get('tzOffset') || '0', 10);

    if (!date) {
        return NextResponse.json({ success: false, message: "Date is required" }, { status: 400 });
    }

    try {
        const data = await GetScheduleAnilist(date, Number.isFinite(tzOffset) ? tzOffset : 0);
        return NextResponse.json(
            { success: true, data },
            {
                headers: {
                    'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
                },
            }
        );
    } catch (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
}
