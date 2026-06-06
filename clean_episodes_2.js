const fs = require('fs');
let code = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

// Strip out remaining beru and bellion variables
code = code.replace(/const bellionPromise[\s\S]*?\}\);/g, '');
code = code.replace(/const beruPromise[\s\S]*?\}\);/g, '');

code = code.replace(/bellionPromise,/g, '');
code = code.replace(/beruPromise,/g, '');

code = code.replace(/const bellionInfo = [^\n]*\n/g, '');
code = code.replace(/const beruResult = [^\n]*\n/g, '');

code = code.replace(/bellionEpisodes: [^\n]*\n/g, '');
code = code.replace(/beruEpisodes: [^\n]*\n/g, '');

code = code.replace(/if \(!bellionInfo\)[^\n]*\n/g, '');
code = code.replace(/if \(!beruResult\)[^\n]*\n/g, '');

code = code.replace(/const bellionByNumber[\s\S]*?\}\n/g, '');
code = code.replace(/const beruEpisodes[\s\S]*?\}\n/g, '');

code = code.replace(/collectEpisodeNumbers\(bellionInfo\?\.episodes[\s\S]*?\n/g, '');
code = code.replace(/collectEpisodeNumbers\(beruEpisodes[\s\S]*?\n/g, '');

code = code.replace(/const beruThumb[^\n]*\n/g, '');
code = code.replace(/const thumbCandidate = beruThumb[^;]*;/g, 'const thumbCandidate = aniThumb;');

code = code.replace(/const beruEntry[^\n]*\n/g, '');
code = code.replace(/bellionByNumber\.get\(num\)\?\.title \|\|/g, '');
code = code.replace(/beruEntry\?\.title \|\|/g, '');

code = code.replace(/const animepaheThumb = [^\n]*\n/g, '');
code = code.replace(/let thumbnail = animepaheThumb[^;]*;/g, 'let thumbnail = null;');

code = code.replace(/beruEntry\?\.isFiller \?\? /g, '');
code = code.replace(/const absoluteBeruNum = [^\n]*\n/g, '');

code = code.replace(/animepahe_skip_lookup[\s\S]*?null,/g, '');

code = code.replace(/extra\?\.stream_provider === "reanime" \|\| extra\?\.stream_provider === "animekai" \|\| /g, '');

fs.writeFileSync('src/app/api/anime/episodes/route.js', code);
