const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/triggerError\("No playable AnimePahe source found\."\); setLoading\(false\); return;/g, '');
code = code.replace(/const resolvedIds = mergeAnimePaheIds[\s\S]*?\}\);/g, '');
code = code.replace(/setAnimePaheSources\(sorted\); setAnimePaheQuality\(best\);/g, '');
code = code.replace(/setAnimePaheIds\(resolvedIds\);/g, '');
code = code.replace(/type: resolvedTrack, server: animePaheServerConfig\?\.alias \|\| animePaheServerConfig\?\.name \|\| 'Beru',/g, '');
code = code.replace(/src: playUrl \|\| embedUrl, isAniflix: false, isAnimePahe: true, ids: resolvedIds,/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
