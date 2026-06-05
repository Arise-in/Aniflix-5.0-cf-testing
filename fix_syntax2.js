const fs = require('fs');

// Fix api/anime/episodes/route.js missing comma
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/igris: envBool\(process\.env\.SERVER_IGRIS_ENABLED,\n    tusk:/, "igris: envBool(process.env.SERVER_IGRIS_ENABLED, true),\n    tusk:");
routeCode = routeCode.replace(/tusk: envBool\(process\.env\.SERVER_TUSK_ENABLED,\n    tank:/, "tusk: envBool(process.env.SERVER_TUSK_ENABLED, true),\n    tank:");
routeCode = routeCode.replace(/tank: envBool\(process\.env\.SERVER_TANK_ENABLED,\n    /, "tank: envBool(process.env.SERVER_TANK_ENABLED, true),\n    ");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

// Fix PlayerComponent.js expression expected
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
playerCode = playerCode.replace(/    return null;\n\}\n\n        \}\n    \}\n    if \(links\.length === 0 && !ids\)/, "    return null;\n}\n\n    if (links.length === 0 && !ids)");
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

// Fix sources/route.js imports of AnimePahe which we deleted
let sourcesCode = fs.readFileSync('src/app/api/anime/sources/route.js', 'utf8');
sourcesCode = sourcesCode.replace(/import \{ fetchPaheEpisodeDataByLink, parsePaheEpisodeLink \} from "@\/lib\/pahe";\n/, "");
sourcesCode = sourcesCode.replace(/import \{ inferAnimePaheIsDub \} from "@\/utils\/animePaheFetcher";\n/, "");
// Also fix logic referencing animepahe in this file
sourcesCode = sourcesCode.replace(/if \(provider === "animepahe"\) \{[\s\S]*?return new NextResponse\([\s\S]*?\}\n/, "");
fs.writeFileSync('src/app/api/anime/sources/route.js', sourcesCode);
