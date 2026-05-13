import { performance } from 'node:perf_hooks';

// Mock dependencies
global.redis = {
  get: async () => null,
  set: async () => null,
};
global.fetchAnilistJson = async ({ variables }) => {
  // Simulate network delay
  await new Promise(resolve => setTimeout(resolve, 50));

  // Return a result only for the last candidate to simulate a "miss" on the first few
  if (variables.search === 'BeforeDash') {
    return { data: { Page: { media: [{ id: 123 }] } } };
  }
  return { data: { Page: { media: [] } } };
};

global.normalizeTitleForLookup = (str) => str.toLowerCase().replace(/[^a-z0-9]/g, '');
global.ONE_DAY = 86400;
global.TITLE_SEARCH_QUERY = 'QUERY';

// Import function logic (copying it to make it runnable here)
async function resolveAnilistIdByTitle(title) {
  const raw = title ? String(title).trim() : '';
  const normalized = normalizeTitleForLookup(raw);
  if (!normalized) return null;

  const cacheKey = `recent:title2aid:${normalized}`;
  try {
    if (redis) {
      const cached = await redis.get(cacheKey);
      const cachedId = Number(cached);
      if (cachedId > 0) return cachedId;
    }
  } catch { }

  const candidates = [];
  if (raw) candidates.push(raw);
  if (normalized && normalized !== raw.toLowerCase()) candidates.push(normalized);
  if (raw.includes(':')) {
    const beforeColon = raw.split(':')[0]?.trim();
    if (beforeColon && !candidates.includes(beforeColon)) candidates.push(beforeColon);
  }
  if (raw.includes(' - ')) {
    const beforeDash = raw.split(' - ')[0]?.trim();
    if (beforeDash && !candidates.includes(beforeDash)) candidates.push(beforeDash);
  }

  for (const candidate of candidates) {
    const searchKey = normalizeTitleForLookup(candidate) || candidate.toLowerCase();
    try {
      const json = await fetchAnilistJson({
        query: TITLE_SEARCH_QUERY,
        variables: { search: candidate },
        cacheKey: `anilist:search:${searchKey}`,
        ttlSeconds: ONE_DAY,
        revalidateSeconds: ONE_DAY,
      });
      const id = Number(json?.data?.Page?.media?.[0]?.id) || null;
      if (id) {
        if (redis) {
          try {
            await redis.set(cacheKey, String(id), 'EX', ONE_DAY * 7);
          } catch { }
        }
        return id;
      }
    } catch {
      continue;
    }
  }

  return null;
}

async function runBenchmark() {
  const title = "Some Title : Extra Info - BeforeDash - Something Else";
  const start = performance.now();
  const id = await resolveAnilistIdByTitle(title);
  const end = performance.now();
  console.log(`Time taken: ${end - start}ms`);
  console.log(`Result: ${id}`);
}

runBenchmark();
