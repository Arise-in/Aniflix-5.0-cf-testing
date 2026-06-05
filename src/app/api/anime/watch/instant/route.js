export const runtime = "edge";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchMiruroSources, collectMiruroPlayableEntries, getMiruroProviderStreamType } from "@/lib/miruro";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const anilistId = searchParams.get('anilistId');
  const episodeId = searchParams.get('episodeId');
  const provider = searchParams.get('provider') || 'zoro';
  const category = searchParams.get('category') || 'sub';

  if (!anilistId || !episodeId || !provider) {
    return NextResponse.json({ error: "Missing required params" }, { status: 400 });
  }

  try {
    const data = await fetchMiruroSources({ anilistId, episodeId, provider, category });
    const entries = collectMiruroPlayableEntries(data);

    if (entries && entries.length > 0) {
      return NextResponse.json({
        success: true,
        source: entries[0]
      });
    }

    return NextResponse.json({ error: "No sources found" }, { status: 404 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
