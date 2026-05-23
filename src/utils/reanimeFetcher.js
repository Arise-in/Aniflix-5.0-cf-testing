async function fetchJsonWithTimeout(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  const response = await fetch(url, { signal: controller.signal });
  clearTimeout(id);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const REANIME_BASE_URL = "https://reanime.to";

export async function searchReanimeSlug(titleVariants, anilistId) {
  if (!titleVariants || titleVariants.length === 0) return null;

  for (const title of titleVariants) {
    if (!title) continue;
    try {
      const searchUrl = `${REANIME_BASE_URL}/api/search?q=${encodeURIComponent(title)}&limit=20&offset=0`;
      const res = await fetchJsonWithTimeout(searchUrl, 5000);
      
      const results = res?.results || res?.data || res || [];
      if (!Array.isArray(results)) continue;

      for (const item of results) {
        if (!item?.slug) continue;
        
        // Exact title match fallback
        const itemTitle = String(item.name || item.title).toLowerCase();
        if (itemTitle === title.toLowerCase()) {
           return item.slug;
        }
      }
    } catch (e) {
      console.error(`[reanimeFetcher] Failed search for title: ${title}`, e.message);
    }
  }

  return null;
}

export async function fetchReanimeFlixcloudServers(slug, epNumber) {
  if (!slug || !epNumber) return { sub: [], dub: [] };

  try {
    // 1. Fetch metadata for the episode to get anilistId and standard episode links
    const watchData = await fetchJsonWithTimeout(`${REANIME_BASE_URL}/api/watch/${slug}/${epNumber}`, 5000);
    if (!watchData) return { sub: [], dub: [] };

    // Find anilist ID from the anime object
    let aid = null;
    if (watchData.anime?.anilist) {
      aid = parseInt(watchData.anime.anilist, 10);
    } else {
      for (const key of ["extra_large", "large", "medium"]) {
        const url = (watchData.anime?.cover_image || {})[key] || "";
        const m = url.match(/\/bx(\d+)-/);
        if (m) {
          aid = parseInt(m[1], 10);
          break;
        }
      }
    }

    // 2. Fetch flixcloud servers specifically using anilistId + epNumber
    let flixData = {};
    if (aid) {
      try {
        flixData = await fetchJsonWithTimeout(`${REANIME_BASE_URL}/api/flix/${aid}/${epNumber}`, 5000);
      } catch (err) {
        // Ignore failure
      }
    }

    const links = Array.isArray(watchData.episode_links) ? [...watchData.episode_links] : [];
    if (flixData?.success && Array.isArray(flixData.servers)) {
      const seen = new Set(links.map(s => s.$id));
      for (const s of flixData.servers) {
        if (!seen.has(s.$id)) {
          links.push(s);
        }
      }
    }

    // 3. Filter and sort servers
    const _order = { "HD-2": 0, "HD-1": 1 };
    const sortFn = (a, b) => {
      const aO = _order[a.serverName] !== undefined ? _order[a.serverName] : 9;
      const bO = _order[b.serverName] !== undefined ? _order[b.serverName] : 9;
      return aO - bO;
    };

    return {
      sub: links.filter(s => ["sub", "s-sub"].includes(s.dataType)).sort(sortFn),
      dub: links.filter(s => ["dub", "s-dub"].includes(s.dataType)).sort(sortFn),
      intro_start: watchData.intro_start,
      intro_end: watchData.intro_end,
      outro_start: watchData.outro_start,
      outro_end: watchData.outro_end,
    };
  } catch (err) {
    console.error(`[reanimeFetcher] Failed to fetch servers for slug ${slug} ep ${epNumber}:`, err.message);
    return { sub: [], dub: [] };
  }
}
