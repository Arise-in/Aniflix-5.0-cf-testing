const fs = require('fs');

// Fix api/anime/episodes/route.js missing comma/syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

const bellionStartStr = 'const bellion = bellionByNumber.get(num);';
const bellionEndStr = `          } else if (toggles.zoro && zoro?.id) {
            servers.jap.push(
              mapServerEntry("Zoro", englishProviderId, true, { stream_provider: "legacy-zoro" }),
            );
            servers.eng.push(
              mapServerEntry("Zoro", englishProviderId, true, { stream_provider: "legacy-zoro" }),
            );
          }
        }`;
let bellionStart = routeCode.indexOf(bellionStartStr);
let bellionEnd = routeCode.indexOf(bellionEndStr);
if (bellionStart !== -1 && bellionEnd !== -1) {
  routeCode = routeCode.substring(0, bellionStart) + routeCode.substring(bellionEnd + bellionEndStr.length);
}

const beruStartStr = 'const beruEntries = beruByNumber.get(num) || [];';
const beruEndStr = `          servers.eng.push(
            mapServerEntry("AnimePahe", protectedAnimePaheLinks[0], false, {
              stream_provider: "animepahe",
            }),
          );
        }`;
let beruStart = routeCode.indexOf(beruStartStr);
let beruEnd = routeCode.indexOf(beruEndStr);
if (beruStart !== -1 && beruEnd !== -1) {
  routeCode = routeCode.substring(0, beruStart) + routeCode.substring(beruEnd + beruEndStr.length);
}

routeCode = routeCode.replace(/animepahe_links: protectedAnimePaheLinks,/g, '');
routeCode = routeCode.replace(/animepahe_ids: beruIds,/g, '');
routeCode = routeCode.replace(/animepahe_mal_id: beruIds\?\.mal_id \|\| null,/g, '');
routeCode = routeCode.replace(/animepahe_absolute_number: beruEntries\[0\]\?\.absoluteNumber \|\| null,/g, '');
routeCode = routeCode.replace(/animepahe_season_offset: beruSeasonOffset,/g, '');
routeCode = routeCode.replace(/animepahe_skip_lookup:[^:]*?: null,/gs, '');

routeCode = routeCode.replace(/animepahe:[^,]+,/g, '');
routeCode = routeCode.replace(/beru:[^,]+,/g, '');
routeCode = routeCode.replace(/reanime:[^,]+,/g, '');
routeCode = routeCode.replace(/Reanime:[^,]+,/g, '');
routeCode = routeCode.replace(/AnimePahe:[^,]+,/g, '');

routeCode = routeCode.replace(/const bellionPromise[\s\S]*?\}\);/g, '');
routeCode = routeCode.replace(/const beruPromise[\s\S]*?\}\);/g, '');
routeCode = routeCode.replace(/bellionPromise,/g, '');
routeCode = routeCode.replace(/beruPromise,/g, '');
routeCode = routeCode.replace(/const bellionInfo = [^\n]*\n/g, '');
routeCode = routeCode.replace(/const beruResult = [^\n]*\n/g, '');
routeCode = routeCode.replace(/bellionEpisodes: [^\n]*\n/g, '');
routeCode = routeCode.replace(/beruEpisodes: [^\n]*\n/g, '');
routeCode = routeCode.replace(/if \(!bellionInfo\)[^\n]*\n/g, '');
routeCode = routeCode.replace(/if \(!beruResult\)[^\n]*\n/g, '');
routeCode = routeCode.replace(/const bellionByNumber[\s\S]*?\}\n/g, '');
routeCode = routeCode.replace(/const beruEpisodes[\s\S]*?\}\n/g, '');
routeCode = routeCode.replace(/collectEpisodeNumbers\(bellionInfo\?\.episodes[\s\S]*?\n/g, '');
routeCode = routeCode.replace(/collectEpisodeNumbers\(beruEpisodes[\s\S]*?\n/g, '');
routeCode = routeCode.replace(/const beruThumb[^\n]*\n/g, '');
routeCode = routeCode.replace(/const thumbCandidate = beruThumb[^;]*;/g, 'const thumbCandidate = aniThumb;');
routeCode = routeCode.replace(/const beruEntry[^\n]*\n/g, '');
routeCode = routeCode.replace(/bellionByNumber\.get\(num\)\?\.title \|\|/g, '');
routeCode = routeCode.replace(/beruEntry\?\.title \|\|/g, '');
routeCode = routeCode.replace(/const animepaheThumb = [^\n]*\n/g, '');
routeCode = routeCode.replace(/let thumbnail = animepaheThumb[^;]*;/g, 'let thumbnail = null;');
routeCode = routeCode.replace(/beruEntry\?\.isFiller \?\? /g, '');
routeCode = routeCode.replace(/const absoluteBeruNum = [^\n]*\n/g, '');
routeCode = routeCode.replace(/animepahe_skip_lookup[\s\S]*?null,/g, '');
routeCode = routeCode.replace(/extra\?\.stream_provider === "reanime" \|\| extra\?\.stream_provider === "animekai" \|\| /g, '');
routeCode = routeCode.replace(/bellion: true,/g, '');
routeCode = routeCode.replace(/const beruSeasonOffset[\s\S]*?\} \n/g, '');
routeCode = routeCode.replace(/const beruByNumber[\s\S]*?\}\n/g, '');
routeCode = routeCode.replace(/const beruSeasonOffset[\s\S]*? \: 0;/g, '');

// Important: repair any promise array dangling closures
routeCode = routeCode.replace(/      \}, \n\s*\}\);\n\s*\n\s*const bellionInfo/g, "      const bellionInfo");
routeCode = routeCode.replace(/        await Promise\.allSettled\(serverPromises\);\n      \}\n    \}\);\n\n    const isDevelopment = process\.env\.NODE_ENV === 'development';\n    \n    \n    const desidubPromise = toggles\.desidub/g, "        await Promise.allSettled(serverPromises);\n      }\n    });\n\n    const isDevelopment = process.env.NODE_ENV === 'development';\n    const desidubPromise = toggles.desidub");
routeCode = routeCode.replace(/    zoro: envBool\(process\.env\.SERVER_ZORO_ENABLED, false\),\n    anikoto: envBool\(process\.env\.SERVER_ANIKOTO_ENABLED,\n  \};\n\}/, "    zoro: envBool(process.env.SERVER_ZORO_ENABLED, false),\n    anikoto: envBool(process.env.SERVER_ANIKOTO_ENABLED, true),\n  };\n}");
routeCode = routeCode.replace(/    const isDevelopment = process\.env\.NODE_ENV === 'development';\n    \n         \},\n      \)\n      : Promise\.resolve\(null\);/g, "    const isDevelopment = process.env.NODE_ENV === 'development';");

// Fix object literal syntax ` true),`
routeCode = routeCode.replace(/ true\),/g, '');
routeCode = routeCode.replace(/    \n    zoro: "Zoro",\n     "Reanime",\n    iron: "Anikoto",/g, '    zoro: "Zoro",\n    iron: "Anikoto",');
routeCode = routeCode.replace(/    \n    "Reanime": process\.env\.NEXT_PUBLIC_SERVER_4_NAME \|\| "Bellion",\n     process\.env\.NEXT_PUBLIC_SERVER_5_NAME \|\| "Beru",\n    Anikoto: "Iron",/g, '    Anikoto: "Iron",');
routeCode = routeCode.replace(/      "Reanime",\n      "AnimePahe",/g, '');

routeCode = routeCode.replace(/igris: envBool\(process\.env\.SERVER_IGRIS_ENABLED,\n    tusk:/, "igris: envBool(process.env.SERVER_IGRIS_ENABLED, true),\n    tusk:");
routeCode = routeCode.replace(/tusk: envBool\(process\.env\.SERVER_TUSK_ENABLED,\n    tank:/, "tusk: envBool(process.env.SERVER_TUSK_ENABLED, true),\n    tank:");
routeCode = routeCode.replace(/tank: envBool\(process\.env\.SERVER_TANK_ENABLED,\n    /, "tank: envBool(process.env.SERVER_TANK_ENABLED, true),\n    ");

fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


// Fix PlayerComponent.js
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
playerCode = playerCode.replace(/const fallbackChain = \['AnimePahe', 'DesiDub', 'AniKoto', 'Reanime'\];/g, "const fallbackChain = ['DesiDub', 'AniKoto'];");
playerCode = playerCode.replace(/animepaheanimesession,\s*/g, '');
playerCode = playerCode.replace(/animepaheepisodesession,\s*/g, '');
playerCode = playerCode.replace(/animepaheanimesession=\{animepaheanimesession\}/g, '');
playerCode = playerCode.replace(/animepaheepisodesession=\{animepaheepisodesession\}/g, '');
playerCode = playerCode.replace(/animePaheHasDirectSource/g, 'false');
playerCode = playerCode.replace(/animePaheEmbedUrl/g, 'null');

playerCode = playerCode.replace(/const hinted = Array\.isArray\(entry\?\.animepahe_links\)[\s\S]*?then\(res => res\.json\(\)\);/g, 'const promise = Promise.resolve(null);');
playerCode = playerCode.replace(/const isAnimePaheServer = effectiveServer\?\.type === 'animepahe';/g, 'const isAnimePaheServer = false;');
playerCode = playerCode.replace(/const animePaheServerConfig = useMemo[\s\S]*?\}, \[servers\]\);/g, 'const animePaheServerConfig = null;');
playerCode = playerCode.replace(/\} else if \(streamProvider === "animepahe"\) \{[\s\S]*?\}/g, '');
playerCode = playerCode.replace(/if \(isInstant && animepaheanimesession[\s\S]*?\}/g, '');
playerCode = playerCode.replace(/setPlayerMode\('animepahe'\);/g, '');
playerCode = playerCode.replace(/isInstant, animepaheanimesession, animepaheepisodesession,/g, 'isInstant,');
playerCode = playerCode.replace(/const isExplicitAnimePaheRoute = [^;]*;/g, 'const isExplicitAnimePaheRoute = false;');
playerCode = playerCode.replace(/isAnimePaheRoute/g, 'false');
playerCode = playerCode.replace(/isExplicitAnimePaheRoute/g, 'false');
playerCode = playerCode.replace(/const beruServer = getServers\(\)\.find\(s => s\.type === 'animepahe'\);/g, 'const beruServer = null;');
playerCode = playerCode.replace(/\|\| playerMode === 'animepahe'/g, '');
playerCode = playerCode.replace(/playerMode === 'animepahe' \?/g, 'false ?');
playerCode = playerCode.replace(/playerMode === 'animepahe'/g, 'false');
playerCode = playerCode.replace(/if \(effectiveServer\?\.type !== 'animepahe'\) setSelectedServer\(animePaheServerConfig, id\);/g, '');
playerCode = playerCode.replace(/const willBeAnimePahe = [^;]*;/g, 'const willBeAnimePahe = false;');
playerCode = playerCode.replace(/type === 'animepahe'/g, "type === 'unknown'");

playerCode = playerCode.replace(/const hinted = Array\.isArray\(entry\?\.animepahe_links\)[^;]*;/g, '');
playerCode = playerCode.replace(/const ids = entry\?\.animepahe_ids[^;]*;/g, '');
playerCode = playerCode.replace(/dedupedLinks\.forEach\(link => params\.append\('animepaheLink\[\]', link\)\);/g, '');
playerCode = playerCode.replace(/const promise = fetch\(\/api\/animepahe\/prefetch[^)]*\)/g, 'const promise = Promise.resolve(null)');
playerCode = playerCode.replace(/if \(isInstant\) return 'animepahe';/g, "if (isInstant) return 'direct';");
playerCode = playerCode.replace(/return 'animepahe';/g, "return 'direct';");
playerCode = playerCode.replace(/bundleEpisode\?\.animepahe_mal_id \|\| bundleEpisode\?\.animepahe_ids\?\.mal_id;/g, 'null;');
playerCode = playerCode.replace(/if \(effectiveServer\?\.type !== 'animepahe'\) return;/g, '');
playerCode = playerCode.replace(/setPlayerMode\(false \? 'animepahe' : 'zoro'\);/g, "setPlayerMode('zoro');");
playerCode = playerCode.replace(/setPlayerMode\(willBeAnimePahe \? 'animepahe' : 'zoro'\);/g, "setPlayerMode('zoro');");
playerCode = playerCode.replace(/&ep=\$\{animepaheepisodesession\}&episode=\$\{epNum\}`;/g, '');
playerCode = playerCode.replace(/, animepaheepisodesession/g, '');

playerCode = playerCode.replace(/setAnimePaheEmbedUrl[\s\S]*?\n/g, '');
playerCode = playerCode.replace(/const lastAnimePaheLoadRef[\s\S]*?\n/g, '');
playerCode = playerCode.replace(/const isAnimePaheServer = false;\n/g, '');
playerCode = playerCode.replace(/const animePaheServerConfig = null;\n/g, '');
playerCode = playerCode.replace(/const false = isAnimePaheServer \|\| false;\n/g, '');
playerCode = playerCode.replace(/\/\/ ── animePaheMalId: read only from stable sources, NOT from animePaheIds state ──\n/g, '');
playerCode = playerCode.replace(/const animePaheMalIdRef[\s\S]*?\n/g, '');
playerCode = playerCode.replace(/const animePaheMalId = useMemo\([\s\S]*?\}\, \[animePaheIds, animePaheSourceHint, bundleEpisode\]\);\n/g, '');
playerCode = playerCode.replace(/animePaheDownloads, animePaheIds, animePaheServerConfig, animePaheSourceHint\?\.ids,/g, '');
playerCode = playerCode.replace(/animePaheSources,/g, '');
playerCode = playerCode.replace(/animePaheSeed: null/g, '');
playerCode = playerCode.replace(/seededAnimePahe: false/g, '');
playerCode = playerCode.replace(/let animePaheSeed = null, seededAniflix = false, seededAnimePahe = false;/g, 'let seededAniflix = false;');
playerCode = playerCode.replace(/if \(serverAvailabilityRef\.current\['AnimePahe'\] === true\) \{[\s\S]*?return;\n\s*\}/g, '');
playerCode = playerCode.replace(/\{\/\* AnimePahe iframe fallback \*\/\}[\s\S]*?DownloadMenu downloads=\{animePaheDownloads\} sources=\{animePaheSources\} \/>\n\s*\}\n\s*<\/div>\n\s*\)\}/g, '');
playerCode = playerCode.replace(/setAnimePaheSources\(\[\]\); setAnimePaheQuality\(null\);/g, '');
playerCode = playerCode.replace(/setAnimePaheDownloads\(\[\]\); setAnimePaheIds\(null\);/g, '');
playerCode = playerCode.replace(/const animePaheLoadKey = `\$\{id\}:\$\{epNum\}:\$\{typeParam\}:\$\{routeServerHint \|\| 'none'\}`;/g, '');

playerCode = playerCode.replace(/function extractAnimePaheSourceHint[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function mergeAnimePaheIds[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function inferAnimePaheMediaType[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function getAnimePaheSourcePriority[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function sortAnimePahePlayableSources[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function mergeAnimePaheSourceEntry[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function normalizeAnimePahePrefetchPayload[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function buildAnimePaheBufferEntry[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function fetchAnimePaheFromSourceApi[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function prefetchAnimePaheViaLibrary[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function prefetchAnimePaheOnDemand[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function getBufferedAnimePahe[\s\S]*?\}\n/g, '');

playerCode = playerCode.replace(/const _animePahePrefetchPromises = \{\};/g, '');
playerCode = playerCode.replace(/const _animePaheBuffer = \{\};/g, '');
playerCode = playerCode.replace(/const ANIMEPAHE_RETRY_COOLDOWN_MS = 15000;/g, '');

playerCode = playerCode.replace(/const animePaheSourceHint = useMemo[\s\S]*?\, \[bundleEpisode\]\);/g, '');
playerCode = playerCode.replace(/const \[null,     const \[ setAnimePaheSources\] = useState\(\[\]\);/g, '');
playerCode = playerCode.replace(/const false = useMemo\(\(\) => animePaheSources\.some\(s => s\?\.streamUrl\), \[animePaheSources\]\);/g, '');
playerCode = playerCode.replace(/const \[animePaheQuality, setAnimePaheQuality\] = useState\(null\);/g, '');
playerCode = playerCode.replace(/const \[animePaheDownloads, setAnimePaheDownloads\] = useState\(\[\]\);/g, '');
playerCode = playerCode.replace(/const \[animePaheIds, setAnimePaheIds\] = useState\(null\);/g, '');

playerCode = playerCode.replace(/if \(normalizedPropProvider === 'AnimePahe' \|\| normalizedPropProvider === 'Beru'\) \{[\s\S]*?\}/g, '');
playerCode = playerCode.replace(/\(\) => \(isDirectSharedPlayerMode \? directSources : animePaheSources\),/g, '');
playerCode = playerCode.replace(/\(\) => \(isDirectSharedPlayerMode \? directDownloads : animePaheDownloads\),/g, '');
playerCode = playerCode.replace(/\[animePaheDownloads, directDownloads, isDirectSharedPlayerMode\],/g, '');

playerCode = playerCode.replace(/const syncAnimePaheTrack = useCallback[\s\S]*?\}\, \[[^\]]*\]\);/g, '');
playerCode = playerCode.replace(/const rawAnimePaheSeed = prefetchSeed\.animePahe \|\| null;[\s\S]*?return \{ seededAniflix, seededAnimePahe, aniflixSeed, animePaheSeed \};/g, 'return { seededAniflix: false, aniflixSeed: null };');
playerCode = playerCode.replace(/seededAnimePahe,/g, '');
playerCode = playerCode.replace(/animePaheSeed,/g, '');

playerCode = playerCode.replace(/lastAnimePaheLoadRef\.current = null;/g, '');
playerCode = playerCode.replace(/if \(\!isRouteForCurrentAnime \|\| \!false \|\| effectiveServer\?\.type === 'unknown' \|\| \!animePaheServerConfig\) return;/g, '');
playerCode = playerCode.replace(/\[animePaheServerConfig, false, isRouteForCurrentAnime, routeTypeParam, effectiveServer\?\.type, id, setDubLanguage, setSelectedServer\]/g, '[]');

playerCode = playerCode.replace(/delete _animePahePrefetchPromises\[prev\]; delete _animePaheBuffer\[prev\];/g, '');
playerCode = playerCode.replace(/const willBeAnimePahe = false;/g, '');

playerCode = playerCode.replace(/p1 = fetchAnimePaheFromSourceApi[\s\S]*?_animePahePrefetchPromises\[key\] = p1;/g, 'p1 = Promise.resolve(null);');
playerCode = playerCode.replace(/p1 = Promise\.resolve\(seedResult\.animePaheSeed \|\| null\);/g, 'p1 = Promise.resolve(null);');
playerCode = playerCode.replace(/Promise\.all\(\[p1, p2\]\)\.then\(\(\[animePaheJson, aniflixJson\]\) => \{[\s\S]*?availability\['Aniflix'\] = true;\n\s*\}/g, "Promise.all([p2]).then(([aniflixJson]) => {\n            if (aniflixJson?.available) availability['Aniflix'] = true;");
playerCode = playerCode.replace(/if \(animePaheJson\?\.available\) availability\['AnimePahe'\] = true;/g, '');
playerCode = playerCode.replace(/const hasAnimePaheAvailable = availabilityReady && avail\['AnimePahe'\] === true;/g, 'const hasAnimePaheAvailable = false;');
playerCode = playerCode.replace(/if \(hasAnimePaheAvailable && !failedFallbackRef\.current\?\.has\('AnimePahe'\)\) \{/g, 'if (false) {');

playerCode = playerCode.replace(/\/\/ ── AnimePahe path ──[\s\S]*?\/\/ ── Direct path ──/g, '// ── Direct path ──');

playerCode = playerCode.replace(/isAniflixServer, false, isAnimePaheServer, serverName,/g, 'isAniflixServer, serverName,');
playerCode = playerCode.replace(/if \(beruServer && serverAvailabilityRef\.current\['AnimePahe'\] === true\) \{[\s\S]*?\}/g, '');
playerCode = playerCode.replace(/onTrackChange=\{isDirectSharedPlayerMode \? undefined : syncAnimePaheTrack\}/g, '');
playerCode = playerCode.replace(/\{animePaheSources\.length > 0 && \([\s\S]*?<\/div>\n\s*\)\}/g, '');

playerCode = playerCode.replace(/const buffers = \[_serverBuffer, _animePaheBuffer, _prefetchPromises, _animePahePrefetchPromises\];/g, 'const buffers = [_serverBuffer, _prefetchPromises];');

playerCode = playerCode.replace(/function isAnimePahePlayableUrl[\s\S]*?\}\n/g, '');
playerCode = playerCode.replace(/function getAnimePahePreferredDirect[\s\S]*?\}\n/g, '');

playerCode = playerCode.replace(/const preferNext = getAnimePaheSourcePriority[^;]*;/g, 'const preferNext = false;');
playerCode = playerCode.replace(/streamUrl: getAnimePahePreferredDirect[^,]*,/g, '');
playerCode = playerCode.replace(/type: preferred\?\.type \|\| entry\?\.type \|\| existing\?\.type \|\| inferAnimePaheMediaType[^,]*,/g, '');
playerCode = playerCode.replace(/mergeAnimePaheSourceEntry[\s\S]*?\}\);/g, '');
playerCode = playerCode.replace(/const d = getAnimePaheSourcePriority[^;]*;/g, 'const d = 0;');
playerCode = playerCode.replace(/type: s\.type \|\| inferAnimePaheMediaType[^,]*,/g, '');

playerCode = playerCode.replace(/\[animePaheServerConfig, clearAniflixIframeTimeout[\s\S]*?\]\);/g, '[]');
playerCode = playerCode.replace(/const malId = data\?\.idMal \|\| animePaheMalIdRef\.current;/g, 'const malId = data?.idMal;');

playerCode = playerCode.replace(/\/\/ ── AnimePahe track sync \(called by BeruPlayer on sub\/dub toggle\) ──/g, '');
playerCode = playerCode.replace(/const srv = routeServerHint === 'AnimePahe'/g, '');

playerCode = playerCode.replace(/\/\/ Clear stale AnimePahe selection when route no longer points to AnimePahe/g, '');
playerCode = playerCode.replace(/\/\/ Honour explicit AnimePahe routes immediately/g, '');
playerCode = playerCode.replace(/setSelectedServer\(animePaheServerConfig, id\);/g, '');

playerCode = playerCode.replace(/\/\/ Fetching AnimePahe, Aniflix, and resolving Bellion sources concurrently/g, '');
playerCode = playerCode.replace(/Promise\.all\(\[p1, p2\]\)\.then\(\(\[animePaheJson, aniflixJson\]\) => \{/g, '');
playerCode = playerCode.replace(/const hasAnimePaheAvailable = false;/g, '');

playerCode = playerCode.replace(/\/\/ ── AnimePahe path ──[\s\S]*?\/\/ ── Direct path ──/g, '// ── Direct path ──');

playerCode = playerCode.replace(/\) => toast\.error\('Stream failed\. Auto-switching to AnimePahe', \{ duration: 3000, id: 'zoro-failover' \}\)\);/g, '');

playerCode = playerCode.replace(/\{\/\* AnimePahe iframe fallback \*\/\}[\s\S]*?DownloadMenu downloads=\{animePaheDownloads\} sources=\{animePaheSources\} \/>/g, '');
playerCode = playerCode.replace(/const false = false;/g, '');
playerCode = playerCode.replace(/const false = useMemo/g, '// useMemo');
playerCode = playerCode.replace(/\{ seededAniflix: false, , aniflixSeed: null,  \}/g, '{ seededAniflix: false, aniflixSeed: null }');
playerCode = playerCode.replace(/if \(\!isRouteForCurrentAnime \|\| \!false \|\| effectiveServer\?\.type === 'unknown' \|\| \!animePaheServerConfig\) return;/g, '');
playerCode = playerCode.replace(/const willBeAnimePahe = false;/g, '');
playerCode = playerCode.replace(/    return null;\n\}\n\n        \}\n    \}\n    if \(links\.length === 0 && !ids\)/, "    return null;\n}\n\n    if (links.length === 0 && !ids)");
playerCode = playerCode.replace(/    return null;\n\}\n\n    if \(links\.length === 0 && !ids\)/, "    if (links.length === 0 && !ids)");
playerCode = playerCode.replace(/    return \{ links, ids, malId: ids\?\.mal_id \|\| null \};\n\}\n\n    return merged;\n\}/g, "    return { links, ids, malId: ids?.mal_id || null };\n}");
playerCode = playerCode.replace(/        download: entry\?\.download \|\| existing\?\.download \|\| preferred\?\.download \|\| fallback\?\.download \|\| preferred\?\.mp4 \|\| fallback\?\.mp4 \|\| null,\n        \n    \}\);\n\}/g, "        download: entry?.download || existing?.download || preferred?.download || fallback?.download || preferred?.mp4 || fallback?.mp4 || null,\n    });");
playerCode = playerCode.replace(/        const bestSub = allSources\.find\(s => s\.isDub !== true && \(s\.streamUrl \|\| s\.embed\)\) \|\| null;\n        const bestDub = allSources\.find\(s => s\.isDub === true && \(s\.streamUrl \|\| s\.embed\)\) \|\| null;\n        const best = bestSub \|\| bestDub \|\| null;\n    return \{\n          available: json\?\.available === true \|\| allSources\.length > 0 \|\| fallbackDownloads\.length > 0,\n          link: json\?\.link \|\| null, embed: json\?\.embed \|\| best\?\.embed \|\| null,\n          downloadUrl: json\?\.downloadUrl \|\| best\?\.download \|\| fallbackDownloads\[0\]\?\.download \|\| null,\n          resolution: json\?\.resolution \|\| best\?\.resolution \|\| '720',\n          isDub: json\?\.isDub === true \|\| best\?\.isDub === true,\n          ids: json\?\.ids \|\| null, animeTitle: json\?\.animeTitle \|\| null,\n          allSources, downloads: fallbackDownloads,\n    \};\n    \}\n    \n    \/\/ ─────────────────────────────────────────────────────────────────────────────/g, "        const bestSub = allSources.find(s => s.isDub !== true && (s.streamUrl || s.embed)) || null;\n        const bestDub = allSources.find(s => s.isDub === true && (s.streamUrl || s.embed)) || null;\n        const best = bestSub || bestDub || null;\n    return {\n          available: json?.available === true || allSources.length > 0 || fallbackDownloads.length > 0,\n          link: json?.link || null, embed: json?.embed || best?.embed || null,\n          downloadUrl: json?.downloadUrl || best?.download || fallbackDownloads[0]?.download || null,\n          resolution: json?.resolution || best?.resolution || '720',\n          isDub: json?.isDub === true || best?.isDub === true,\n          ids: json?.ids || null, animeTitle: json?.animeTitle || null,\n          allSources, downloads: fallbackDownloads,\n    };\n    \n    // ─────────────────────────────────────────────────────────────────────────────");

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);


// Fix Igris.ts syntax
let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');
igrisCode = igrisCode.replace(/            success = true;\n            break;\n          \}\n          throw new Error\(`HTTP status \$\{res\.status\}`\);\n        \} catch \(err: any\) \{\n          lastError = err instanceof Error \? err : new Error\(String\(err\)\);\n          retryCount\+\+;\n          if \(retryCount < 3\) await new Promise\(r => setTimeout\(r, 1000 \* Math\.pow\(2, retryCount - 1\)\)\);\n        \}\n      \}\n      if \(success\) break;\n    \}/g, "            success = true;\n            break;\n          }\n          throw new Error(`HTTP status ${res.status}`);\n        } catch (err: any) {\n          lastError = err instanceof Error ? err : new Error(String(err));\n          retryCount++;\n          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));\n        }\n      }\n      if (success) break;\n    }");
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
