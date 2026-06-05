const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/setAnimePaheEmbedUrl[\s\S]*?\n/g, '');
code = code.replace(/const lastAnimePaheLoadRef[\s\S]*?\n/g, '');
code = code.replace(/const isAnimePaheServer = false;\n/g, '');
code = code.replace(/const animePaheServerConfig = null;\n/g, '');
code = code.replace(/const false = isAnimePaheServer \|\| false;\n/g, '');
code = code.replace(/\/\/ ── animePaheMalId: read only from stable sources, NOT from animePaheIds state ──\n/g, '');
code = code.replace(/const animePaheMalIdRef[\s\S]*?\n/g, '');
code = code.replace(/const animePaheMalId = useMemo\([\s\S]*?\}\, \[animePaheIds, animePaheSourceHint, bundleEpisode\]\);\n/g, '');

code = code.replace(/animePaheDownloads, animePaheIds, animePaheServerConfig, animePaheSourceHint\?\.ids,/g, '');
code = code.replace(/animePaheSources,/g, '');
code = code.replace(/animePaheSeed: null/g, '');
code = code.replace(/seededAnimePahe: false/g, '');
code = code.replace(/let animePaheSeed = null, seededAniflix = false, seededAnimePahe = false;/g, 'let seededAniflix = false;');

code = code.replace(/if \(serverAvailabilityRef\.current\['AnimePahe'\] === true\) \{[\s\S]*?return;\n\s*\}/g, '');

// Removing AnimePahe iframe and menu logic
code = code.replace(/\{\/\* AnimePahe iframe fallback \*\/\}[\s\S]*?DownloadMenu downloads=\{animePaheDownloads\} sources=\{animePaheSources\} \/>\n\s*\}\n\s*<\/div>\n\s*\)\}/g, '');

code = code.replace(/setAnimePaheSources\(\[\]\); setAnimePaheQuality\(null\);/g, '');
code = code.replace(/setAnimePaheDownloads\(\[\]\); setAnimePaheIds\(null\);/g, '');

code = code.replace(/const animePaheLoadKey = `\$\{id\}:\$\{epNum\}:\$\{typeParam\}:\$\{routeServerHint \|\| 'none'\}`;/g, '');

// Clean any empty lines or specific syntax errors caused by replacements
code = code.replace(/\n\s*\n\s*\n/g, '\n\n');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
