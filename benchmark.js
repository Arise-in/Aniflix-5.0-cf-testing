const { performance } = require('perf_hooks');

const zoroBases = [
    'http://localhost:9991',
    'http://localhost:9992',
    'http://localhost:9993'
];

async function fetchWithTimeout(url) {
    return new Promise((resolve, reject) => {
        if (url.includes('9991')) {
            setTimeout(() => reject(new Error('timeout')), 4500);
        } else if (url.includes('9992')) {
            setTimeout(() => resolve({ ok: true, json: async () => ({ data: { latestEpisodeAnimes: [{ id: 1 }] } }) }), 2000);
        } else {
            setTimeout(() => resolve({ ok: true, json: async () => ({ data: { latestEpisodeAnimes: [{ id: 2 }] } }) }), 1000);
        }
    });
}

const mapRecentAnimeItem = i => i;

async function sequentialFetch() {
    for (const base of zoroBases) {
        try {
            const res = await fetchWithTimeout(`${base}/api/v2/hianime/home`);
            if (!res.ok) continue;
            const jsonResponse = await res.json();
            const fallbackAnimes = jsonResponse?.data?.latestEpisodeAnimes;
            if (Array.isArray(fallbackAnimes) && fallbackAnimes.length > 0) {
                return fallbackAnimes.map(mapRecentAnimeItem);
            }
        } catch (error) {
            continue;
        }
    }
    return [];
}

async function parallelFetch() {
    const fallbackPromises = zoroBases.map(async (base) => {
        const res = await fetchWithTimeout(`${base}/api/v2/hianime/home`);
        if (!res.ok) throw new Error("Not OK");
        const jsonResponse = await res.json();
        const fallbackAnimes = jsonResponse?.data?.latestEpisodeAnimes;
        if (Array.isArray(fallbackAnimes) && fallbackAnimes.length > 0) {
            return fallbackAnimes.map(mapRecentAnimeItem);
        }
        throw new Error("No fallback data");
    });

    try {
        return await Promise.any(fallbackPromises);
    } catch (error) {
        return [];
    }
}

async function runBenchmark() {
    console.log("Running sequential...");
    const startSeq = performance.now();
    await sequentialFetch();
    const endSeq = performance.now();
    console.log(`Sequential took ${(endSeq - startSeq).toFixed(2)}ms`);

    console.log("Running parallel...");
    const startPar = performance.now();
    await parallelFetch();
    const endPar = performance.now();
    console.log(`Parallel took ${(endPar - startPar).toFixed(2)}ms`);
}

runBenchmark();
