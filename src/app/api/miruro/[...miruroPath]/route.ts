import { NextRequest, NextResponse } from "next/server";
import {
  fetchMiruroSearch,
  fetchMiruroSuggestions,
  fetchMiruroFilter,
  fetchMiruroSpotlight,
  fetchMiruroTrending,
  fetchMiruroPopular,
  fetchMiruroUpcoming,
  fetchMiruroRecent,
  fetchMiruroSchedule,
  fetchMiruroInfo,
  fetchMiruroCharacters,
  fetchMiruroRelations,
  fetchMiruroRecommendations,
  fetchMiruroEpisodes,
  fetchMiruroSources,
  getMiruroProviderStreamType,
} from "@/lib/miruro";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function getCorsHeaders(request: NextRequest) {
  const origin = request.headers.get("origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-api-key",
  };
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: { miruroPath: string[] } }
) {
  const corsHeaders = getCorsHeaders(request);
  const path = params.miruroPath || [];
  const { searchParams } = new URL(request.url);

  // ─── API Key & Origin Verification ───
  const VALID_API_KEY = process.env.API_KEY || process.env.MIRURO_API_KEY;
  const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").filter(Boolean);

  const apiKey = request.headers.get("x-api-key") || searchParams.get("apiKey") || searchParams.get("api_key");
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  let isAllowed = ALLOWED_ORIGINS.length === 0;
  if (VALID_API_KEY && apiKey === VALID_API_KEY) {
    isAllowed = true;
  } else if (ALLOWED_ORIGINS.length > 0) {
    isAllowed = ALLOWED_ORIGINS.some(
      (allowed) =>
        (origin && origin.startsWith(allowed)) || (referer && referer.startsWith(allowed))
    );
  }

  if (!isAllowed) {
    return NextResponse.json(
      { detail: "Access forbidden: Invalid Origin, Referer, or API Key." },
      { status: 403, headers: corsHeaders }
    );
  }

  // Helper parsers
  const parsePageParams = () => {
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const perPage = parseInt(searchParams.get("per_page") || searchParams.get("perPage") || "20", 10) || 20;
    return { page, perPage };
  };

  try {
    const primarySegment = path[0];

    // 1. GET /search
    if (primarySegment === "search") {
      const query = searchParams.get("query") || searchParams.get("q") || "";
      const { page, perPage } = parsePageParams();
      const data = await fetchMiruroSearch(query, page, perPage);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 2. GET /suggestions
    if (primarySegment === "suggestions") {
      const query = searchParams.get("query") || searchParams.get("q") || "";
      const suggestions = await fetchMiruroSuggestions(query);
      return NextResponse.json({ suggestions }, { headers: corsHeaders });
    }

    // 3. GET /filter
    if (primarySegment === "filter") {
      const { page, perPage } = parsePageParams();
      const filterParams = {
        genre: searchParams.get("genre"),
        tag: searchParams.get("tag"),
        year: searchParams.get("year"),
        season: searchParams.get("season"),
        format: searchParams.get("format"),
        status: searchParams.get("status"),
        sort: searchParams.get("sort"),
        page,
        perPage,
      };
      const data = await fetchMiruroFilter(filterParams);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 4. GET /spotlight
    if (primarySegment === "spotlight") {
      const results = await fetchMiruroSpotlight();
      return NextResponse.json({ results }, { headers: corsHeaders });
    }

    // 5. GET /trending
    if (primarySegment === "trending") {
      const { page, perPage } = parsePageParams();
      const data = await fetchMiruroTrending(page, perPage);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 6. GET /popular
    if (primarySegment === "popular") {
      const { page, perPage } = parsePageParams();
      const data = await fetchMiruroPopular(page, perPage);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 7. GET /upcoming
    if (primarySegment === "upcoming") {
      const { page, perPage } = parsePageParams();
      const data = await fetchMiruroUpcoming(page, perPage);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 8. GET /recent
    if (primarySegment === "recent") {
      const { page, perPage } = parsePageParams();
      const data = await fetchMiruroRecent(page, perPage);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 9. GET /schedule
    if (primarySegment === "schedule") {
      const { page, perPage } = parsePageParams();
      const data = await fetchMiruroSchedule(page, perPage);
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 10. GET /info/:anilist_id
    if (primarySegment === "info" && path[1]) {
      const data = await fetchMiruroInfo(path[1]);
      if (!data) {
        return NextResponse.json({ detail: "Anime not found" }, { status: 404, headers: corsHeaders });
      }
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 11. GET /anime/:id/characters
    // 12. GET /anime/:id/relations
    // 13. GET /anime/:id/recommendations
    if (primarySegment === "anime" && path[1]) {
      const id = path[1];
      const action = path[2];

      if (action === "characters") {
        const { page, perPage } = parsePageParams();
        const data = await fetchMiruroCharacters(id, page, perPage);
        if (!data) return NextResponse.json({ detail: "Anime not found" }, { status: 404, headers: corsHeaders });
        return NextResponse.json(data, { headers: corsHeaders });
      }

      if (action === "relations") {
        const data = await fetchMiruroRelations(id);
        if (!data) return NextResponse.json({ detail: "Anime not found" }, { status: 404, headers: corsHeaders });
        return NextResponse.json(data, { headers: corsHeaders });
      }

      if (action === "recommendations") {
        const { page, perPage } = parsePageParams();
        const data = await fetchMiruroRecommendations(id, page, perPage);
        if (!data) return NextResponse.json({ detail: "Anime not found" }, { status: 404, headers: corsHeaders });
        return NextResponse.json(data, { headers: corsHeaders });
      }
    }

    // 14. GET /episodes/:anilist_id
    if (primarySegment === "episodes" && path[1]) {
      const raw = await fetchMiruroEpisodes(path[1]);
      const data = JSON.parse(JSON.stringify(raw)); // clone to mutate
      
      // Inject slugs directly as Express wrapper does
      let providers = data.providers || {};
      for (let name in providers) {
        let pd = providers[name];
        if (!pd || typeof pd !== 'object') continue;
        pd.streamType = getMiruroProviderStreamType(name);
        let eps = pd.episodes;
        if (Array.isArray(eps)) {
          pd.episodes = { sub: eps };
          eps = pd.episodes;
        } else if (!eps || typeof eps !== 'object') {
          continue;
        }
        for (let cat in eps) {
          let list = eps[cat];
          if (!Array.isArray(list)) continue;
          for (let ep of list) {
            if (!ep || typeof ep !== 'object') continue;
            if ('id' in ep && 'number' in ep) {
              let origId = ep.id;
              let prefix = origId.includes(':') ? origId.split(':')[0] : origId;
              ep.id = 'watch/' + name + '/' + path[1] + '/' + cat + '/' + prefix + '-' + ep.number;
            }
          }
        }
      }

      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 15. GET /sources
    if (primarySegment === "sources") {
      const episodeId = searchParams.get("episodeId");
      const provider = searchParams.get("provider");
      const anilistId = searchParams.get("anilistId") || "";
      const category = searchParams.get("category") || "sub";

      if (!episodeId) return NextResponse.json({ detail: "episodeId is required" }, { status: 400, headers: corsHeaders });
      if (!provider) return NextResponse.json({ detail: "provider is required" }, { status: 400, headers: corsHeaders });

      const data = await fetchMiruroSources({ episodeId, provider, anilistId, category });
      if (data && typeof data === 'object') {
        (data as any).providerType = getMiruroProviderStreamType(provider);
      }
      return NextResponse.json(data, { headers: corsHeaders });
    }

    // 16. GET /watch/:provider/:anilist_id/:category/:slug
    if (primarySegment === "watch" && path[1] && path[2] && path[3] && path[4]) {
      const provider = path[1];
      const anilistId = path[2];
      const category = path[3];
      const slug = path[4];

      const data: any = await fetchMiruroEpisodes(anilistId);
      const provData = data?.providers?.[provider] || {};
      const epList = provData.episodes?.[category] || [];

      let targetId = null;
      for (const ep of epList) {
        const origId = ep.id || '';
        const prefix = origId.includes(':') ? origId.split(':')[0] : origId;
        if (prefix + '-' + String(ep.number) === slug) {
          targetId = origId;
          break;
        }
      }

      if (!targetId) {
        return NextResponse.json(
          { detail: `Episode slug '${slug}' not found for provider ${provider}` },
          { status: 404, headers: corsHeaders }
        );
      }

      const sources = await fetchMiruroSources({ episodeId: targetId, provider, anilistId, category });
      if (sources && typeof sources === 'object') {
        (sources as any).providerType = getMiruroProviderStreamType(provider);
      }
      return NextResponse.json(sources, { headers: corsHeaders });
    }

    return NextResponse.json({ error: "Endpoint not found" }, { status: 404, headers: corsHeaders });
  } catch (err: any) {
    console.error("Unified Miruro API route error:", err);
    return NextResponse.json({ detail: err.message || "Internal server error" }, { status: 500, headers: corsHeaders });
  }
}
