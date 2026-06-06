const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/const hinted = Array\.isArray\(entry\?\.animepahe_links\)[^;]*;/g, '');
code = code.replace(/const ids = entry\?\.animepahe_ids[^;]*;/g, '');
code = code.replace(/dedupedLinks\.forEach\(link => params\.append\('animepaheLink\[\]', link\)\);/g, '');
code = code.replace(/const promise = fetch\(\/api\/animepahe\/prefetch[^)]*\)/g, 'const promise = Promise.resolve(null)');

code = code.replace(/if \(isInstant\) return 'animepahe';/g, "if (isInstant) return 'direct';");
code = code.replace(/return 'animepahe';/g, "return 'direct';");
code = code.replace(/bundleEpisode\?\.animepahe_mal_id \|\| bundleEpisode\?\.animepahe_ids\?\.mal_id;/g, 'null;');
code = code.replace(/if \(effectiveServer\?\.type !== 'animepahe'\) return;/g, '');

code = code.replace(/setPlayerMode\(false \? 'animepahe' : 'zoro'\);/g, "setPlayerMode('zoro');");
code = code.replace(/setPlayerMode\(willBeAnimePahe \? 'animepahe' : 'zoro'\);/g, "setPlayerMode('zoro');");

code = code.replace(/&ep=\$\{animepaheepisodesession\}&episode=\$\{epNum\}`;/g, '');
code = code.replace(/, animepaheepisodesession/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
