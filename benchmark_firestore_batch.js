import { performance } from 'perf_hooks';

// Mock functions to simulate Firestore latency
const mockUpdateDoc = async (id, status) => {
  return new Promise((resolve) => setTimeout(resolve, 50)); // 50ms per doc
};

const mockBatchCommit = async (items) => {
  return new Promise((resolve) => setTimeout(resolve, 60)); // 60ms for the whole batch
};

async function runBenchmark() {
  const itemCount = 50;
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

  console.log(`Baseline (Promise.all): ${timePromise.toFixed(2)}ms`);
  console.log(`Optimized (Batch): ${timeBatch.toFixed(2)}ms`);
  console.log(`Improvement: ${(timePromise - timeBatch).toFixed(2)}ms`);
}

runBenchmark();
