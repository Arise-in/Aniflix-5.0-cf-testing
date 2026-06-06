const fs = require('fs');

let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/const fallbackChain = \['AnimePahe', 'DesiDub', 'AniKoto', 'Reanime'\];/g, "const fallbackChain = ['DesiDub', 'AniKoto'];");

code = code.replace(/animepaheanimesession,\s*/g, '');
code = code.replace(/animepaheepisodesession,\s*/g, '');

code = code.replace(/animepaheanimesession=\{animepaheanimesession\}/g, '');
code = code.replace(/animepaheepisodesession=\{animepaheepisodesession\}/g, '');

code = code.replace(/animePaheHasDirectSource/g, 'false');
code = code.replace(/animePaheEmbedUrl/g, 'null');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
