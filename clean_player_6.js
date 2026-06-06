const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/const buffers = \[_serverBuffer, _animePaheBuffer, _prefetchPromises, _animePahePrefetchPromises\];/g, 'const buffers = [_serverBuffer, _prefetchPromises];');

// More rigorous cleanup using regex targeting the whole remaining lines:
code = code.replace(/function isAnimePahePlayableUrl[\s\S]*?\}\n/g, '');
code = code.replace(/function getAnimePahePreferredDirect[\s\S]*?\}\n/g, '');

code = code.replace(/const preferNext = getAnimePaheSourcePriority[^;]*;/g, 'const preferNext = false;');
code = code.replace(/streamUrl: getAnimePahePreferredDirect[^,]*,/g, '');
code = code.replace(/type: preferred\?\.type \|\| entry\?\.type \|\| existing\?\.type \|\| inferAnimePaheMediaType[^,]*,/g, '');
code = code.replace(/mergeAnimePaheSourceEntry[\s\S]*?\}\);/g, '');
code = code.replace(/const d = getAnimePaheSourcePriority[^;]*;/g, 'const d = 0;');
code = code.replace(/type: s\.type \|\| inferAnimePaheMediaType[^,]*,/g, '');

code = code.replace(/\[animePaheServerConfig, clearAniflixIframeTimeout[\s\S]*?\]\);/g, '[]');
code = code.replace(/const malId = data\?\.idMal \|\| animePaheMalIdRef\.current;/g, 'const malId = data?.idMal;');

code = code.replace(/\/\/ ── AnimePahe track sync \(called by BeruPlayer on sub\/dub toggle\) ──/g, '');
code = code.replace(/const srv = routeServerHint === 'AnimePahe'/g, '');

code = code.replace(/\/\/ Clear stale AnimePahe selection when route no longer points to AnimePahe/g, '');
code = code.replace(/\/\/ Honour explicit AnimePahe routes immediately/g, '');
code = code.replace(/setSelectedServer\(animePaheServerConfig, id\);/g, '');

code = code.replace(/\/\/ Fetching AnimePahe, Aniflix, and resolving Bellion sources concurrently/g, '');
code = code.replace(/Promise\.all\(\[p1, p2\]\)\.then\(\(\[animePaheJson, aniflixJson\]\) => \{/g, '');
code = code.replace(/const hasAnimePaheAvailable = false;/g, '');

code = code.replace(/\/\/ ── AnimePahe path ──[\s\S]*?\/\/ ── Direct path ──/g, '// ── Direct path ──');

code = code.replace(/\) => toast\.error\('Stream failed\. Auto-switching to AnimePahe', \{ duration: 3000, id: 'zoro-failover' \}\)\);/g, '');

code = code.replace(/\{\/\* AnimePahe iframe fallback \*\/\}[\s\S]*?DownloadMenu downloads=\{animePaheDownloads\} sources=\{animePaheSources\} \/>/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
