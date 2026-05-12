import { NextResponse } from "next/server";
import { fetchAnilistJson } from "@/lib/anilistFetch";
import {
  filterContentList,
  HIDE_ADULT_CONTENT_COOKIE,
} from "@/lib/contentFilter";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const IMPORTABLE_STATUSES = new Set([
  "planned",
  "watching",
  "paused",
  "dropped",
  "completed",
  "rewatching",
]);

const MAL_STATUS_TO_APP_STATUS = new Map([
  [1, "watching"],
  [2, "completed"],
  [3, "paused"],
  [4, "dropped"],
  [6, "planned"],
]);

const APP_STATUS_LABELS = new Map([
  ["planned", "Plan to watch"],
  ["watching", "Watching"],
  ["paused", "On hold"],
  ["dropped", "Dropped"],
  ["completed", "Finished"],
  ["rewatching", "Rewatching"],
]);

const MAL_PAGE_SIZE = 300;
const ANILIST_CHUNK_SIZE = 50;
const ANILIST_CONCURRENCY = 4;

const MAL_TO_ANILIST_QUERY = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 50) {
    media(idMal_in: $ids, type: ANIME, sort: ID) {
      id
      idMal
      isAdult
      format
      episodes
      genres
      title {
        english
        romaji
        userPreferred
      }
      coverImage {
        extraLarge
        large
      }
      bannerImage
    }
  }
}
`;

function parseRequestedStatuses(input) {
  return [
    ...new Set(
      (Array.isArray(input) ? input : [])
        .map((status) =>
          String(status || "")
            .trim()
            .toLowerCase(),
        )
        .filter((status) => IMPORTABLE_STATUSES.has(status)),
    ),
  ];
}

function parseMalDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const parts = raw.split("-");
  if (parts.length !== 3) return null;

  const [monthRaw, dayRaw, yearRaw] = parts;
  const month = Number(monthRaw);
  const day = Number(dayRaw);
  const yearNum = Number(yearRaw);

  if (
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(yearNum)
  ) {
    return null;
  }

  const fullYear =
    yearRaw.length === 4
      ? yearNum
      : yearNum >= 70
        ? 1900 + yearNum
        : 2000 + yearNum;

  return `${String(fullYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function sanitizeNotes(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  return (
    raw
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&amp;/g, "&")
      .trim() || null
  );
}

function parseMalIdentity(value) {
  const input = String(value || "").trim();
  if (!input) return { username: "", userId: null };

  if (/^\d+$/.test(input)) {
    return { username: "", userId: Number.parseInt(input, 10) };
  }

  try {
    const url = new URL(
      /^https?:\/\//i.test(input)
        ? input
        : input.includes("myanimelist.net/")
          ? `https://${input.replace(/^\/+/, "")}`
          : input,
    );
    const hostname = url.hostname.toLowerCase();
    if (!hostname.endsWith("myanimelist.net")) {
      return { username: input, userId: null };
    }

    const segments = url.pathname.split("/").filter(Boolean);
    if (segments[0] === "profile.php") {
      const idParam = Number.parseInt(url.searchParams.get("id") || "", 10);
      if (Number.isFinite(idParam) && idParam > 0) {
        return { username: "", userId: idParam };
      }
    }

    if (
      (segments[0] === "profile" || segments[0] === "animelist") &&
      segments[1]
    ) {
      return { username: segments[1], userId: null };
    }
  } catch {
    // Fall through to raw username.
  }

  return { username: input.replace(/^@/, ""), userId: null };
}

async function fetchJson(url, init, failureMessage) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error(failureMessage);
      }
      throw new Error(`${failureMessage} (${response.status})`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error("The MyAnimeList profile is private or unavailable");
    }

    return await response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

async function resolveMalUsername(identity) {
  if (identity.username) {
    return {
      username: identity.username,
      userId: null,
    };
  }

  if (!Number.isFinite(identity.userId) || identity.userId <= 0) {
    throw new Error("Enter a valid MyAnimeList username or profile id");
  }

  const json = await fetchJson(
    `https://api.jikan.moe/v4/users/userbyid/${identity.userId}`,
    {
      headers: {
        Accept: "application/json",
      },
      next: { revalidate: 60 * 60 * 24 },
    },
    "Unable to find that MyAnimeList profile id",
  );

  const username = String(json?.data?.username || "").trim();
  if (!username) {
    throw new Error("Unable to resolve that MyAnimeList profile id");
  }

  return {
    username,
    userId: Number(json?.data?.mal_id || identity.userId) || identity.userId,
  };
}

async function fetchMalLibrary(username) {
  const normalizedUsername = encodeURIComponent(username);
  const entries = [];
  const CONCURRENCY = 4;

  const fetchBatch = (offset) =>
    fetchJson(
      `https://myanimelist.net/animelist/${normalizedUsername}/load.json?status=7&offset=${offset}`,
      {
        headers: {
          Accept: "application/json, text/javascript, */*; q=0.01",
          Referer: `https://myanimelist.net/animelist/${normalizedUsername}`,
          "X-Requested-With": "XMLHttpRequest",
          "User-Agent": "Mozilla/5.0",
        },
        cache: "no-store",
      },
      "Unable to load that MyAnimeList library",
    );

  const firstBatch = await fetchBatch(0);
  if (!Array.isArray(firstBatch)) {
    throw new Error("Unexpected response returned by MyAnimeList");
  }

  entries.push(...firstBatch);

  if (firstBatch.length >= MAL_PAGE_SIZE) {
    let offset = MAL_PAGE_SIZE;
    while (true) {
      const offsets = Array.from(
        { length: CONCURRENCY },
        (_, i) => offset + i * MAL_PAGE_SIZE,
      );
      const batches = await Promise.all(offsets.map(fetchBatch));

      let foundEnd = false;
      for (const batch of batches) {
        if (!Array.isArray(batch)) {
          throw new Error("Unexpected response returned by MyAnimeList");
        }
        entries.push(...batch);
        if (batch.length < MAL_PAGE_SIZE) {
          foundEnd = true;
          break;
        }
      }

      if (foundEnd) break;
      offset += CONCURRENCY * MAL_PAGE_SIZE;
    }
  }

  return entries;
}

function groupIntoChunks(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

async function fetchAniListMediaByMalIds(malIds) {
  const mediaByMalId = new Map();
  const chunks = groupIntoChunks(malIds, ANILIST_CHUNK_SIZE);

  const results = [];
  const executing = new Set();

  for (const chunk of chunks) {
    const p = Promise.resolve().then(async () => {
      const sortedChunk = [...chunk].sort((left, right) => left - right);
      const json = await fetchAnilistJson({
        query: MAL_TO_ANILIST_QUERY,
        variables: { ids: sortedChunk },
        cacheKey: `anilist:mal-import:${sortedChunk.join(",")}`,
        ttlSeconds: 60 * 60 * 12,
        revalidateSeconds: 60 * 60,
      });
      return Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
    });

    results.push(p);
    executing.add(p);

    p.finally(() => executing.delete(p));

    if (executing.size >= ANILIST_CONCURRENCY) {
      await Promise.race(executing);
    }
  }

  const allResults = await Promise.all(results);

  allResults.flat().forEach((media) => {
    const idMal = Number(media?.idMal);
    if (Number.isFinite(idMal) && idMal > 0) {
      mediaByMalId.set(idMal, media);
    }
  });

  return mediaByMalId;
}

function toAppStatus(entry) {
  const isRewatching = Number(entry?.is_rewatching) > 0;
  if (isRewatching) return "rewatching";
  return MAL_STATUS_TO_APP_STATUS.get(Number(entry?.status)) || null;
}

function normalizeMalEntries(entries, mediaByMalId) {
  return entries
    .map((entry) => {
      const media = mediaByMalId.get(Number(entry?.anime_id));
      if (!media) return null;
      const status = toAppStatus(entry);

      const title =
        media?.title?.english ||
        media?.title?.romaji ||
        media?.title?.userPreferred ||
        entry?.anime_title_eng ||
        entry?.anime_title ||
        null;

      return {
        sourceListKey: `status:${status || "library"}`,
        sourceListLabel: APP_STATUS_LABELS.get(status) || "Library",
        animeId: String(media.id),
        status,
        progress: Number(entry?.num_watched_episodes) || 0,
        score: Number(entry?.score) || 0,
        repeat: Number(entry?.is_rewatching) > 0 ? 1 : 0,
        notes: sanitizeNotes(entry?.editable_notes || entry?.notes),
        startDate: parseMalDate(entry?.start_date_string),
        finishDate: parseMalDate(entry?.finish_date_string),
        title,
        coverImage:
          media?.coverImage?.extraLarge || media?.coverImage?.large || null,
        bannerImage: media?.bannerImage || null,
        genres: Array.isArray(media?.genres) ? media.genres : [],
        format: media?.format || null,
        episodes:
          Number(media?.episodes) || Number(entry?.anime_num_episodes) || null,
        isAdult: Boolean(media?.isAdult),
        media,
      };
    })
    .filter((entry) => entry?.animeId && entry?.status);
}

export async function POST(req) {
  try {
    const body = await req.json();
    const identity = parseMalIdentity(body?.usernameOrId);
    const statuses = parseRequestedStatuses(body?.statuses);

    if (!identity.username && !identity.userId) {
      return NextResponse.json(
        { error: "Missing MyAnimeList username or profile id" },
        { status: 400 },
      );
    }

    if (statuses.length === 0) {
      return NextResponse.json(
        { error: "No import statuses selected" },
        { status: 400 },
      );
    }

    const hideAdultContent =
      req.cookies.get(HIDE_ADULT_CONTENT_COOKIE)?.value === "1";
    const user = await resolveMalUsername(identity);
    const malLibrary = await fetchMalLibrary(user.username);
    const selectedEntries = malLibrary.filter((entry) =>
      statuses.includes(toAppStatus(entry)),
    );

    if (selectedEntries.length === 0) {
      return NextResponse.json({
        success: true,
        user: {
          id: user.userId || null,
          name: user.username,
          username: user.username,
          source: "mal",
        },
        entries: [],
        total: 0,
        hiddenCount: 0,
        unmatchedCount: 0,
        resolvedCount: 0,
        sourceTotal: 0,
      });
    }

    const malIds = [
      ...new Set(
        selectedEntries
          .map((entry) => Number(entry?.anime_id))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];

    const mediaByMalId = await fetchAniListMediaByMalIds(malIds);
    const normalizedEntries = normalizeMalEntries(
      selectedEntries,
      mediaByMalId,
    );
    const filteredEntries = filterContentList(
      normalizedEntries,
      hideAdultContent,
    ).map(({ media, ...entry }) => entry);

    return NextResponse.json({
      success: true,
      user: {
        id: user.userId || null,
        name: user.username,
        username: user.username,
        source: "mal",
      },
      entries: filteredEntries,
      total: filteredEntries.length,
      hiddenCount: Math.max(
        0,
        normalizedEntries.length - filteredEntries.length,
      ),
      unmatchedCount: Math.max(
        0,
        selectedEntries.length - normalizedEntries.length,
      ),
      resolvedCount: normalizedEntries.length,
      sourceTotal: selectedEntries.length,
    });
  } catch (error) {
    console.error("[/api/mal/import-list]", error);
    return NextResponse.json(
      { error: error?.message || "Failed to import MyAnimeList library" },
      { status: 500 },
    );
  }
}
