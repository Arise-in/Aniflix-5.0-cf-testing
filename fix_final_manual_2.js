const fs = require('fs');

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

const target1 = `    const isDevelopment = process.env.NODE_ENV === 'development';

        },
      )
      : Promise.resolve(null);`;

const replacement1 = `    const isDevelopment = process.env.NODE_ENV === 'development';`;

routeCode = routeCode.replace(target1, replacement1);

// Fixing dangling bracket from bellion replacement
const t_bracket = `    const bellionByNumber = new Map();
    for (const ep of bellionInfo?.episodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      bellionByNumber.set(num, ep);
    }

          : null;`;
const r_bracket = `    const bellionByNumber = new Map();
    for (const ep of bellionInfo?.episodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      bellionByNumber.set(num, ep);
    }`;

routeCode = routeCode.replace(t_bracket, r_bracket);

fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

const t2 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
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
    }`;

const r2 = `        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;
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
}`; // Add the closing bracket for the function

playerCode = playerCode.replace(t2, r2);

const t_brace2 = `        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };
}`;
const r_brace2 = `        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };
}`;

playerCode = playerCode.replace(t_brace2, r_brace2);

const t_brace3 = `          downloads: normalized.downloads || [],
          ids: normalized.ids || null,
    };
    }`;
const r_brace3 = `          downloads: normalized.downloads || [],
          ids: normalized.ids || null,
    };
}`;
playerCode = playerCode.replace(t_brace3, r_brace3);


fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');

const t3 = `            break;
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

const r3 = `            break;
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

igrisCode = igrisCode.replace(t3, r3);

if (!igrisCode.endsWith("}\n}\n")) {
  igrisCode += "\n  }\n}\n";
}

fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
