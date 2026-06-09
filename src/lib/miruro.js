import { gunzipSync } from "fflate";

const MIRURO_PIPE_URL = "https://www.miruro.bz/api/secure/pipe";

const PIPE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
  Referer: "https://www.miruro.bz/",
};

const PROVIDER_STREAM_TYPES = {
  kiwi: "mixed",
  pahe: "embed",
  zoro: "hls",
  arc: "hls",
  jet: "hls",
  telli: "hls",
  dune: "hls",
  ally: "mp4",
  bee: "mixed",
  hop: "hls",
  ANIMEKAI: "hls",
  KUUDERE: "hls",
  SENSHI: "hls",
  ANIMEGG: "hls",
  CRUNCHYROLL: "hls",
  UNIQUESTREAM: "embed",
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + (normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4)));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function encodePipeRequest(payload) {
  return toBase64Url(encoder.encode(JSON.stringify(payload)));
}

async function decodePipeResponse(encoded) {
  const bytes = fromBase64Url(encoded);
  const decompressed = gunzipSync(bytes);
  return JSON.parse(decoder.decode(decompressed));
}

function translateId(encodedId) {
  try {
    const decoded = decoder.decode(fromBase64Url(encodedId));
    return decoded.includes(":") ? decoded : encodedId;
  } catch {
    return encodedId;
  }
}

function deepTranslateIds(value) {
  if (Array.isArray(value)) {
    value.forEach(deepTranslateIds);
    return value;
  }
  if (!value || typeof value !== "object") return value;
  for (const [key, entry] of Object.entries(value)) {
    if (key === "id" && typeof entry === "string") {
      value[key] = translateId(entry);
    } else if (entry && typeof entry === "object") {
      deepTranslateIds(entry);
    }
  }
  return value;
}

async function fetchPipe(path, query) {
  const encoded = encodePipeRequest({
    path,
    method: "GET",
    query,
    body: null,
    version: "0.1.0",
  });
  const response = await fetch(`${MIRURO_PIPE_URL}?e=${encoded}`, {
    headers: PIPE_HEADERS,
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Miruro pipe failed: ${response.status}`);
  }
  return decodePipeResponse((await response.text()).trim());
}

export function getMiruroProviderStreamType(provider) {
  return PROVIDER_STREAM_TYPES[provider] || "unknown";
}

export async function fetchMiruroEpisodes(anilistId) {
  const numericAnilistId = Number.parseInt(anilistId, 10);
  if (!Number.isFinite(numericAnilistId) || numericAnilistId <= 0) return null;
  return deepTranslateIds(await fetchPipe("episodes", { anilistId: numericAnilistId }));
}

export async function fetchMiruroSources({ episodeId, provider, anilistId, category = "sub" }) {
  const numericAnilistId = Number.parseInt(anilistId, 10);
  if (!episodeId || !provider || !Number.isFinite(numericAnilistId)) return null;
  const encodedEpisodeId = toBase64Url(encoder.encode(String(episodeId)));
  return fetchPipe("sources", {
    episodeId: encodedEpisodeId,
    provider,
    category,
    anilistId: numericAnilistId,
  });
}

export function flattenMiruroEpisodes(data) {
  const entries = [];
  const providers = data?.providers && typeof data.providers === "object" ? data.providers : {};
  for (const [provider, providerData] of Object.entries(providers)) {
    const episodes = providerData?.episodes;
    const grouped = Array.isArray(episodes) ? { sub: episodes } : episodes;
    if (!grouped || typeof grouped !== "object") continue;
    for (const [category, list] of Object.entries(grouped)) {
      if (!Array.isArray(list)) continue;
      for (const episode of list) {
        const number = Number.parseInt(episode?.number || episode?.episode || episode?.ep, 10);
        const episodeId = episode?.id;
        if (!Number.isFinite(number) || !episodeId) continue;
        entries.push({
          provider,
          category,
          episodeId,
          number,
          title: episode?.title || episode?.name || null,
          synopsis: episode?.description || episode?.synopsis || episode?.overview || null,
          rating: episode?.rating || null,
          thumbnail: episode?.image || episode?.img || episode?.thumbnail || null,
          streamType: providerData?.streamType || getMiruroProviderStreamType(provider),
        });
      }
    }
  }
  return entries;
}

export function detectMiruroPlaybackMode(entry) {
  const url = String(entry?.url || entry?.streamUrl || entry?.file || entry?.src || "");
  if (entry?.embed || entry?.iframe || entry?.type === "embed" || /embed|iframe|plyr\.php/i.test(url)) return "embed";
  if (/\.m3u8($|\?)/i.test(url)) return "hls";
  if (/\.mp4($|\?)/i.test(url)) return "mp4";
  return url ? "direct" : "unknown";
}

export function collectMiruroPlayableEntries(payload) {
  const found = [];
  const visit = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    const playableUrl = value.url || value.streamUrl || value.file || value.src || null;
    const embed = value.embed || value.iframe || null;
    if (playableUrl || embed) {
      found.push({
        ...value,
        url: playableUrl,
        embed,
        playbackMode: detectMiruroPlaybackMode({ ...value, url: playableUrl, embed }),
      });
    }
    Object.values(value).forEach(visit);
  };
  visit(payload);
  return found;
}

// =====================================
// MIRURO FALLBACK QUERIES (FROM MIRURO-API-VERCEL)
// =====================================

const ANILIST_URL = 'https://graphql.anilist.co';

const LIST_FIELDS = `
    id
    title { romaji english native }
    coverImage { large extraLarge }
    bannerImage
    format
    season
    seasonYear
    episodes
    duration
    status
    averageScore
    meanScore
    popularity
    favourites
    genres
    source
    countryOfOrigin
    isAdult
    studios(isMain: true) { nodes { name isAnimationStudio } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    startDate { year month day }
    endDate { year month day }
`;

const FULL_FIELDS = `
    id
    idMal
    title { romaji english native }
    description(asHtml: false)
    coverImage { large extraLarge color }
    bannerImage
    format
    season
    seasonYear
    episodes
    duration
    status
    averageScore
    meanScore
    popularity
    favourites
    trending
    genres
    tags { name rank isMediaSpoiler }
    source
    countryOfOrigin
    isAdult
    hashtag
    synonyms
    siteUrl
    trailer { id site thumbnail }
    studios { nodes { id name isAnimationStudio siteUrl } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    startDate { year month day }
    endDate { year month day }
    characters(sort: [ROLE, RELEVANCE], perPage: 25) {
        edges {
            role
            node { id name { full native } image { large } }
            voiceActors(language: JAPANESE) { id name { full native } image { large } languageV2 }
        }
    }
    staff(sort: RELEVANCE, perPage: 25) {
        edges {
            role
            node { id name { full native } image { large } }
        }
    }
    relations {
        edges {
            relationType(version: 2)
            node {
                id
                title { romaji english native }
                coverImage { large }
                format
                type
                status
                episodes
                meanScore
            }
        }
    }
    recommendations(sort: RATING_DESC, perPage: 10) {
        nodes {
            rating
            mediaRecommendation {
                id
                title { romaji english native }
                coverImage { large }
                format
                episodes
                status
                meanScore
                averageScore
            }
        }
    }
    externalLinks { url site type }
    streamingEpisodes { title thumbnail url site }
    stats {
        scoreDistribution { score amount }
        statusDistribution { status amount }
    }
`;

async function miruroAnilistQuery(query, variables) {
  let body = { query };
  if (variables) body.variables = variables;
  let res = await fetch(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('AniList query failed');
  let json = await res.json();
  return json.data || {};
}

async function fetchMiruroCollection(sortType, status, page, perPage) {
  let statusFilter = status ? ', status: ' + status : '';
  let gql = `
    query ($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        media(type: ANIME, sort: [${sortType}]${statusFilter}) {
          ${LIST_FIELDS}
        }
      }
    }
  `;
  let data = await miruroAnilistQuery(gql, { page, perPage });
  let pd = data.Page || {};
  let pi = pd.pageInfo || {};
  return {
    page: pi.currentPage || page,
    perPage: pi.perPage || perPage,
    total: pi.total || 0,
    hasNextPage: pi.hasNextPage || false,
    results: pd.media || [],
  };
}

export async function fetchMiruroSpotlight() {
  let gql = `
    query {
      Page(page: 1, perPage: 10) {
        media(sort: [TRENDING_DESC, POPULARITY_DESC], type: ANIME) {
          ${LIST_FIELDS}
        }
      }
    }
  `;
  let data = await miruroAnilistQuery(gql);
  return data.Page?.media || [];
}

export async function fetchMiruroTrending(page = 1, perPage = 20) {
  return fetchMiruroCollection('TRENDING_DESC', null, page, perPage);
}

export async function fetchMiruroPopular(page = 1, perPage = 20) {
  return fetchMiruroCollection('POPULARITY_DESC', null, page, perPage);
}

export async function fetchMiruroUpcoming(page = 1, perPage = 20) {
  return fetchMiruroCollection('POPULARITY_DESC', 'NOT_YET_RELEASED', page, perPage);
}

export async function fetchMiruroRecent(page = 1, perPage = 20) {
  let gql = `
    query ($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        airingSchedules(notYetAired: false, sort: TIME_DESC) {
          episode
          airingAt
          media {
            ${LIST_FIELDS}
          }
        }
      }
    }
  `;
  let data = await miruroAnilistQuery(gql, { page, perPage });
  let pd = data.Page || {};
  let pi = pd.pageInfo || {};
  let results = [];
  for (let item of pd.airingSchedules || []) {
    if (!item.media) continue;
    let entry = {
      ...item.media,
      releasedEpisode: item.episode,
      airingAt: item.airingAt,
    };
    results.push(entry);
  }
  return {
    page: pi.currentPage || page,
    perPage: pi.perPage || perPage,
    total: pi.total || 0,
    hasNextPage: pi.hasNextPage || false,
    results,
  };
}

export async function fetchMiruroSchedule(page = 1, perPage = 20) {
  let gql = `
    query ($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        airingSchedules(notYetAired: true, sort: TIME) {
          episode
          airingAt
          timeUntilAiring
          media {
            ${LIST_FIELDS}
          }
        }
      }
    }
  `;
  let data = await miruroAnilistQuery(gql, { page, perPage });
  let pd = data.Page || {};
  let pi = pd.pageInfo || {};
  let results = [];
  for (let item of pd.airingSchedules || []) {
    let entry = item.media || {};
    entry.next_episode = item.episode;
    entry.airingAt = item.airingAt;
    entry.timeUntilAiring = item.timeUntilAiring;
    results.push(entry);
  }
  return {
    page: pi.currentPage || page,
    perPage: pi.perPage || perPage,
    total: pi.total || 0,
    hasNextPage: pi.hasNextPage || false,
    results,
  };
}

export async function fetchMiruroInfo(anilistId) {
  let gql = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        ${FULL_FIELDS}
      }
    }
  `;
  let data = await miruroAnilistQuery(gql, { id: parseInt(anilistId, 10) });
  return data.Media || null;
}
