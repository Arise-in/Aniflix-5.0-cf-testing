const fs = require('fs');

// Fix api/anime/episodes/route.js
let routeCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
routeCode = routeCode.replace(/const isDevelopment = process\.env\.NODE_ENV === 'development';\n\n    const desidubPromise = toggles\.desidub/g, "const isDevelopment = process.env.NODE_ENV === 'development';\n    const desidubPromise = toggles.desidub");
fs.writeFileSync('src/app/api/anime/episodes/route.js', routeCode);


// Fix Igris.ts syntax
let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');
igrisCode = igrisCode.replace(/          if \(retryCount < 3\) await new Promise\(r => setTimeout\(r, 1000 \* Math\.pow\(2, retryCount - 1\)\)\);\n        \}\n      \}\n      if \(success\) break;\n    \}\n\n    if \(\!apiDomain\) \{/g, "          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));\n        }\n      }\n      if (success) break;\n    }\n\n    if (!apiDomain) {");

igrisCode = igrisCode.replace(/          resolutionTimeMs: resolutionTime\n        \} as any;\n        \}\n      \}\n    \}/g, "          resolutionTimeMs: resolutionTime\n        } as any;\n      }\n    }");
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
