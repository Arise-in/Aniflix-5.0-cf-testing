const fs = require('fs');

// Fix api/anime/episodes/route.js missing comma/syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/    zoro: envBool\(process\.env\.SERVER_ZORO_ENABLED, false\),\n    anikoto: envBool\(process\.env\.SERVER_ANIKOTO_ENABLED,\n  \};\n\}/, "    zoro: envBool(process.env.SERVER_ZORO_ENABLED, false),\n    anikoto: envBool(process.env.SERVER_ANIKOTO_ENABLED, true),\n  };\n}");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


// Fix PlayerComponent.js expression expected
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
playerCode = playerCode.replace(/    return null;\n\}\n\n    if \(links\.length === 0 && !ids\)/, "    if (links.length === 0 && !ids)");
playerCode = playerCode.replace(/    return \{ links, ids, malId: ids\?\.mal_id \|\| null \};\n\}\n\n    return merged;\n\}/g, "    return { links, ids, malId: ids?.mal_id || null };\n}");
fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);

// Clean up getData.js imports
let dataCode = fs.readFileSync('src/lib/getData.js', 'utf8');
dataCode = dataCode.replace(/import \{ fetchPaheAiringPage \} from "@\/lib\/pahe";\n/g, "");
fs.writeFileSync('src/lib/getData.js', dataCode);

// Clean up recentEpisodesEnrichment.js imports and pahe logic
let enrichmentCode = fs.readFileSync('src/lib/recentEpisodesEnrichment.js', 'utf8');
enrichmentCode = enrichmentCode.replace(/import \{ getPaheExternalIds \} from "@\/lib\/pahe";\n/g, "");
enrichmentCode = enrichmentCode.replace(/if \(episode\?\.source === "animepahe" && episode\.animepahe_session\) \{[\s\S]*?\} else \{/g, "{");
fs.writeFileSync('src/lib/recentEpisodesEnrichment.js', enrichmentCode);
