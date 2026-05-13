import { performance } from 'perf_hooks';

// Mock PROVIDERS and env
const PROVIDERS = {
  gplinks: { label: "GPlinks", endpoint: "https://api.gplinks.com/api", tokenEnv: "GPLINKS_API_TOKEN" },
  adrino: { label: "AdRINo Links", endpoint: "https://adrinolinks.in/api", tokenEnv: "ADRINO_API_TOKEN" },
};
process.env.GPLINKS_API_TOKEN = "dummy";
process.env.ADRINO_API_TOKEN = "dummy";

// Mock fetchShortUrl to simulate network latency
async function fetchShortUrl(providerKey, destinationUrl, alias = null) {
  // Simulate delay
  const delay = providerKey === 'gplinks' ? 100 : 50; // gplinks is slower
  await new Promise(resolve => setTimeout(resolve, delay));

  if (providerKey === 'gplinks') throw new Error("Simulated failure for gplinks");

  return { shortenedUrl: `https://${providerKey}.com/short`, provider: providerKey };
}

async function runSequential() {
  const providersToTry = ['gplinks', 'adrino'];
  let result = null;
  let lastError = null;

  const start = performance.now();
  for (const pKey of providersToTry) {
    try {
      if (PROVIDERS[pKey]) {
        result = await fetchShortUrl(pKey, "http://dest.com", null);
        if (result) break;
      }
    } catch (err) {
      lastError = err;
    }
  }
  const end = performance.now();
  return { result, time: end - start };
}

async function runAny() {
  const providersToTry = ['gplinks', 'adrino'];
  let result = null;

  const start = performance.now();
  try {
    result = await Promise.any(
      providersToTry.filter(p => PROVIDERS[p]).map(async (pKey) => {
        try {
          return await fetchShortUrl(pKey, "http://dest.com", null);
        } catch (err) {
          throw err;
        }
      })
    );
  } catch (aggregateError) {
    // All failed
  }
  const end = performance.now();
  return { result, time: end - start };
}

async function main() {
  const seq = await runSequential();
  console.log(`Sequential: ${seq.time.toFixed(2)}ms`, seq.result);

  const any = await runAny();
  console.log(`Promise.any: ${any.time.toFixed(2)}ms`, any.result);
}

main();
