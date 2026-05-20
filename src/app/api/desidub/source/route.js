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
    const servers = await fetchDesiDubServers(did);
    if (!Array.isArray(servers) || servers.length === 0) {
      return NextResponse.json({ error: "No servers found for this DID", did }, { status: 404 });
    }

    // Resolve server using case-insensitive name matching in the actual servers list
    let selected = null;
    if (serverParam) {
      selected = servers.find(
        s => s.name.toLowerCase() === serverParam.toLowerCase() ||
             (serverParam.toLowerCase() === "vmoly" && s.name.toLowerCase() === "vidmoly") ||
             (serverParam.toLowerCase() === "vidmoly" && s.name.toLowerCase() === "vmoly")
      );
    }

    let serverIndex = -1;
    if (selected) {
      serverIndex = selected.index;
    } else {
      // Fallback: if not found, use index if number, or use DESIDUB_SERVER_NAMES index lookup
      if (!isNaN(serverParam)) {
        serverIndex = parseInt(serverParam, 10);
      } else {
        serverIndex = DESIDUB_SERVER_NAMES.findIndex(
          name => name.toLowerCase() === serverParam.toLowerCase()
        );
      }
      if (serverIndex < 0 || serverIndex >= servers.length) {
        serverIndex = 0;
      }
      selected = servers[serverIndex];
    }

    return NextResponse.json({
      success: true,
      did,
      server: selected.name,
      serverIndex,
      url: selected.url,
      isM3U8: selected.isM3U8 || false,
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
