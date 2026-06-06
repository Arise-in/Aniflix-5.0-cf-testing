const fs = require('fs');

let sourceCode = fs.readFileSync('src/actions/source.js', 'utf8');
sourceCode = sourceCode.replace(/import \{ resolveAnimePaheSource \} from "@\/utils\/animePaheFetcher";\n/, '');
fs.writeFileSync('src/actions/source.js', sourceCode);

let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/import \{ buildPaheEpisodeLink \} from "@\/lib\/pahe";\n/, '');
routeCode = routeCode.replace(/import \{ fetchAnimePaheEpisodesByTitles \} from "@\/utils\/animePaheFetcher";\n/, '');
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);
