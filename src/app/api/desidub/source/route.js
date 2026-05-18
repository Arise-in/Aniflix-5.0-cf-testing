import { NextResponse } from "next/server";
import { fetchDesiDubServers, DESIDUB_SERVER_NAMES } from "@/utils/desidubProvider";
import { isAuthorizedRequest, blockedInspectionResponse } from "@/lib/apiSecurity";

export const runtime = "edge";
export const dynamic = "force-dynamic";

/**
 * GET /api/desidub/source?did=...&server=...
 * Resolves a DesiDub episode DID to a specific server embed URL.
 */
export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const did = searchParams.get("did");
  const serverParam = searchParams.get("server") || "Vmoly";

  if (!did) {
    return NextResponse.json({ error: "Missing 'did' parameter" }, { status: 400 });
  }

  try {
    let servers = await fetchDesiDubServers(did);
    if (!Array.isArray(servers) || servers.length === 0) {
      return NextResponse.json({ error: "No servers found for this DID", did }, { status: 404 });
    }

    // Force Vmoly to Priority 1 (index 0) if it exists
    servers = [...servers].sort((a, b) => {
      const isAVmoly = a.name.toLowerCase() === 'vmoly';
      const isBVmoly = b.name.toLowerCase() === 'vmoly';
      if (isAVmoly && !isBVmoly) return -1;
      if (!isAVmoly && isBVmoly) return 1;
      return a.index - b.index;
    });

    // Resolve server index
    let serverIndex = -1;
    if (!isNaN(serverParam)) {
      serverIndex = parseInt(serverParam, 10);
    } else {
      // Case-insensitive lookup
      serverIndex = DESIDUB_SERVER_NAMES.findIndex(
        name => name.toLowerCase() === serverParam.toLowerCase()
      );
    }

    // Default to first server if not found or invalid
    if (serverIndex < 0 || serverIndex >= servers.length) {
      serverIndex = 0;
    }

    const selected = servers[serverIndex];

    // Attempt native extraction first
    let finalUrl = selected.url;
    let isM3U8 = selected.isM3U8 || false;
    let streamHeaders = null;
    let extractionType = "embed";

    try {
      const { ExtractorFactory } = await import("@/utils/extractors/ExtractorFactory");
      const extracted = await ExtractorFactory.extract(selected.name, selected.url);
      if (extracted && extracted.streamUrl) {
        finalUrl = extracted.streamUrl;
        isM3U8 = extracted.isM3U8;
        streamHeaders = extracted.headers || null;
        extractionType = "native";
      }
    } catch (e) {
      console.error(`[api/desidub/source] Extraction failed for ${selected.name}:`, e);
    }

    return NextResponse.json({
      success: true,
      did,
      server: selected.name,
      serverIndex,
      url: finalUrl,
      isM3U8,
      extractionType,
      streamHeaders,
      allServers: servers.map(s => ({ name: s.name, index: s.index }))
    }, {
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200"
      }
    });
  } catch (error) {
    console.error(`[api/desidub/source] Error resolving ${did}:`, error);
    return NextResponse.json({ 
      error: "Failed to resolve DesiDub source", 
      message: error.message 
    }, { status: 500 });
  }
}
