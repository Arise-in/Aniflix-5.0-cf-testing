const fs = require('fs');

// Fix api/anime/episodes/route.js missing comma/syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/    const isDevelopment = process\.env\.NODE_ENV === 'development';\n    const isDevelopment = process\.env\.NODE_ENV === 'development';/g, "    const isDevelopment = process.env.NODE_ENV === 'development';");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

// Fix PlayerComponent.js expression expected
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
playerCode = playerCode.replace(/    return \{\n          available: json\?\.available === true \|\| allSources\.length > 0 \|\| fallbackDownloads\.length > 0,\n          link: json\?\.link \|\| null, embed: json\?\.embed \|\| best\?\.embed \|\| null,\n          downloadUrl: json\?\.downloadUrl \|\| best\?\.download \|\| fallbackDownloads\[0\]\?\.download \|\| null,\n          resolution: json\?\.resolution \|\| best\?\.resolution \|\| '720',\n          isDub: json\?\.isDub === true \|\| best\?\.isDub === true,\n          ids: json\?\.ids \|\| null, animeTitle: json\?\.animeTitle \|\| null,\n          allSources, downloads: fallbackDownloads,\n    \};\n    \}/g, "");
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

// Fix Igris.ts syntax
let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');
igrisCode = igrisCode.replace(/        \} catch \(err: any\) \{\n          lastError = err instanceof Error \? err : new Error\(String\(err\)\);\n          retryCount\+\+;\n          if \(retryCount < 3\) await new Promise\(r => setTimeout\(r, 1000 \* Math\.pow\(2, retryCount - 1\)\)\);\n        \}\n      \}\n      if \(success\) break;\n    \}/g, "        } catch (err: any) {\n          lastError = err instanceof Error ? err : new Error(String(err));\n          retryCount++;\n          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));\n        }\n      }\n      if (success) break;\n    }");
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
