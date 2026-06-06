const fs = require('fs');

// Fix api/anime/episodes/route.js missing comma/syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/    const isDevelopment = process\.env\.NODE_ENV === 'development';\n    \n         \},\n      \)\n      : Promise\.resolve\(null\);/g, "    const isDevelopment = process.env.NODE_ENV === 'development';");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

// Fix PlayerComponent.js expression expected
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
playerCode = playerCode.replace(/        download: entry\?\.download \|\| existing\?\.download \|\| preferred\?\.download \|\| fallback\?\.download \|\| preferred\?\.mp4 \|\| fallback\?\.mp4 \|\| null,\n        \n    \}\);\n\}/g, "        download: entry?.download || existing?.download || preferred?.download || fallback?.download || preferred?.mp4 || fallback?.mp4 || null,\n    });");
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

// Fix watchBundle.js imports and pahe block
let watchBundleCode = fs.readFileSync('src/lib/watchBundle.js', 'utf8');
watchBundleCode = watchBundleCode.replace(/import \{[\s\S]*?\} from "@\/utils\/animePaheFetcher";\n/g, "");
watchBundleCode = watchBundleCode.replace(/let animePaheMatch = null;\n  let animePaheSession = null;\n  let animePaheSources = null;[\s\S]*?\} catch \(e\) \{\n    console\.error\("\[watch bundle\] animepahe sources error:", e\.message\);\n  \}/g, "let animePaheMatch = null;\nlet animePaheSession = null;\nlet animePaheSources = null;");
watchBundleCode = watchBundleCode.replace(/animePahe: \{\n      match: animePaheMatch,\n      session: animePaheSession,\n      sources: animePaheSources,\n    \},/g, "");
fs.writeFileSync('src/lib/watchBundle.js', watchBundleCode);

// Fix ExtractorFactory.ts imports
let extractorFactoryCode = fs.readFileSync('src/utils/extractors/ExtractorFactory.ts', 'utf8');
extractorFactoryCode = extractorFactoryCode.replace(/import \{ ReanimeExtractor \} from "\.\/servers\/Reanime";\n/g, "");
extractorFactoryCode = extractorFactoryCode.replace(/      case "reanime":\n        return new ReanimeExtractor\(\);\n/g, "");
fs.writeFileSync('src/utils/extractors/ExtractorFactory.ts', extractorFactoryCode);
