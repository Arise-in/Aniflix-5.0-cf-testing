export const runtime = "edge";
import { NextResponse } from "next/server";
import { fetchMiruroSources, collectMiruroPlayableEntries } from "@/lib/miruro";

export async function GET() {
  try {
    const rawData = await fetchMiruroSources({
      anilistId: "130298",
      episodeId: "animedunya:48316:1",
      provider: "dune",
      category: "sub"
    });
    
    return NextResponse.json({
      success: true,
      rawDataPresent: !!rawData,
      rawDataType: typeof rawData,
      playableEntries: rawData ? collectMiruroPlayableEntries(rawData) : []
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      errorName: error.name,
      errorMessage: error.message,
      errorStack: error.stack,
    });
  }
}
