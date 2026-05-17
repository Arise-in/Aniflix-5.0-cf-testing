import { NextResponse } from "next/server";
import { getAniflixDataById } from "@/utils/aniflixFetcher";
import { fetchAniflixEpisodes } from "@/utils/aniflixEpisodeFetcher";

export const runtime = "edge";

export async function GET(request) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const animeId = searchParams.get("animeId");

    if (!animeId) {
      return NextResponse.json(
        { success: false, error: "Missing animeId" },
        { status: 400 },
      );
    }

    const data = await getAniflixDataById(animeId);

    if (!data) {
      return NextResponse.json(
        { success: false, error: "Anime not found" },
        { status: 404 },
      );
    }

    let rawCid = searchParams.get("cid") || data.cid || null;
    let rawCname = searchParams.get("cname") || data.cname || "";
    
    let cid = null;
    let cname = "Filemoon";

    if (rawCname && rawCid) {
      const cnames = rawCname.split(",").map(s => s.trim().toLowerCase());
      const cids = rawCid.split(",").map(s => s.trim());
      
      const filemoonIdx = cnames.findIndex(name => name === "filemoon" || name === "igris" || name === "byse");
      if (filemoonIdx !== -1 && cids[filemoonIdx]) {
        cid = cids[filemoonIdx];
        cname = "Filemoon";
      } else if (cids[0]) {
        // fallback to first if not found, but explicitly filemoon requested
        cid = cids[0];
      }
    }

    if (!cid && data.servers) {
      const aliases = ["Filemoon", "Igris", "Byse", "filemoon", "igris", "byse"];
      const keys = Object.keys(data.servers);
      for (const alias of aliases) {
        const key = keys.find((k) => k.toLowerCase() === alias.toLowerCase());
        if (key && data.servers[key]) {
          cid = data.servers[key];
          cname = key;
          break;
        }
      }
    }

    let igrisEpisodes = [];
    if (cid) {
      const episodesRes = await fetchAniflixEpisodes(cname, cid);
      if (Array.isArray(episodesRes)) {
        igrisEpisodes = episodesRes.map((ep) => ({
          episodeNumber: ep.episodeNumber,
          title: ep.title,
          file_code: ep.file_code,
        }));
      }
    }

    return NextResponse.json({
      success: true,
      episodes: igrisEpisodes,
    });
  } catch (error) {
    console.error("[Igris Catalog Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}
