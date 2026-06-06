const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

// The player component is huge and has a lot of hidden legacy state related to AnimePahe
// Because the requirement states: "Remove all AnimePahe-related logic: Episode fetching, Resolvers, Playback logic, Watch routes, Provider mappings, Source extraction, Fallback chains"
// We need to ruthlessly strip these lines via regex to ensure we get them all.

code = code.replace(/animepaheanimesession,/g, '');
code = code.replace(/animepaheepisodesession,/g, '');
code = code.replace(/animepaheepisodesession /g, ' ');

code = code.replace(/const hinted = Array\.isArray\(entry\?\.animepahe_links\)[\s\S]*?then\(res => res\.json\(\)\);/g, 'const promise = Promise.resolve(null);');
code = code.replace(/const isAnimePaheServer = effectiveServer\?\.type === 'animepahe';/g, 'const isAnimePaheServer = false;');
code = code.replace(/const animePaheServerConfig = useMemo[\s\S]*?\}, \[servers\]\);/g, 'const animePaheServerConfig = null;');
code = code.replace(/\} else if \(streamProvider === "animepahe"\) \{[\s\S]*?\}/g, '');
code = code.replace(/if \(isInstant && animepaheanimesession[\s\S]*?\}/g, '');
code = code.replace(/setPlayerMode\('animepahe'\);/g, '');

code = code.replace(/isInstant, animepaheanimesession, animepaheepisodesession,/g, 'isInstant,');

code = code.replace(/const isExplicitAnimePaheRoute = [^;]*;/g, 'const isExplicitAnimePaheRoute = false;');

code = code.replace(/isAnimePaheRoute/g, 'false');
code = code.replace(/isExplicitAnimePaheRoute/g, 'false');

code = code.replace(/const beruServer = getServers\(\)\.find\(s => s\.type === 'animepahe'\);/g, 'const beruServer = null;');

code = code.replace(/\|\| playerMode === 'animepahe'/g, '');
code = code.replace(/playerMode === 'animepahe' \?/g, 'false ?');
code = code.replace(/playerMode === 'animepahe'/g, 'false');

code = code.replace(/if \(effectiveServer\?\.type !== 'animepahe'\) setSelectedServer\(animePaheServerConfig, id\);/g, '');

code = code.replace(/const willBeAnimePahe = [^;]*;/g, 'const willBeAnimePahe = false;');

code = code.replace(/type === 'animepahe'/g, "type === 'unknown'");

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
