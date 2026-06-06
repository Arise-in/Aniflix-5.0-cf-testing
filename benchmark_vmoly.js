const { performance } = require('perf_hooks');

const VMOLY_MIRRORS = [
  "vidmoly.biz",
  "vidmoly.me",
  "vidmoly.net",
  "vidmoly.to",
];

async function sequentialFetch(candidateUrls) {
  let html = "";
  for (const candidateUrl of candidateUrls) {
    try {
      // simulate fetch delay
      await new Promise(r => setTimeout(r, 100));
      if (candidateUrl.includes("vidmoly.to")) {
        html = "success";
        break;
      }
    } catch (e) {}
  }
  return html;
}

async function concurrentFetch(candidateUrls) {
  return Promise.any(
    candidateUrls.map(async (candidateUrl) => {
      // simulate fetch delay
      await new Promise(r => setTimeout(r, 100));
      if (candidateUrl.includes("vidmoly.to")) {
        return "success";
      }
      throw new Error("failed");
    })
  );
}

async function run() {
  const urls = VMOLY_MIRRORS.map(m => `https://${m}`);

  const startSeq = performance.now();
  await sequentialFetch(urls);
  const endSeq = performance.now();
  console.log(`Sequential: ${endSeq - startSeq}ms`);

  const startConc = performance.now();
  await concurrentFetch(urls);
  const endConc = performance.now();
  console.log(`Concurrent: ${endConc - startConc}ms`);
}

run();
