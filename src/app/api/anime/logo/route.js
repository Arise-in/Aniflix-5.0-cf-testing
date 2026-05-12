import { NextResponse } from "next/server";

export const runtime = "edge";

const TMDB_KEY = String(process.env.TMDB_API_KEY || "").trim();
const LOGO_TTL_MS = 1000 * 60 * 60 * 12;
const logoCache = new Map();

function normalizeCacheKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTitleForMatch(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\[[^\]]*]/g, " ")
    .replace(/\([^\)]*\)/g, " ")
    .replace(/\b(\d+)(st|nd|rd|th)\s+season\b/gi, " ")
    .replace(/\bseason\s*\d+\b/gi, " ")
    .replace(/\bpart\s*\d+\b/gi, " ")
    .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fbf]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function expandTitles(values) {
  const output = new Set();

  for (const entry of values || []) {
    const title = String(entry || "").trim();
    if (!title) continue;

    output.add(title);

    const noSeason = title
      .replace(/\b(\d+)(st|nd|rd|th)\s+season\b/gi, "")
      .replace(/\bseason\s*\d+\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (noSeason && noSeason !== title) output.add(noSeason);

    if (title.includes(":")) {
      const beforeColon = title.split(":")[0]?.trim();
      if (beforeColon) output.add(beforeColon);
    }

    if (title.includes(" - ")) {
      const beforeDash = title.split(" - ")[0]?.trim();
      if (beforeDash) output.add(beforeDash);
    }
  }

  return Array.from(output);
}

function getCachedLogo(key) {
  const cached = logoCache.get(key);
  if (!cached) return null;
  if (Date.now() > cached.expiresAt) {
    logoCache.delete(key);
    return null;
  }
  return cached.payload;
}

function setCachedLogo(key, payload) {
  logoCache.set(key, {
    payload,
    expiresAt: Date.now() + LOGO_TTL_MS,
  });
}

function getMediaTypePriority(format) {
  const value = String(format || "").toUpperCase();
  if (value === "MOVIE") return ["movie", "tv"];
  return ["tv", "movie"];
}

function getLanguageRank(language) {
  if (language === "ja") return 5;
  if (language === "en") return 4;
  if (language === null) return 3;
  if (!language) return 2;
  return 1;
}

function pickBestLogo(logos) {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  return (
    [...logos]
      .filter((logo) => logo?.file_path)
      .sort((a, b) => {
        const languageDiff =
          getLanguageRank(b.iso_639_1) - getLanguageRank(a.iso_639_1);
        if (languageDiff !== 0) return languageDiff;
        const voteDiff = (b.vote_average || 0) - (a.vote_average || 0);
        if (voteDiff !== 0) return voteDiff;
        const sizeA = (a.width || 0) * (a.height || 0);
        const sizeB = (b.width || 0) * (b.height || 0);
        return sizeB - sizeA;
      })[0] || null
  );
}

function getResultTitles(result, mediaType) {
  return mediaType === "movie"
    ? [
        result?.title,
        result?.original_title,
        result?.name,
        result?.original_name,
      ].filter(Boolean)
    : [
        result?.name,
        result?.original_name,
        result?.title,
        result?.original_title,
      ].filter(Boolean);
}

function scoreTmdbResult(result, candidateTitle, mediaType, year) {
  const normalizedCandidate = normalizeTitleForMatch(candidateTitle);
  const titles = getResultTitles(result, mediaType);
  const normalizedTitles = titles.map(normalizeTitleForMatch).filter(Boolean);

  let score = 0;

  for (const title of normalizedTitles) {
    if (title === normalizedCandidate) {
      score += 240;
      break;
    }
    if (
      title.includes(normalizedCandidate) ||
      normalizedCandidate.includes(title)
    ) {
      score += 150;
    }

    const candidateWords = normalizedCandidate.split(" ").filter(Boolean);
    const titleWords = new Set(title.split(" ").filter(Boolean));
    const overlap = candidateWords.filter((word) =>
      titleWords.has(word),
    ).length;
    score += overlap * 18;
  }

  if (result?.original_language === "ja") score += 20;
  if (
    Array.isArray(result?.origin_country) &&
    result.origin_country.includes("JP")
  )
    score += 12;
  if (Array.isArray(result?.genre_ids) && result.genre_ids.includes(16))
    score += 8;
  score += Math.min(14, Number(result?.vote_average || 0));
  score += Math.min(12, Math.log10(Number(result?.popularity || 1) + 1) * 4);

  const resultYearRaw =
    mediaType === "movie" ? result?.release_date : result?.first_air_date;
  const resultYear = Number(String(resultYearRaw || "").slice(0, 4));
  if (Number.isFinite(year) && Number.isFinite(resultYear)) {
    score -= Math.min(20, Math.abs(year - resultYear) * 5);
  }

  return score;
}

async function searchTmdb(mediaType, title, year) {
  const url = new URL(`https://api.themoviedb.org/3/search/${mediaType}`);
  url.searchParams.set("api_key", TMDB_KEY);
  url.searchParams.set("language", "en-US");
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("query", title);
  if (Number.isFinite(year) && year > 1900) {
    url.searchParams.set(
      mediaType === "movie" ? "primary_release_year" : "first_air_date_year",
      String(year),
    );
  }

  const response = await fetch(url.toString(), {
    next: { revalidate: 60 * 60 * 24 },
  });
  if (!response.ok) return [];
  const data = await response.json();
  return Array.isArray(data?.results) ? data.results : [];
}

async function findTmdbMatches(titles, format, year) {
  const mediaTypes = getMediaTypePriority(format);
  const matches = [];
  const seen = new Set();

  const searchTasks = [];
  for (const mediaType of mediaTypes) {
    for (const title of titles) {
      searchTasks.push({ mediaType, title });
    }
  }

  const batchResults = [];
  const BATCH_SIZE = 3;

  for (let i = 0; i < searchTasks.length; i += BATCH_SIZE) {
    const batch = searchTasks.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async ({ mediaType, title }) => {
        let results = await searchTmdb(mediaType, title, year);
        if (!results.length && Number.isFinite(year)) {
          results = await searchTmdb(mediaType, title);
        }
        return { mediaType, title, results };
      })
    );
    batchResults.push(...results);
  }

  for (const { mediaType, title, results } of batchResults) {
    for (const result of results.slice(0, 10)) {
      const score = scoreTmdbResult(result, title, mediaType, year);
      const key = `${mediaType}:${result.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push({
        id: result.id,
        mediaType,
        score,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 8);
}

async function fetchLogosForMatch(match) {
  const imagesUrl = new URL(
    `https://api.themoviedb.org/3/${match.mediaType}/${match.id}/images`,
  );
  imagesUrl.searchParams.set("api_key", TMDB_KEY);
  imagesUrl.searchParams.set("include_image_language", "ja,en,null");

  const response = await fetch(imagesUrl.toString(), {
    next: { revalidate: 60 * 60 * 24 },
  });

  if (!response.ok) {
    throw new Error(`TMDB images request failed with HTTP ${response.status}`);
  }

  const data = await response.json();
  const selected = pickBestLogo(data?.logos);
  return selected?.file_path
    ? `https://image.tmdb.org/t/p/original${selected.file_path}`
    : null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const title = String(searchParams.get("title") || "").trim();
  const altTitles = searchParams
    .getAll("alt")
    .map((entry) => String(entry || "").trim())
    .filter(Boolean);
  const format = String(searchParams.get("format") || "").trim();
  const year = Number.parseInt(String(searchParams.get("year") || ""), 10);

  const titles = expandTitles([title, ...altTitles]);

  if (!titles.length) {
    return NextResponse.json({ logo: null }, { status: 400 });
  }

  if (!TMDB_KEY) {
    return NextResponse.json({ logo: null }, { status: 200 });
  }

  const cacheKey = normalizeCacheKey(
    `${format}|${Number.isFinite(year) ? year : ""}|${titles.join("|")}`,
  );
  const cached = getCachedLogo(cacheKey);
  if (cached) {
    return NextResponse.json(cached, {
      headers: {
        "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=86400",
      },
    });
  }

  try {
    const matches = await findTmdbMatches(titles, format, year);
    if (!matches.length) {
      const payload = { logo: null };
      setCachedLogo(cacheKey, payload);
      return NextResponse.json(payload, {
        headers: {
          "Cache-Control":
            "public, s-maxage=43200, stale-while-revalidate=86400",
        },
      });
    }

    let logo = null;
    const logoPromises = matches.map((match) =>
      fetchLogosForMatch(match).catch((err) => {
        console.error("[/api/anime/logo] Error fetching logo for match", err);
        return null;
      }),
    );

    for (const promise of logoPromises) {
      logo = await promise;
      if (logo) break;
    }

    const payload = { logo };
    setCachedLogo(cacheKey, payload);

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("[/api/anime/logo]", error);
    const payload = { logo: null };
    setCachedLogo(cacheKey, payload);
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=43200",
      },
    });
  }
}
