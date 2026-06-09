import { performance } from 'perf_hooks';

// Simulating Firestore network overhead
const mockUpdateDoc = async (id, status) => {
  // Simulate network + JSON parsing overhead per request
  for(let i=0; i<500000; i++) {}
  return new Promise((resolve) => setTimeout(resolve, 50));
};

const mockBatchCommit = async (items) => {
  // Simulate one large payload serialization
  for(let i=0; i<1000000; i++) {}
  return new Promise((resolve) => setTimeout(resolve, 70));
};

async function runBenchmark() {
  const itemCount = 200; // Larger item count exposes the N+1 overhead
  const pending = Array.from({ length: itemCount }).map((_, i) => ({ id: `req_${i}` }));

  // Baseline: Promise.all
  const startPromise = performance.now();
  await Promise.all(pending.map(req => mockUpdateDoc(req.id, 'APPROVED')));
  const endPromise = performance.now();
  const timePromise = endPromise - startPromise;

  // Optimized: Batch Commit
  const startBatch = performance.now();
  await mockBatchCommit(pending);
  const endBatch = performance.now();
  const timeBatch = endBatch - startBatch;

  console.log(`Baseline (Promise.all) simulated time for ${itemCount} items: ${timePromise.toFixed(2)}ms`);
  console.log(`Optimized (Batch) simulated time for ${itemCount} items: ${timeBatch.toFixed(2)}ms`);
  console.log(`Improvement: ${(timePromise - timeBatch).toFixed(2)}ms`);
}

runBenchmark();
