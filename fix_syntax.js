const fs = require('fs');

// Fix route.js syntax
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

// Fix dangling closures from Promise array removal
routeCode = routeCode.replace(/      \}, \n\s*\}\);\n\s*\n\s*const bellionInfo/g, "      const bellionInfo");
routeCode = routeCode.replace(/        await Promise\.allSettled\(serverPromises\);\n      \}\n    \}\);\n\n    const isDevelopment = process\.env\.NODE_ENV === 'development';\n    \n    \n    const desidubPromise = toggles\.desidub/g, "        await Promise.allSettled(serverPromises);\n      }\n    });\n\n    const isDevelopment = process.env.NODE_ENV === 'development';\n    const desidubPromise = toggles.desidub");

// Fix object literal syntax ` true),`
routeCode = routeCode.replace(/ true\),/g, '');
routeCode = routeCode.replace(/    \n    zoro: "Zoro",\n     "Reanime",\n    iron: "Anikoto",/g, '    zoro: "Zoro",\n    iron: "Anikoto",');
routeCode = routeCode.replace(/    \n    "Reanime": process\.env\.NEXT_PUBLIC_SERVER_4_NAME \|\| "Bellion",\n     process\.env\.NEXT_PUBLIC_SERVER_5_NAME \|\| "Beru",\n    Anikoto: "Iron",/g, '    Anikoto: "Iron",');
routeCode = routeCode.replace(/      "Reanime",\n      "AnimePahe",/g, '');

fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);

// Fix PlayerComponent.js syntax
let playerCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

playerCode = playerCode.replace(/const false = false;/g, '');
playerCode = playerCode.replace(/const false = useMemo/g, '// useMemo');
playerCode = playerCode.replace(/\{ seededAniflix: false, , aniflixSeed: null,  \}/g, '{ seededAniflix: false, aniflixSeed: null }');
playerCode = playerCode.replace(/if \(\!isRouteForCurrentAnime \|\| \!false \|\| effectiveServer\?\.type === 'unknown' \|\| \!animePaheServerConfig\) return;/g, '');
playerCode = playerCode.replace(/const willBeAnimePahe = false;/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', playerCode);
