import { performance } from 'perf_hooks';

const mockData = {
  1: { data: [{ episode: 1, session: 's1' }, { episode: 2, session: 's2' }] },
  2: { data: [{ episode: 31, session: 's31' }, { episode: 32, session: 's32' }] },
};

async function mockFetchReleasePage(session, page) {
  // Simulate network delay
  await new Promise(resolve => setTimeout(resolve, 100));
  return mockData[page] || { data: [] };
}

function parseEpisodeNumber(ep) {
  return Number.parseInt(ep, 10) || null;
}

async function original(animeSession, targetEpisode, pagesToTry) {
  const tried = new Set();

  for (const page of pagesToTry) {
    if (tried.has(page)) continue;
    tried.add(page);

    const data = await mockFetchReleasePage(animeSession, page);
    if (!data?.data?.length) continue;

    const match = data.data.find(
      (episode) => episode.episode === targetEpisode || Number.parseInt(episode.episode, 10) === targetEpisode,
    );
    if (match) {
      return { episodeSession: match.session };
    }
  }
  return null;
}

async function optimized(animeSession, targetEpisode, pagesToTry) {
  const tried = new Set();

  const fetchPromises = pagesToTry.map(page => {
    if (tried.has(page)) return null;
    tried.add(page);
    return mockFetchReleasePage(animeSession, page).catch(() => null);
  });

  for (const promise of fetchPromises) {
    if (!promise) continue;
    const data = await promise;
    if (!data?.data?.length) continue;

    const match = data.data.find(
      (episode) => episode.episode === targetEpisode || Number.parseInt(episode.episode, 10) === targetEpisode,
    );
    if (match) {
      return { episodeSession: match.session };
    }
  }
  return null;
}

async function run() {
  console.log("Benchmarking targetEpisode=2, pagesToTry=[2, 1] (simulating missed guess)");

  let start = performance.now();
  await original('sess', 2, [2, 1]);
  let originalTime = performance.now() - start;

  start = performance.now();
  await optimized('sess', 2, [2, 1]);
  let optimizedTime = performance.now() - start;

  console.log(`Original: ${originalTime.toFixed(2)}ms, Optimized: ${optimizedTime.toFixed(2)}ms`);
  console.log(`Improvement: ${((originalTime - optimizedTime) / originalTime * 100).toFixed(2)}%`);
}

run();
