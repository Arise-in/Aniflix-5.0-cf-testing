const fs = require('fs');

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
const t_bracket = `    const bellionByNumber = new Map();
    for (const ep of bellionInfo?.episodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }

          : null;`;
const r_bracket = `    const bellionByNumber = new Map();
    for (const ep of bellionInfo?.episodes || []) {
      const num = Number.parseInt(ep?.number, 10);
      if (!Number.isFinite(num)) continue;
      zoroByNumber.set(num, ep);
    }`;

routeCode = routeCode.replace(t_bracket, r_bracket);
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
const t_brace2 = `        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };
}`;
const r_brace2 = `        ids: json?.ids || null, animeTitle: json?.animeTitle || null,
        allSources, downloads: fallbackDownloads,
    };`;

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
