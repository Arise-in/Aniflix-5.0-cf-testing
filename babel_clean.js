const fs = require('fs');

function applyFixes() {
  let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

  // Replace zoroMap
  const zoroMap = `    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }

          : null;`;

  const zoroFixed = `    const zoroByNumber = new Map();
    for (const ep of zoroEpisodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }`;
  routeCode = routeCode.replace(zoroMap, zoroFixed);

  // Replace bellionCode
  const bellionCode = `        const bellion = bellionByNumber.get(num);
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
  routeCode = routeCode.replace(bellionCode, "");

  // Replace beruCode
  const beruCode = `        const beruEntries = beruByNumber.get(num) || [];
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
  routeCode = routeCode.replace(beruCode, "");
  fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


  // PlayerComponent.js fixes
  let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

  // Fix return statement
  const pTarget1 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
        const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;
        const best = bestSub || bestDub || null;
    return {
          available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
          link: json?.link || null, embed: json?.embed || best?.embed || null,
          downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
          resolution: json?.resolution || best?.resolution || '720',
          isDub: json?.isDub === true || best?.isDub === true,
          ids: json?.ids || null, animeTitle: json?.animeTitle || null,
          allSources, downloads: fallbackDownloads,
    };

    // ─────────────────────────────────────────────────────────────────────────────`;

  const pReplacement1 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
        const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;
        const best = bestSub || bestDub || null;
        return {
          available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,
          link: json?.link || null, embed: json?.embed || best?.embed || null,
          downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,
          resolution: json?.resolution || best?.resolution || '720',
          isDub: json?.isDub === true || best?.isDub === true,
          ids: json?.ids || null, animeTitle: json?.animeTitle || null,
          allSources, downloads: fallbackDownloads,
        };
}

    // ─────────────────────────────────────────────────────────────────────────────`;
  playerCode = playerCode.replace(pTarget1, pReplacement1);

  // Fix dependencies array trailing commas
  playerCode = playerCode.replace(/        clearManualHindiServer,\n        id,\n        false,\n    \}\);/g,
  `        clearManualHindiServer,\n        id\n    ]);`);
  playerCode = playerCode.replace(/        clearManualHindiServer,\n        id,\n        false,\n    \]\);/g,
  `        clearManualHindiServer,\n        id\n    ]);`);
  playerCode = playerCode.replace(/    \}, \[\n        clearManualHindiServer,\n        id,\n        false,\n/g,
  `    }, [\n        clearManualHindiServer,\n        id\n`);
  playerCode = playerCode.replace(/    \}, \[\n        clearManualHindiServer,\n        id,\n        isExplicitNonHindiRoute\n    \]\);/g,
  `    }, [\n        clearManualHindiServer,\n        id,\n        isExplicitNonHindiRoute\n    ]);`);
  playerCode = playerCode.replace(/    \}, \[\n        clearManualHindiServer,\n        id,\n        isExplicitNonHindiRoute,\n    \]\);/g,
  `    }, [\n        clearManualHindiServer,\n        id,\n        isExplicitNonHindiRoute\n    ]);`);

  fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

  // Igris.ts fixes
  let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');
  const iTarget = `            break;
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

  const iReplacement = `            break;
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

  igrisCode = igrisCode.replace(iTarget, iReplacement);
  fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
}
applyFixes();
