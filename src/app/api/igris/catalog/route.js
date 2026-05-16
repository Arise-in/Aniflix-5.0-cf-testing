import { NextResponse } from "next/server";
import { getAniflixDataById } from "@/utils/aniflixFetcher";
import { fetchAniflixEpisodes } from "@/utils/aniflixEpisodeFetcher";
import { auth } from "@/auth";

export const runtime = "edge";

export async function GET(request) {
  try {
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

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

    // Server-Side Studio Lock Enforcement
    // Ensure the requested anime is actually owned by the authenticated user's studio
    const userStudio = String(
      session.user.studioName || session.user.name || session.user.username || "",
    ).trim();

    if (data.studio !== userStudio) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: You do not have permission to access this anime catalog",
        },
        { status: 403 },
      );
    }

    const episodesRes = await fetchAniflixEpisodes(animeId);

    // Filter to only show Igris/Filemoon episodes
    const igrisEpisodes = [];
    if (episodesRes && episodesRes.episodes) {
      for (const ep of episodesRes.episodes) {
        if (ep.sources) {
          const igrisSource = ep.sources.find(
            (s) =>
              s.server === "Igris" ||
              s.server === "Filemoon" ||
              s.server === "filemoon",
          );
          if (igrisSource) {
            igrisEpisodes.push({
              episodeNumber: ep.number,
              title: ep.title,
              file_code:
                igrisSource.file_code || igrisSource.id || igrisSource.url,
            });
          }
        }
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
