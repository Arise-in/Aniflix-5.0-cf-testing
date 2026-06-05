const fs = require('fs');
let code = fs.readFileSync('src/utils/extractors/servers/Vmoly.ts', 'utf8');

const targetLoop = `    // 2. Fetch HTML from mirror chain
    for (const candidateUrl of candidateUrls) {
      try {
        const htmlRes = await fetch(candidateUrl, {
          headers: makeHeaders(candidateUrl),
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });

        if (!htmlRes.ok) {
          throw new Error(\`HTTP \${htmlRes.status}\`);
        }`;

const replacementLoop = `    // 2. Fetch HTML from mirror chain with retry backoff
    for (const candidateUrl of candidateUrls) {
      let retryCount = 0;
      let success = false;

      while (retryCount < 3 && !success) {
        try {
          const htmlRes = await fetch(candidateUrl, {
            headers: makeHeaders(candidateUrl),
            signal: AbortSignal.timeout(8000),
            cache: "no-store",
          });

          if (!htmlRes.ok) {
            throw new Error(\`HTTP \${htmlRes.status}\`);
          }`;

const tryEndTarget = `          }
          cachedVmolyMirror = new URL(candidateUrl).hostname; // Cache success
          break;
        }
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }`;

const tryEndReplacement = `          }
          cachedVmolyMirror = new URL(candidateUrl).hostname; // Cache success
          success = true;
          break;
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
          retryCount++;
          if (retryCount < 3) {
            await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1))); // Exponential backoff
          }
        }
      }`;

code = code.replace(targetLoop, replacementLoop);
code = code.replace(tryEndTarget, tryEndReplacement);

fs.writeFileSync('src/utils/extractors/servers/Vmoly.ts', code);
