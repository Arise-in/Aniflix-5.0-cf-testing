const { performance } = require('perf_hooks');

const delay = (ms, value) => new Promise(resolve => setTimeout(() => resolve(value), ms));

async function sequential(qualities) {
  for (const q of qualities) {
    // mock fetch
    const res = await delay(100, q === 'hd-1' ? 'success' : null);
    if (res) return res;
  }
  return null;
}

async function concurrent(qualities) {
  const promises = qualities.map(q => ({
    q,
    promise: delay(100, q === 'hd-1' ? 'success' : null)
  }));
  for (const { q, promise } of promises) {
    const res = await promise;
    if (res) return res;
  }
  return null;
}

async function run() {
  const qs = ['hd-2', 'hd-3', 'hd-1', 'raw'];

  const t0 = performance.now();
  await sequential(qs);
  const t1 = performance.now();
  console.log(`Sequential: ${t1 - t0} ms`);

  const t2 = performance.now();
  await concurrent(qs);
  const t3 = performance.now();
  console.log(`Concurrent: ${t3 - t2} ms`);
}
run();
