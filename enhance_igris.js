const fs = require('fs');
let code = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');

const targetLoop = `    // 3. Probing details endpoint to find active rotated domain
    for (const origin of candidateOrigins) {
      try {
        const detailsUrl = \`\${origin}/api/videos/\${fileCode}/embed/details\`;
        const res = await fetch(detailsUrl, {
          headers: makeHeaders(url),
          signal: AbortSignal.timeout(5000),
          cache: "no-store"
        });
        if (res.ok) {`;

const replacementLoop = `    // 3. Probing details endpoint to find active rotated domain with retry backoff
    for (const origin of candidateOrigins) {
      let retryCount = 0;
      let success = false;
      while (retryCount < 3 && !success) {
        try {
          const detailsUrl = \`\${origin}/api/videos/\${fileCode}/embed/details\`;
          const res = await fetch(detailsUrl, {
            headers: makeHeaders(url),
            signal: AbortSignal.timeout(5000),
            cache: "no-store"
          });
          if (res.ok) {`;

const tryEndTarget = `            cachedIgrisOrigin = origin; // Cache discovered mirror
            break;
          }
        }
        throw new Error(\`HTTP status \${res.status}\`);
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }`;

const tryEndReplacement = `            cachedIgrisOrigin = origin; // Cache discovered mirror
            success = true;
            break;
          }
          throw new Error(\`HTTP status \${res.status}\`);
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
          retryCount++;
          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));
        }
      }
      if (success) break;
    }`;

code = code.replace(targetLoop, replacementLoop);
code = code.replace(tryEndTarget, tryEndReplacement);

const pbTarget = `    // 4. Fetch the playback payload config
    parserStage = "playback_handshake";
    let pbData: any = null;
    try {
      const playbackUrl = \`\${apiDomain}/api/videos/\${fileCode}/embed/playback\`;
      const pbRes = await fetch(playbackUrl, {
        method: 'POST',`;

const pbReplacement = `    // 4. Fetch the playback payload config with retry backoff
    parserStage = "playback_handshake";
    let pbData: any = null;
    let pbRetryCount = 0;
    while (pbRetryCount < 3 && !pbData) {
      try {
        const playbackUrl = \`\${apiDomain}/api/videos/\${fileCode}/embed/playback\`;
        const pbRes = await fetch(playbackUrl, {
          method: 'POST',`;

const pbEndTarget = `      if (!pbRes.ok) {
        throw new Error(\`HTTP \${pbRes.status}\`);
      }
      pbData = await pbRes.json();
    } catch (err: any) {
      const resolutionTime = Date.now() - startTime;`;

const pbEndReplacement = `        if (!pbRes.ok) {
          throw new Error(\`HTTP \${pbRes.status}\`);
        }
        pbData = await pbRes.json();
      } catch (err: any) {
        pbRetryCount++;
        if (pbRetryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, pbRetryCount - 1)));
        else {
          const resolutionTime = Date.now() - startTime;`;

const pbFinalTarget = `        status: 'RETRY',
        errorMessage: \`Playback request failed: \${err.message}\`,
        resolutionTimeMs: resolutionTime
      } as any;
    }`;

const pbFinalReplacement = `        status: 'RETRY',
          errorMessage: \`Playback request failed: \${err.message}\`,
          resolutionTimeMs: resolutionTime
        } as any;
        }
      }
    }`;

code = code.replace(pbTarget, pbReplacement);
code = code.replace(pbEndTarget, pbEndReplacement);
code = code.replace(pbFinalTarget, pbFinalReplacement);

fs.writeFileSync('src/utils/extractors/servers/Igris.ts', code);
