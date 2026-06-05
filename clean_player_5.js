const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

// The player is complex, we need a complete regex overhaul to remove AnimePahe functions
code = code.replace(/function extractAnimePaheSourceHint[\s\S]*?\}\n/g, '');
code = code.replace(/function mergeAnimePaheIds[\s\S]*?\}\n/g, '');
code = code.replace(/function inferAnimePaheMediaType[\s\S]*?\}\n/g, '');
code = code.replace(/function getAnimePaheSourcePriority[\s\S]*?\}\n/g, '');
code = code.replace(/function sortAnimePahePlayableSources[\s\S]*?\}\n/g, '');
code = code.replace(/function mergeAnimePaheSourceEntry[\s\S]*?\}\n/g, '');
code = code.replace(/function normalizeAnimePahePrefetchPayload[\s\S]*?\}\n/g, '');
code = code.replace(/function buildAnimePaheBufferEntry[\s\S]*?\}\n/g, '');
code = code.replace(/function fetchAnimePaheFromSourceApi[\s\S]*?\}\n/g, '');
code = code.replace(/function prefetchAnimePaheViaLibrary[\s\S]*?\}\n/g, '');
code = code.replace(/function prefetchAnimePaheOnDemand[\s\S]*?\}\n/g, '');
code = code.replace(/function getBufferedAnimePahe[\s\S]*?\}\n/g, '');

code = code.replace(/const _animePahePrefetchPromises = \{\};/g, '');
code = code.replace(/const _animePaheBuffer = \{\};/g, '');
code = code.replace(/const ANIMEPAHE_RETRY_COOLDOWN_MS = 15000;/g, '');

code = code.replace(/const animePaheSourceHint = useMemo[\s\S]*?\, \[bundleEpisode\]\);/g, '');
code = code.replace(/const \[null,     const \[ setAnimePaheSources\] = useState\(\[\]\);/g, '');
code = code.replace(/const false = useMemo\(\(\) => animePaheSources\.some\(s => s\?\.streamUrl\), \[animePaheSources\]\);/g, '');
code = code.replace(/const \[animePaheQuality, setAnimePaheQuality\] = useState\(null\);/g, '');
code = code.replace(/const \[animePaheDownloads, setAnimePaheDownloads\] = useState\(\[\]\);/g, '');
code = code.replace(/const \[animePaheIds, setAnimePaheIds\] = useState\(null\);/g, '');

code = code.replace(/if \(normalizedPropProvider === 'AnimePahe' \|\| normalizedPropProvider === 'Beru'\) \{[\s\S]*?\}/g, '');
code = code.replace(/\(\) => \(isDirectSharedPlayerMode \? directSources : animePaheSources\),/g, '');
code = code.replace(/\(\) => \(isDirectSharedPlayerMode \? directDownloads : animePaheDownloads\),/g, '');
code = code.replace(/\[animePaheDownloads, directDownloads, isDirectSharedPlayerMode\],/g, '');

code = code.replace(/const syncAnimePaheTrack = useCallback[\s\S]*?\}\, \[[^\]]*\]\);/g, '');
code = code.replace(/const rawAnimePaheSeed = prefetchSeed\.animePahe \|\| null;[\s\S]*?return \{ seededAniflix, seededAnimePahe, aniflixSeed, animePaheSeed \};/g, 'return { seededAniflix: false, aniflixSeed: null };');
code = code.replace(/seededAnimePahe,/g, '');
code = code.replace(/animePaheSeed,/g, '');

code = code.replace(/lastAnimePaheLoadRef\.current = null;/g, '');
code = code.replace(/if \(\!isRouteForCurrentAnime \|\| \!false \|\| effectiveServer\?\.type === 'unknown' \|\| \!animePaheServerConfig\) return;/g, '');
code = code.replace(/\[animePaheServerConfig, false, isRouteForCurrentAnime, routeTypeParam, effectiveServer\?\.type, id, setDubLanguage, setSelectedServer\]/g, '[]');

code = code.replace(/delete _animePahePrefetchPromises\[prev\]; delete _animePaheBuffer\[prev\];/g, '');
code = code.replace(/const willBeAnimePahe = false;/g, '');

code = code.replace(/p1 = fetchAnimePaheFromSourceApi[\s\S]*?_animePahePrefetchPromises\[key\] = p1;/g, 'p1 = Promise.resolve(null);');
code = code.replace(/p1 = Promise\.resolve\(seedResult\.animePaheSeed \|\| null\);/g, 'p1 = Promise.resolve(null);');
code = code.replace(/Promise\.all\(\[p1, p2\]\)\.then\(\(\[animePaheJson, aniflixJson\]\) => \{[\s\S]*?availability\['Aniflix'\] = true;\n\s*\}/g, "Promise.all([p2]).then(([aniflixJson]) => {\n            if (aniflixJson?.available) availability['Aniflix'] = true;");
code = code.replace(/if \(animePaheJson\?\.available\) availability\['AnimePahe'\] = true;/g, '');
code = code.replace(/const hasAnimePaheAvailable = availabilityReady && avail\['AnimePahe'\] === true;/g, 'const hasAnimePaheAvailable = false;');
code = code.replace(/if \(hasAnimePaheAvailable && !failedFallbackRef\.current\?\.has\('AnimePahe'\)\) \{/g, 'if (false) {');

code = code.replace(/\/\/ ── AnimePahe path ──[\s\S]*?\/\/ ── Direct path ──/g, '// ── Direct path ──');

code = code.replace(/isAniflixServer, false, isAnimePaheServer, serverName,/g, 'isAniflixServer, serverName,');
code = code.replace(/if \(beruServer && serverAvailabilityRef\.current\['AnimePahe'\] === true\) \{[\s\S]*?\}/g, '');
code = code.replace(/onTrackChange=\{isDirectSharedPlayerMode \? undefined : syncAnimePaheTrack\}/g, '');

// Clean any leftover UI pieces containing animePahe
code = code.replace(/\{animePaheSources\.length > 0 && \([\s\S]*?<\/div>\n\s*\)\}/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
