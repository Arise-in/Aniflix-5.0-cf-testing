const { performance } = require('perf_hooks');

const delay = (ms, value) => new Promise(resolve => setTimeout(() => resolve(value), ms));

// Mock fetchZoroSources / fetchZoroParallel
const mockFetch = async (quality, willSucceed) => {
  await delay(150); // mock network latency
  return willSucceed ? { data: { sources: [{ url: 'test' }] }, key: 'test_key' } : null;
};

async function sequential(qualities, succeedOn) {
  for (const quality of qualities) {
    const result = await mockFetch(quality, quality === succeedOn);
    if (result?.data) {
      return result;
    }
  }
  return null;
}

// Memory explicitly states:
// Prefer concurrent asynchronous operations over sequential `await` loops.
// Use `Promise.all` for standard concurrency, but for priority-ordered fallbacks,
// start promises concurrently (e.g., using `.map()`) and `await` them sequentially
// in a `for...of` loop to avoid bottlenecking on slower, lower-priority requests.

async function concurrent(qualities, succeedOn) {
  const promises = qualities.map(quality => ({
    quality,
    promise: mockFetch(quality, quality === succeedOn)
  }));

  for (const { quality, promise } of promises) {
    const result = await promise;
    if (result?.data) {
      return result;
    }
  }
  return null;
}

async function run() {
  const qualities = ['hd-2', 'hd-3', 'hd-1', 'raw'];
  // Scenario 1: Succeeds on the 3rd item (hd-1)
  const succeedOn = 'hd-1';

  console.log('--- Sequential ---');
  let t0 = performance.now();
  await sequential(qualities, succeedOn);
  let t1 = performance.now();
  console.log(`Time: ${Math.round(t1 - t0)}ms`);

  console.log('--- Concurrent ---');
  let t2 = performance.now();
  await concurrent(qualities, succeedOn);
  let t3 = performance.now();
  console.log(`Time: ${Math.round(t3 - t2)}ms`);
}
run();
