const fs = require('fs');

// --- route.js ---
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

// 1. Remove `const bellion = bellionByNumber.get(num);` up to `} else if (toggles.zoro && zoro?.id) {` and the zoro block.
const t1 = `        const bellion = bellionByNumber.get(num);
        const zoro = zoroByNumber.get(num);
        const englishProviderId = bellion?.id || zoro?.id || null;

        if (englishProviderId) {
          const hasBellionSub = bellion?.isSubbed !== false;
          const hasBellionDub = bellion?.isDubbed === true;

          if (bellion) {
            const surfaceBellionSub = hasBellionSub || !hasBellionDub;
            const surfaceBellionDub = hasBellionDub || !hasBellionSub;

            if (surfaceBellionSub) {
              servers.jap.push(
                mapServerEntry("Reanime", englishProviderId, true, { stream_provider: "reanime" }),
              );
            }
            if (surfaceBellionDub) {
              servers.eng.push(
                mapServerEntry("Reanime", englishProviderId, true, { stream_provider: "reanime" }),
              );
            }
          } else if (toggles.zoro && zoro?.id) {
            servers.jap.push(
              mapServerEntry("Zoro", englishProviderId, true, { stream_provider: "legacy-zoro" }),
            );
            servers.eng.push(
              mapServerEntry("Zoro", englishProviderId, true, { stream_provider: "legacy-zoro" }),
            );
          }
        }`;
routeCode = routeCode.replace(t1, "");

// 2. Remove beruEntries block
const t2 = `        const beruEntries = beruByNumber.get(num) || [];
        const animePaheLinks = buildAnimePaheLinks(beruAnimeSession, beruEntries) || [];
        const protectedAnimePaheLinks = await protectAnimePaheLinks(animePaheLinks);

        if (protectedAnimePaheLinks.length > 0) {
          servers.jap.push(
            mapServerEntry("AnimePahe", protectedAnimePaheLinks[0], false, {
              stream_provider: "animepahe",
            }),
          );
          servers.eng.push(
            mapServerEntry("AnimePahe", protectedAnimePaheLinks[0], false, {
              stream_provider: "animepahe",
            }),
          );
        }`;
routeCode = routeCode.replace(t2, "");

// 3. Remove payload keys
routeCode = routeCode.replace(/animepahe_links: protectedAnimePaheLinks,/g, '');
routeCode = routeCode.replace(/animepahe_ids: beruIds,/g, '');
routeCode = routeCode.replace(/animepahe_mal_id: beruIds\?\.mal_id \|\| null,/g, '');
routeCode = routeCode.replace(/animepahe_absolute_number: beruEntries\[0\]\?\.absoluteNumber \|\| null,/g, '');
routeCode = routeCode.replace(/animepahe_season_offset: beruSeasonOffset,/g, '');
routeCode = routeCode.replace(/animepahe_skip_lookup:[^:]*?null,/g, '');

// 4. Remove aliases
routeCode = routeCode.replace(/Reanime: process\.env\.NEXT_PUBLIC_SERVER_4_NAME \|\| "Bellion",/g, '');
routeCode = routeCode.replace(/AnimePahe: process\.env\.NEXT_PUBLIC_SERVER_5_NAME \|\| "Beru",/g, '');
routeCode = routeCode.replace(/reanime: "Reanime",/g, '');
routeCode = routeCode.replace(/beru: "AnimePahe",/g, '');

// 5. Remove api endpoints map
routeCode = routeCode.replace(/animepahe: protectedAnimePaheLinks\[0\] \? `\/api\/animepahe\/prefetch\?episodeUrl=\$\{encodeURIComponent\(protectedAnimePaheLinks\[0\]\)\}` : null,/g, '');

fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


// --- PlayerComponent.js ---
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

// 1. Fallback chain
playerCode = playerCode.replace(/const fallbackChain = \['AnimePahe', 'DesiDub', 'AniKoto', 'Reanime'\];/g, "const fallbackChain = ['DesiDub', 'AniKoto'];");

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);


// --- Igris.ts ---
let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');

const tIgris1 = `    for (const origin of candidateOrigins) {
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

const rIgris1 = `    for (const origin of candidateOrigins) {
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

igrisCode = igrisCode.replace(tIgris1, rIgris1);
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
