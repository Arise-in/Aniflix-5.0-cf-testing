import { NextResponse } from "next/server";
import { ExtractorFactory } from "@/utils/extractors/ExtractorFactory";
import { isAuthorizedRequest, blockedInspectionResponse } from "@/lib/apiSecurity";

export const runtime = "edge";
export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!isAuthorizedRequest(req)) {
    return blockedInspectionResponse();
  }

  const { searchParams } = new URL(req.url);
  const server = searchParams.get("server");
  const url = searchParams.get("url");

  if (!server || !url) {
    return NextResponse.json({ error: "Missing server or url parameters" }, { status: 400 });
  }

  const extractor = ExtractorFactory.getExtractor(server);

  if (!extractor) {
    return NextResponse.json({ error: "Server not supported" }, { status: 400 });
  }

  try {
    const result = await extractor.extract(url);
    return NextResponse.json(result);
  } catch (err) {
    console.error(`[api/extract] Error extracting from ${server}:`, err);
    return NextResponse.json({ error: "Extraction failed", message: err.message }, { status: 500 });
  }
}
