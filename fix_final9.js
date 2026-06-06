const fs = require('fs');

// The original replacement string was extremely brittle.
// I will use exact indices or much smaller regexes.

// 1. Fix route.js syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

// Delete from bellion to the end of the zoro toggles block
routeCode = routeCode.replace(/const bellion = bellionByNumber\.get\(num\);[\s\S]*?\} else if \(toggles\.zoro && zoro\?\.id\) \{[\s\S]*?\}\n        \}/, "");

// Delete from beruEntries to the end of AnimePahe push
routeCode = routeCode.replace(/const beruEntries = beruByNumber\.get\(num\) \|\| \[\];[\s\S]*?servers\.eng\.push\([\s\S]*?\}\),\n          \);\n        \}/, "");

routeCode = routeCode.replace(/animepahe_links: protectedAnimePaheLinks,/g, '');
routeCode = routeCode.replace(/animepahe_ids: beruIds,/g, '');
routeCode = routeCode.replace(/animepahe_mal_id: beruIds\?\.mal_id \|\| null,/g, '');
routeCode = routeCode.replace(/animepahe_absolute_number: beruEntries\[0\]\?\.absoluteNumber \|\| null,/g, '');
routeCode = routeCode.replace(/animepahe_season_offset: beruSeasonOffset,/g, '');
routeCode = routeCode.replace(/animepahe_skip_lookup: beruIds\?\.mal_id[\s\S]*?:\s*null,/g, '');

fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


// 2. Fix PlayerComponent.js
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

playerCode = playerCode.replace(/const fallbackChain = \['AnimePahe', 'DesiDub', 'AniKoto', 'Reanime'\];/g, "const fallbackChain = ['DesiDub', 'AniKoto'];");
playerCode = playerCode.replace(/animepaheanimesession=\{animepaheanimesession\}/g, '');
playerCode = playerCode.replace(/animepaheepisodesession=\{animepaheepisodesession\}/g, '');
playerCode = playerCode.replace(/animePaheHasDirectSource/g, 'false');
playerCode = playerCode.replace(/animePaheEmbedUrl/g, 'null');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

// 3. Fix Igris.ts syntax
let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');

const tLoop = `    // 3. Probing details endpoint to find active rotated domain
    for (const origin of candidateOrigins) {
      try {
        const detailsUrl = \`\${origin}/api/videos/\${fileCode}/embed/details\`;
        const res = await fetch(detailsUrl, {
          headers: makeHeaders(url),
          signal: AbortSignal.timeout(5000),
          cache: "no-store"
        });
        if (res.ok) {
          detailsData = await res.json();
          if (detailsData && (detailsData.embed_frame_url || detailsData.code)) {
            apiDomain = origin;
            if (detailsData.embed_frame_url) {
              embedFrameUrl = detailsData.embed_frame_url;
              apiDomain = new URL(embedFrameUrl).origin;
            }
            cachedIgrisOrigin = origin; // Cache discovered mirror
            break;
          }
        }
        throw new Error(\`HTTP status \${res.status}\`);
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }`;

const rLoop = `    // 3. Probing details endpoint to find active rotated domain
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
          if (res.ok) {
            detailsData = await res.json();
            if (detailsData && (detailsData.embed_frame_url || detailsData.code)) {
              apiDomain = origin;
              if (detailsData.embed_frame_url) {
                embedFrameUrl = detailsData.embed_frame_url;
                apiDomain = new URL(embedFrameUrl).origin;
              }
              cachedIgrisOrigin = origin; // Cache discovered mirror
              success = true;
              break;
            }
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

igrisCode = igrisCode.replace(tLoop, rLoop);
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
