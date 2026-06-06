const fs = require('fs');

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/    const isDevelopment = process\.env\.NODE_ENV === 'development';\n    \n         \},\n      \)\n      : Promise\.resolve\(null\);/g, "    const isDevelopment = process.env.NODE_ENV === 'development';");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
playerCode = playerCode.replace(/        const bestSub = allSources\.find\(s => s\.isDub !== true && \(s\.streamUrl \|\| s\.embed\)\) \|\| null;\n        const bestDub = allSources\.find\(s => s\.isDub === true && \(s\.streamUrl \|\| s\.embed\)\) \|\| null;\n        const best = bestSub \|\| bestDub \|\| null;\n    return \{\n          available: json\?\.available === true \|\| allSources\.length > 0 \|\| fallbackDownloads\.length > 0,\n          link: json\?\.link \|\| null, embed: json\?\.embed \|\| best\?\.embed \|\| null,\n          downloadUrl: json\?\.downloadUrl \|\| best\?\.download \|\| fallbackDownloads\[0\]\?\.download \|\| null,\n          resolution: json\?\.resolution \|\| best\?\.resolution \|\| '720',\n          isDub: json\?\.isDub === true \|\| best\?\.isDub === true,\n          ids: json\?\.ids \|\| null, animeTitle: json\?\.animeTitle \|\| null,\n          allSources, downloads: fallbackDownloads,\n    \};\n    \}\n    \n    \/\/ ─────────────────────────────────────────────────────────────────────────────/g, "        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;\n        const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;\n        const best = bestSub || bestDub || null;\n    return {\n          available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,\n          link: json?.link || null, embed: json?.embed || best?.embed || null,\n          downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,\n          resolution: json?.resolution || best?.resolution || '720',\n          isDub: json?.isDub === true || best?.isDub === true,\n          ids: json?.ids || null, animeTitle: json?.animeTitle || null,\n          allSources, downloads: fallbackDownloads,\n    };\n}\n    \n    // ─────────────────────────────────────────────────────────────────────────────");
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');
if (!igrisCode.endsWith("}\n}\n")) {
  igrisCode += "\n  }\n}\n";
}
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
